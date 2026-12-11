// Lab: 物理（NeDO/XPBD レーン）・描画・入力・計測を束ねるオーケストレーター。
// React UI とは zustand ストア経由でやり取りする。
import * as THREE from 'three';
import { createWorld, probeCapabilities, type CapabilityReport } from 'nedo-web-sim';
import { getWebGPUDevice } from 'nedo-web-sim/three';
import { useLab, type LabConfig, type GraphSeries, type BenchmarkResult } from '../app/store.ts';
import { buildExperimentScene, EXPERIMENTS, type ExperimentParams, type ExperimentRuntime, type ExperimentScene } from '../experiments/experiments.ts';
import { PointerGrab, type PickTarget } from '../input/PointerGrab.ts';
import { FixedStepClock } from '../physics/core/clock.ts';
import type { LaneSetup, LaneSolverMetrics, PhysicsLane } from '../physics/core/lane.ts';
import { MATERIAL_PRESETS, sanitizeMaterial } from '../physics/core/params.ts';
import type { BodyShapeMetrics, ColliderSpec, LaneMetrics, SolverKind, Vec3 } from '../physics/core/types.ts';
import { allFinite, computeShapeMetrics } from '../physics/diagnostics/tetMetrics.ts';
import { generateShape, translated, type GeneratedShape } from '../physics/mesh/shapes.ts';
import { NEDO_CONTACT_STIFFNESS, NedoLane } from '../physics/nedo/NedoLane.ts';
import { loadBundledWeights, type LoadedWeights } from '../physics/nedo/weights.ts';
import { XpbdLane } from '../physics/xpbd/XpbdLane.ts';
import { XpbdSolver } from '../physics/xpbd/XpbdSolver.ts';
import { BodyOverlay } from '../rendering/BodyOverlay.ts';
import { createColliderVisual, disposeObject, LabScene, NEDO_COLOR, XPBD_COLOR } from '../rendering/LabScene.ts';
import { RingBuffer } from '../telemetry/RingBuffer.ts';

interface LaneRuntime {
  lane: PhysicsLane;
  group: THREE.Group;
  runtime: ExperimentRuntime;
  overlays: BodyOverlay[];
  statics: THREE.Object3D[];
  laneColor: number;
  baseColors: THREE.Color[];
  metricsBusy: boolean;
  lastSolver: LaneSolverMetrics | null;
}

const REBUILD_KEYS = (c: LabConfig) => JSON.stringify([
  c.experiment, c.shape, c.resolution, c.solver, c.compare, c.fixedDt, c.precision,
  c.expParams.dropHeight, c.expParams.obstacleCourse, c.expParams.recoverySquash, c.expParams.multiCount, c.expParams.multiMixed,
]);

const SAMPLE_INTERVAL_MS = 100; // 10 Hz
const GRAPH_CAPACITY = 100; // 10秒分

export interface LabDebugState {
  solvers: SolverKind[];
  backend: string;
  precision: string;
  simTime: number;
  stepCount: number;
  playing: boolean;
  bodies: Array<{ minY: number; maxY: number; height: number; centroidY: number; finite: boolean; readbackSeq: number }>;
}

export class Lab {
  private scene: LabScene;
  private device: GPUDevice | null;
  private cpuOnly: boolean;
  private weightsCache: Partial<Record<'fp32' | 'fp16', LoadedWeights>> = {};
  private lanes: LaneRuntime[] = [];
  private def: ExperimentScene | null = null;
  private shape: GeneratedShape | null = null;
  private clock = new FixedStepClock({ fixedDt: 1 / 300 });
  private grab: PointerGrab;
  private grabState: { laneIndex: number; bodyIndex: number; vertex: number } | null = null;
  private grabMarker: THREE.Mesh;
  private grabLine: THREE.Line;
  private rebuildToken = 0;
  private rebuilding = false;
  private benchmarking = false;
  private lastRebuildKey = '';
  private unsub: () => void;
  private lastFrame = performance.now();
  private frameMsEma = 16.7;
  private fpsFrames = 0;
  private fpsT0 = performance.now();
  private fps = 0;
  private lastSample = 0;
  private sampling = false;
  private wallT0 = performance.now();
  private rings = new Map<string, RingBuffer>();
  private liveParams: ExperimentParams;
  private disposed = false;
  private keyHandler: (e: KeyboardEvent) => void;

  private constructor(scene: LabScene, device: GPUDevice | null, cpuOnly: boolean) {
    this.scene = scene;
    this.device = device;
    this.cpuOnly = cpuOnly;
    this.liveParams = { ...useLab.getState().config.expParams };

    this.grabMarker = new THREE.Mesh(new THREE.SphereGeometry(0.009, 16, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.grabMarker.visible = false;
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    this.grabLine = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0xffffff }));
    this.grabLine.visible = false;
    this.grabLine.frustumCulled = false;
    scene.scene.add(this.grabMarker, this.grabLine);

    this.grab = new PointerGrab(scene.container, scene.camera, scene.controls, {
      getTargets: () => this.pickTargets(),
      isPullMode: () => useLab.getState().config.interaction === 'pull',
      canGrab: () => !this.rebuilding && !this.benchmarking && this.lanes.length > 0,
      onBegin: (e) => this.beginGrab(e.bodyIndex, e.vertex, e.localTarget, e.laneIndex),
      onMove: (t) => { for (const lr of this.lanes) lr.lane.updateGrab(t); },
      onEnd: () => this.endGrab(),
    });
    this.applyInteractionMode();

    this.keyHandler = (e) => this.onKey(e);
    window.addEventListener('keydown', this.keyHandler);

    this.unsub = useLab.subscribe((s, prev) => { if (s.config !== prev.config) this.onConfig(s.config, prev.config); });
  }

  /** 初期化。WebGPU が無い場合は null を返し、ストアに理由を記録する（cpuOnly 指定時を除く）。 */
  static async create(container: HTMLElement, cpuOnly: boolean): Promise<Lab | null> {
    const st = useLab.getState();
    let caps: CapabilityReport | null = null;
    if (!cpuOnly) {
      st.setStep('webgpu', 'running');
      caps = await probeCapabilities();
      if (!caps.webgpu) {
        const reason = typeof navigator !== 'undefined' && !('gpu' in navigator)
          ? 'navigator.gpu が存在しません（このブラウザ／設定では WebGPU が無効です）。'
          : 'WebGPU アダプターを取得できませんでした（GPU が無効化・ブロックリスト入り、またはヘッドレス環境の可能性）。';
        st.setStep('webgpu', 'error', reason);
        useLab.setState({ gpu: { webgpu: false, shaderF16: false, vendor: '—', architecture: '—', rendererBackend: '—', reason } });
        st.setStatus({ phase: 'nogpu', error: reason });
        return null;
      }
      st.setStep('webgpu', 'done', `${caps.adapterInfo?.vendor ?? '?'} / ${caps.adapterInfo?.architecture ?? '?'}${caps.shaderF16 ? ' / shader-f16' : ''}`);
    } else {
      st.setStep('webgpu', 'skipped', 'XPBD CPU モード（NeDO は無効）');
      st.setStep('weights', 'skipped', 'XPBD CPU モードでは不要');
    }

    st.setStep('renderer', 'running');
    const scene = await LabScene.create(container, { forceWebGL: cpuOnly });
    let device: GPUDevice | null = null;
    if (!cpuOnly) {
      device = getWebGPUDevice(scene.renderer) ?? null;
      if (!scene.isWebGPU || !device) {
        scene.dispose();
        const msg = 'Three.js が WebGPU バックエンドで初期化されませんでした。NeDO は WebGPU が必要です。';
        st.setStep('renderer', 'error', msg);
        st.setStatus({ phase: 'error', error: msg });
        return null;
      }
    }
    st.setStep('renderer', 'done', cpuOnly ? (scene.isWebGPU ? 'WebGPU backend' : 'WebGL2 backend') : 'WebGPU backend（GPUDevice を NeDO と共有）');
    useLab.setState({
      gpu: {
        webgpu: Boolean(caps?.webgpu),
        shaderF16: Boolean(device?.features.has('shader-f16')),
        vendor: caps?.adapterInfo?.vendor || '—',
        architecture: caps?.adapterInfo?.architecture || '—',
        rendererBackend: scene.isWebGPU ? 'WebGPU' : 'WebGL2',
      },
    });

    const lab = new Lab(scene, device, cpuOnly);
    if (device) {
      device.lost.then((info) => {
        if (lab.disposed) return;
        lab.halt(`GPU device lost (${info.reason}): ${info.message}`);
        useLab.getState().setStatus({ phase: 'error', error: `GPUDevice が失われました (${info.reason}): ${info.message || '詳細なし'}。「再初期化」を押してください。` });
      });
      device.addEventListener('uncapturederror', (ev) => {
        const e = ev as GPUUncapturedErrorEvent;
        console.error('[WebGPU uncaptured error]', e.error.message);
        useLab.getState().setStatus({ warning: `WebGPU エラー: ${e.error.message.slice(0, 160)}` });
      });
    }
    if (cpuOnly) useLab.getState().setConfig({ solver: 'xpbd', compare: false });

    try {
      if (!cpuOnly) {
        st.setStep('weights', 'running');
        await lab.ensureWeights('fp32');
      }
      await lab.rebuild(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      useLab.getState().setStatus({ phase: 'error', error: `初期化に失敗しました: ${msg}` });
      console.error(err);
      return lab;
    }
    useLab.getState().setStatus({ phase: 'ready' });
    scene.renderer.setAnimationLoop((t) => lab.frame(t));
    return lab;
  }

  private async ensureWeights(p: 'fp32' | 'fp16'): Promise<LoadedWeights> {
    const hit = this.weightsCache[p];
    if (hit) return hit;
    const st = useLab.getState();
    st.setStep('weights', 'running');
    const w = await loadBundledWeights(p);
    this.weightsCache[p] = w;
    st.setStep('weights', 'done', `${w.fileName} · ${w.paramCount.toLocaleString()} params · SHA-256 OK`);
    useLab.setState({
      weights: {
        fileName: w.fileName, sha256: w.sha256, verified: w.verified, paramCount: w.paramCount,
        precision: p, checkpoint: w.checkpoint, upstreamCommit: w.upstreamCommit, byteLength: w.byteLength,
      },
    });
    return w;
  }

  // ---------------------------------------------------------------- 構築
  private materialFactory(color: number): () => THREE.Material {
    return () => {
      const translucent = useLab.getState().config.translucent;
      const m = new THREE.MeshPhysicalMaterial({
        color, roughness: 0.3, metalness: 0.0, clearcoat: 0.8, clearcoatRoughness: 0.18,
        sheen: 0.4, sheenColor: new THREE.Color(0xffffff), transparent: true, opacity: translucent ? 0.9 : 1,
      });
      m.userData.baseOpacity = translucent ? 0.9 : 1;
      return m;
    };
  }

  private activeSolverKinds(cfg: LabConfig): SolverKind[] {
    if (this.cpuOnly) return ['xpbd'];
    const meta = EXPERIMENTS.find((e) => e.id === cfg.experiment)!;
    if (cfg.compare && meta.compare) return ['nedo', 'xpbd'];
    return [cfg.solver];
  }

  async rebuild(initial = false): Promise<void> {
    const token = ++this.rebuildToken;
    const st = useLab.getState();
    const cfg = st.config;
    this.lastRebuildKey = REBUILD_KEYS(cfg);
    this.rebuilding = true;
    this.grab.release();
    st.setStatus({ rebuilding: true, halted: null, warning: null });
    try {
      st.setStep('scene', 'running');
      const shape = generateShape(cfg.shape, cfg.resolution);
      Object.assign(this.liveParams, cfg.expParams);
      const def = buildExperimentScene(cfg.experiment, shape, this.liveParams);
      const kinds = this.activeSolverKinds(cfg);
      const material = sanitizeMaterial(cfg.material);
      const setup: LaneSetup = {
        bodies: def.bodies,
        colliders: def.colliders,
        material,
        gravity: [0, -cfg.gravity, 0],
        iterations: cfg.iterations,
        fixedDt: cfg.fixedDt,
      };
      const presetColor = cfg.presetId === 'custom' ? 0x5eead4 : MATERIAL_PRESETS[cfg.presetId].color;
      const bodyColors = def.bodies.map((_, i) => {
        const pid = def.bodyMaterials?.[i];
        return pid ? MATERIAL_PRESETS[pid].color : presetColor;
      });
      const created: PhysicsLane[] = [];
      try {
        for (const kind of kinds) {
          if (kind === 'nedo') {
            if (!this.device) throw new Error('NeDO には WebGPU デバイスが必要です。');
            if (initial) st.setStep('world', 'running', 'createWorld + WGSL pipeline compile');
            if (cfg.precision === 'f16' && !this.device.features.has('shader-f16')) {
              throw new Error('このGPUデバイスは shader-f16 に対応していないため FP16 は使用できません。');
            }
            const weights = await this.ensureWeights(cfg.precision === 'f16' ? 'fp16' : 'fp32');
            let colorIdx = 0;
            const t0 = performance.now();
            const lane = await NedoLane.create({
              device: this.device,
              renderer: this.scene.renderer,
              weights,
              precision: cfg.precision,
              setup,
              createMaterial: () => this.materialFactory(bodyColors[colorIdx++ % bodyColors.length]!)(),
              analyticSurfaceContact: def.analyticSurfaceContact,
              contactStiffness: def.contactStiffness,
              onNaN: () => this.halt('NeDO が NaN を検出しました（nanDetected イベント）。'),
              onDeviceLost: (r) => this.halt(`device lost: ${r}`),
            });
            created.push(lane);
            st.setStep('world', 'done', `backend=webgpu · ${lane.precision} · binding=${lane.bindingMode} · ${(performance.now() - t0).toFixed(0)} ms`);
            st.setStatus({ bindingMode: lane.bindingMode });
          } else {
            let colorIdx = 0;
            created.push(new XpbdLane(setup, () => this.materialFactory(bodyColors[colorIdx++ % bodyColors.length]!)()));
            if (this.cpuOnly) st.setStep('world', 'skipped', 'XPBD (CPU) のみ');
          }
        }
      } catch (e) {
        for (const l of created) l.dispose();
        throw e;
      }
      if (token !== this.rebuildToken || this.disposed) { for (const l of created) l.dispose(); return; }

      this.disposeLanes();
      this.def = def;
      this.shape = shape;
      const spacing = def.laneSpacing;
      created.forEach((lane, i) => {
        const group = new THREE.Group();
        group.position.x = created.length > 1 ? (i === 0 ? -spacing / 2 : spacing / 2) : 0;
        const laneColor = lane.kind === 'nedo' ? NEDO_COLOR : XPBD_COLOR;
        const runtime = def.createRuntime(lane);
        const overlays = lane.bodies.map((b) => new BodyOverlay(b, laneColor));
        for (const b of lane.bodies) group.add(b.mesh);
        for (const o of overlays) group.add(o.group);
        group.add(runtime.visuals);
        const statics: THREE.Object3D[] = [];
        for (const c of def.colliders) { const v = createColliderVisual(c); if (v) { group.add(v); statics.push(v); } }
        // レーン識別リング（色＋UI上の文字ラベルで識別）
        const ring = new THREE.Mesh(new THREE.RingGeometry(spacing * 0.36, spacing * 0.38, 64), new THREE.MeshBasicMaterial({ color: laneColor, transparent: true, opacity: created.length > 1 ? 0.5 : 0.18, side: THREE.DoubleSide }));
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.001;
        group.add(ring);
        statics.push(ring);
        this.scene.laneRoot.add(group);
        this.lanes.push({ lane, group, runtime, overlays, statics, laneColor, baseColors: bodyColors.map((c) => new THREE.Color(c)), metricsBusy: false, lastSolver: null });
      });
      this.scene.laneRoot.updateMatrixWorld(true);
      if (initial || created.length > 1 || cfg.experiment === 'obstacle' || cfg.experiment === 'multi' || cfg.experiment === 'stretch') this.scene.frameLanes(spacing, created.length);
      else this.scene.resetCamera();

      this.clock = new FixedStepClock({ fixedDt: cfg.fixedDt });
      this.clock.speed = cfg.speed;
      this.resetTelemetry();
      const v = shape.vertexCount * def.bodies.length;
      useLab.setState({ meshInfo: { vertices: v, tets: shape.tetCount * def.bodies.length, surfaceTris: (shape.surfaceTriangles.length / 3) * def.bodies.length, edges: this.lanes[0]?.overlays[0] ? this.lanes[0].overlays[0].edges.length / 2 * def.bodies.length : 0 } });
      st.setStatus({ activeSolvers: kinds, playing: !def.startPaused, halted: null });
      st.setStep('scene', 'done', `${shape.kind} · ${shape.vertexCount} verts · ${shape.tetCount} tets · validated`);
    } finally {
      if (token === this.rebuildToken) {
        this.rebuilding = false;
        useLab.getState().setStatus({ rebuilding: false });
      }
    }
  }

  private disposeLanes(): void {
    this.endGrab();
    for (const lr of this.lanes) {
      lr.runtime.dispose();
      for (const o of lr.overlays) o.dispose();
      for (const s of lr.statics) disposeObject(s);
      this.scene.laneRoot.remove(lr.group);
      lr.lane.dispose();
    }
    this.lanes = [];
  }

  // ---------------------------------------------------------------- 設定変更
  private onConfig(next: LabConfig, prev: LabConfig): void {
    if (next.experiment !== prev.experiment) this.grab.release();
    if (REBUILD_KEYS(next) !== this.lastRebuildKey) {
      void this.rebuild().catch((e) => this.reportError(e));
      return;
    }
    Object.assign(this.liveParams, next.expParams);
    if (next.material !== prev.material && !this.def?.bodyMaterials) {
      const m = sanitizeMaterial(next.material);
      for (const lr of this.lanes) lr.lane.setMaterial(m);
    }
    if (next.presetId !== prev.presetId && !this.def?.bodyMaterials) {
      const color = next.presetId === 'custom' ? null : MATERIAL_PRESETS[next.presetId].color;
      if (color !== null) for (const lr of this.lanes) lr.baseColors = lr.baseColors.map(() => new THREE.Color(color));
    }
    if (next.iterations !== prev.iterations) for (const lr of this.lanes) lr.lane.setIterations(next.iterations);
    if (next.gravity !== prev.gravity) for (const lr of this.lanes) lr.lane.setGravity([0, -next.gravity, 0]);
    if (next.speed !== prev.speed) this.clock.speed = next.speed;
    if (next.shadows !== prev.shadows) this.scene.setShadows(next.shadows);
    if (next.translucent !== prev.translucent) {
      for (const lr of this.lanes) for (const b of lr.lane.bodies) {
        const m = b.mesh.material as THREE.MeshPhysicalMaterial;
        m.userData.baseOpacity = next.translucent ? 0.9 : 1;
      }
      for (const lr of this.lanes) for (const o of lr.overlays) o.update(this.overlayOptions(lr, o.body.index), true);
    }
    if (next.interaction !== prev.interaction) this.applyInteractionMode();
  }

  private applyInteractionMode(): void {
    const c = this.scene.controls;
    c.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
    // タッチ: Pullモードでは1本指で物体を掴む（物体外なら回転）、2本指でズーム・パン
    c.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  }

  private reportError(e: unknown): void {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(e);
    useLab.getState().setStatus({ phase: 'error', error: msg, rebuilding: false });
  }

  // ---------------------------------------------------------------- 操作
  play(on?: boolean): void {
    const st = useLab.getState();
    const playing = on ?? !st.status.playing;
    if (playing && st.status.halted) return;
    st.setStatus({ playing });
  }

  /** 停止中に固定dtを正確に1回進める */
  stepOnce(): void {
    if (this.rebuilding || useLab.getState().status.playing) return;
    for (const lr of this.lanes) lr.lane.step(1, lr.runtime.kinematic ? (i) => lr.runtime.beforeStep(i) : undefined);
  }

  reset(): void {
    if (this.rebuilding) return;
    this.grab.release();
    for (const lr of this.lanes) { lr.runtime.reset(); lr.lane.reset(); for (const o of lr.overlays) o.update(this.overlayOptions(lr, o.body.index), true); }
    this.clock.reset();
    this.resetTelemetry();
    useLab.getState().setStatus({ halted: null, warning: null, playing: !this.def?.startPaused });
  }

  command(cmd: string): void {
    if (cmd === 'drop') { this.reset(); useLab.getState().setStatus({ playing: true }); return; }
    if (cmd === 'start' && useLab.getState().config.experiment === 'recovery') { this.play(true); return; }
    for (const lr of this.lanes) lr.runtime.command(cmd);
    if (!useLab.getState().status.playing && cmd !== 'reverse') this.play(true);
  }

  releaseGrab(): void { this.grab.release(); }

  resetCamera(): void {
    const n = this.lanes.length;
    if (this.def && (n > 1 || this.def.laneSpacing > 0.7)) this.scene.frameLanes(this.def.laneSpacing, n);
    else this.scene.resetCamera();
  }

  private beginGrab(bodyIndex: number, vertex: number, target: Vec3, laneIndex: number): void {
    const cfg = useLab.getState().config;
    const shape = this.shape!;
    // 物体質量に比例した、暴走しない有限の剛性・最大力・減衰
    const volume = this.lanes[0]?.overlays[0]?.diag.restVolumeTotal ?? 0.007;
    const mass = cfg.material.density * volume;
    const opts = { stiffness: 70 * mass, maxForce: 30 * mass, damping: 0.8 * mass, radius: Math.max(0.02, shape.halfExtents[1] * 0.3) };
    for (const lr of this.lanes) lr.lane.beginGrab(bodyIndex, vertex, target, opts);
    this.grabState = { laneIndex, bodyIndex, vertex };
  }

  private endGrab(): void {
    for (const lr of this.lanes) lr.lane.endGrab();
    this.grabState = null;
    this.grabMarker.visible = false;
    this.grabLine.visible = false;
  }

  private pickTargets(): PickTarget[] {
    const out: PickTarget[] = [];
    this.lanes.forEach((lr, li) => lr.overlays.forEach((o) => out.push({ laneIndex: li, bodyIndex: o.body.index, pickMesh: o.pickMesh, laneGroup: lr.group })));
    return out;
  }

  private onKey(e: KeyboardEvent): void {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const st = useLab.getState();
    switch (e.key) {
      case ' ': e.preventDefault(); this.play(); break;
      case 'r': case 'R': this.reset(); break;
      case 'n': case 'N': this.stepOnce(); break;
      case 'd': case 'D':
        if (['drop', 'obstacle', 'multi'].includes(st.config.experiment)) this.command('drop');
        break;
      case 'w': case 'W': st.setConfig({ visMode: st.config.visMode === 'wireframe' ? 'surface' : 'wireframe' }); break;
      case 'Escape': this.grab.release(); break;
    }
  }

  private halt(reason: string): void {
    const st = useLab.getState();
    if (st.status.halted) return;
    st.setStatus({ halted: reason, playing: false });
  }

  // ---------------------------------------------------------------- ループ
  private overlayOptions(lr: LaneRuntime, bodyIndex: number) {
    const cfg = useLab.getState().config;
    const colliders: ColliderSpec[] = [...(this.def?.colliders ?? []), ...(lr.runtime.kinematicSpecs?.() ?? [])];
    return { mode: cfg.visMode, xray: cfg.xray, section: cfg.section, sectionCut: cfg.sectionCut, baseColor: lr.baseColors[bodyIndex] ?? new THREE.Color(0xffffff), colliders };
  }

  private frame(now: number): void {
    if (this.disposed) return;
    const dtReal = (now - this.lastFrame) / 1000;
    this.lastFrame = now;
    this.frameMsEma = this.frameMsEma * 0.9 + Math.min(250, dtReal * 1000) * 0.1;
    this.fpsFrames++;
    if (now - this.fpsT0 >= 500) { this.fps = (this.fpsFrames * 1000) / (now - this.fpsT0); this.fpsFrames = 0; this.fpsT0 = now; }

    const st = useLab.getState();
    if (!this.rebuilding && !this.benchmarking && this.lanes.length > 0) {
      const playing = st.status.playing && !st.status.halted;
      this.clock.paused = !playing;
      const tick = this.clock.tick(dtReal);
      if (tick.steps > 0) {
        for (const lr of this.lanes) lr.lane.step(tick.steps, lr.runtime.kinematic ? (i) => lr.runtime.beforeStep(i) : undefined);
      }
      for (const lr of this.lanes) {
        lr.lane.pollReadback();
        lr.runtime.updateVisuals();
        for (const o of lr.overlays) o.update(this.overlayOptions(lr, o.body.index));
      }
      this.updateGrabVisual();
    }
    this.scene.render();
    if (now - this.lastSample >= SAMPLE_INTERVAL_MS && !this.sampling && !this.rebuilding && !this.benchmarking) {
      this.lastSample = now;
      void this.sample(now);
    }
  }

  private updateGrabVisual(): void {
    const g = this.grabState;
    if (!g || !this.grab.grabbing) { this.grabMarker.visible = false; this.grabLine.visible = false; return; }
    const lr = this.lanes[g.laneIndex];
    const body = lr?.lane.bodies[g.bodyIndex];
    if (!lr || !body) return;
    const p = body.latestPositions;
    const v = new THREE.Vector3(p[g.vertex * 3]!, p[g.vertex * 3 + 1]!, p[g.vertex * 3 + 2]!);
    lr.group.localToWorld(v);
    this.grabMarker.position.copy(v);
    this.grabMarker.visible = true;
    const la = this.grabLine.geometry.getAttribute('position') as THREE.BufferAttribute;
    la.setXYZ(0, v.x, v.y, v.z);
    la.setXYZ(1, this.grab.worldTarget.x, this.grab.worldTarget.y, this.grab.worldTarget.z);
    la.needsUpdate = true;
    this.grabLine.visible = true;
  }

  private ring(key: string): RingBuffer {
    let r = this.rings.get(key);
    if (!r) { r = new RingBuffer(GRAPH_CAPACITY); this.rings.set(key, r); }
    return r;
  }

  private resetTelemetry(): void {
    for (const r of this.rings.values()) r.clear();
    this.wallT0 = performance.now();
    useLab.setState({ graphs: [] });
  }

  private aggregateShape(lr: LaneRuntime): BodyShapeMetrics | null {
    let agg: BodyShapeMetrics | null = null;
    let volW = 0;
    for (const o of lr.overlays) {
      const m = computeShapeMetrics(o.diag, o.body.latestPositions);
      const w = o.diag.restVolumeTotal;
      if (!agg) { agg = { ...m }; volW = w; continue; }
      agg.volumeRatio = (agg.volumeRatio * volW + m.volumeRatio * w) / (volW + w);
      agg.signedVolumeRatio = (agg.signedVolumeRatio * volW + m.signedVolumeRatio * w) / (volW + w);
      agg.meanStrain = (agg.meanStrain * volW + m.meanStrain * w) / (volW + w);
      agg.invertedTets += m.invertedTets;
      agg.minDetF = Math.min(agg.minDetF, m.minDetF);
      agg.maxStrain = Math.max(agg.maxStrain, m.maxStrain);
      agg.maxShapeDisplacement = Math.max(agg.maxShapeDisplacement, m.maxShapeDisplacement);
      agg.heightRatio = Math.max(agg.heightRatio, m.heightRatio);
      volW += w;
    }
    return agg;
  }

  private async sample(now: number): Promise<void> {
    this.sampling = true;
    try {
      const t = (now - this.wallT0) / 1000;
      const lanes = this.lanes;
      const results = await Promise.all(lanes.map(async (lr) => {
        // 読み戻し待ちの前に時刻を確定させる（レーン間で同一時刻を比較するため）
        const simTime = lr.lane.simTime;
        const stepCount = lr.lane.stepCount;
        const finite = lr.lane.bodies.every((b) => allFinite(b.latestPositions));
        const shape = finite ? this.aggregateShape(lr) : null;
        let solver = lr.lastSolver;
        if (!lr.metricsBusy) {
          lr.metricsBusy = true;
          try { solver = await lr.lane.readSolverMetrics(); lr.lastSolver = solver; }
          catch (e) { console.warn('readSolverMetrics failed', e); }
          finally { lr.metricsBusy = false; }
        }
        const totalTets = lr.lane.bodies.reduce((a, b) => a + b.tetCount, 0);
        const lm: LaneMetrics = {
          solver: lr.lane.kind,
          simTime,
          stepCount,
          vertices: lr.lane.bodies.reduce((a, b) => a + b.vertexCount, 0),
          tets: totalTets,
          surfaceTriangles: lr.lane.bodies.reduce((a, b) => a + b.shape.surfaceTriangles.length / 3, 0),
          iterations: lr.lane.iterations,
          shape,
          maxSpeed: solver?.maxSpeed ?? null,
          contactVertexCount: solver?.contactVertexCount ?? null,
          contactLoadN: solver?.contactLoadN ?? null,
          gradRms: solver?.gradRms ?? null,
          inverted: solver?.invertedReported ?? null,
          nanDetected: !finite || Boolean(solver?.nanDetected),
          cpuStepMs: lr.lane.lastStats.steps > 0 ? lr.lane.lastStats.cpuMs / lr.lane.lastStats.steps : null,
        };
        return { lr, lm, totalTets };
      }));
      if (this.disposed || lanes !== this.lanes) return;
      let warning: string | null = null;
      for (const { lr, lm, totalTets } of results) {
        const k = lr.lane.kind;
        if (lm.nanDetected) this.halt(`${k.toUpperCase()}: 非有限値（NaN/Inf）を検出したためシミュレーションを停止しました。リセットしてください。`);
        const inv = lm.shape?.invertedTets ?? 0;
        if (inv > 0) {
          warning = `${k.toUpperCase()}: 反転四面体 ${inv} / ${totalTets}（体積比の値は反転を含む）`;
          if (inv > totalTets * 0.25) this.halt(`${k.toUpperCase()}: 四面体の ${(100 * inv / totalTets).toFixed(0)}% が反転したため停止しました（大変形による破綻）。`);
        }
        if (lm.shape) {
          this.ring(`vol-${k}`).push(t, lm.shape.volumeRatio * 100);
          this.ring(`strain-${k}`).push(t, lm.shape.maxStrain);
          this.ring(`height-${k}`).push(t, lm.shape.heightRatio * 100);
        }
        if (lm.cpuStepMs !== null) this.ring(`cpu-${k}`).push(t, lr.lane.lastStats.cpuMs);
      }
      this.ring('frame').push(t, this.frameMsEma);
      const kinds = results.map((r) => r.lr.lane.kind);
      const color = (k: SolverKind) => (k === 'nedo' ? '#51e593' : '#69c3e6');
      const graphs: GraphSeries[] = [];
      for (const k of kinds) graphs.push({ key: `vol-${k}`, label: `Volume ratio · ${k.toUpperCase()}`, unit: '%', points: this.ring(`vol-${k}`).toArray(), color: color(k) });
      for (const k of kinds) graphs.push({ key: `height-${k}`, label: `Height ratio · ${k.toUpperCase()}`, unit: '%', points: this.ring(`height-${k}`).toArray(), color: color(k) });
      for (const k of kinds) graphs.push({ key: `strain-${k}`, label: `Max strain ‖E‖ · ${k.toUpperCase()}`, unit: '', points: this.ring(`strain-${k}`).toArray(), color: color(k) });
      graphs.push({ key: 'frame', label: 'Frame time (render loop)', unit: 'ms', points: this.ring('frame').toArray(), color: '#e5e6dd' });
      for (const k of kinds) graphs.push({ key: `cpu-${k}`, label: `CPU encode/compute per frame · ${k.toUpperCase()}`, unit: 'ms', points: this.ring(`cpu-${k}`).toArray(), color: color(k) });
      const st = useLab.getState();
      useLab.setState({
        telemetry: { fps: this.fps, frameMs: this.frameMsEma, lanes: results.map((r) => r.lm), droppedTime: this.clock.totalDropped, overloaded: this.clock.lastOverloaded },
        graphs,
        expStatus: lanes.map((lr) => lr.runtime.status()),
      });
      if (st.status.warning !== warning && !st.status.warning?.startsWith('WebGPU')) st.setStatus({ warning });
    } finally {
      this.sampling = false;
    }
  }

  // ---------------------------------------------------------------- ベンチマーク（描画なし）
  async runBenchmark(substeps = 300): Promise<void> {
    if (this.benchmarking || !this.shape) return;
    this.benchmarking = true;
    this.grab.release();
    useLab.setState({ benchRunning: true, bench: null });
    const cfg = useLab.getState().config;
    const results: BenchmarkResult[] = [];
    try {
      const shape = this.shape;
      const material = sanitizeMaterial(cfg.material);
      const start = translated(shape.restPositions, [0, 0.5, 0]);
      if (this.device && !this.cpuOnly) {
        const weights = await this.ensureWeights(cfg.precision === 'f16' ? 'fp16' : 'fp32');
        const world = await createWorld({
          device: this.device, precision: cfg.precision, weights: weights.buffer.slice(0), fixedDt: cfg.fixedDt,
          solverIterations: cfg.iterations, gravity: [0, -cfg.gravity, 0], maxSubsteps: 16,
          contact: { dat: true, tetInversionGuard: true, refreshMode: 'substep', bodyContactStiffness: NEDO_CONTACT_STIFFNESS },
        });
        try {
          world.addSoftBody({ positions: shape.restPositions, tetrahedra: shape.tetrahedra, initialPositions: start, selfContact: false,
            material: { youngModulus: material.youngModulusPa, poissonRatio: material.poissonRatio, density: material.density, dampingRate: material.dampingRate, friction: material.friction } });
          world.addCollider({ type: 'plane', normal: [0, 1, 0], offset: 0 });
          world.step(30);
          await this.device.queue.onSubmittedWorkDone();
          const t0 = performance.now();
          for (let k = 0; k < substeps; k += 5) world.step(5);
          await this.device.queue.onSubmittedWorkDone();
          const ms = performance.now() - t0;
          results.push({ solver: 'nedo', substeps, wallMs: ms, msPerSubstep: ms / substeps, vertices: shape.vertexCount, tets: shape.tetCount, iterations: cfg.iterations, precision: world.precision,
            note: 'WebGPU, 5 substeps/submit, onSubmittedWorkDone まで待機した実時間（描画なし）' });
        } finally { world.dispose(); }
      }
      const xs = new XpbdSolver([{ restPositions: shape.restPositions, initialPositions: start, tetrahedra: shape.tetrahedra }], material, [0, -cfg.gravity, 0], cfg.iterations, cfg.fixedDt);
      xs.addCollider({ type: 'plane', normal: [0, 1, 0], offset: 0 });
      for (let k = 0; k < 30; k++) xs.step();
      const t1 = performance.now();
      for (let k = 0; k < substeps; k++) xs.step();
      const ms = performance.now() - t1;
      results.push({ solver: 'xpbd', substeps, wallMs: ms, msPerSubstep: ms / substeps, vertices: shape.vertexCount, tets: shape.tetCount, iterations: cfg.iterations, precision: 'fp64 (JS)',
        note: 'CPU メインスレッド、JavaScript、描画なし' });
      useLab.setState({ bench: results });
    } catch (e) {
      this.reportError(e);
    } finally {
      this.benchmarking = false;
      this.lastFrame = performance.now();
      useLab.setState({ benchRunning: false });
    }
  }

  // ---------------------------------------------------------------- テスト用の読み取り専用状態
  debugState(): LabDebugState {
    const lane = this.lanes[0];
    return {
      solvers: this.lanes.map((l) => l.lane.kind),
      backend: this.scene.isWebGPU ? 'webgpu' : 'webgl',
      precision: lane && lane.lane instanceof NedoLane ? lane.lane.precision : 'n/a',
      simTime: lane?.lane.simTime ?? 0,
      stepCount: lane?.lane.stepCount ?? 0,
      playing: useLab.getState().status.playing,
      bodies: (lane?.lane.bodies ?? []).map((b) => {
        const p = b.latestPositions;
        let minY = Infinity, maxY = -Infinity, cy = 0;
        for (let i = 1; i < p.length; i += 3) { minY = Math.min(minY, p[i]!); maxY = Math.max(maxY, p[i]!); cy += p[i]!; }
        return { minY, maxY, height: maxY - minY, centroidY: cy / (p.length / 3), finite: allFinite(p), readbackSeq: b.readbackSeq };
      }),
    };
  }

  /** テスト用: 直近のベンチマーク結果と描画中のテレメトリ（UI と同じ値） */
  debugBenchmark(): { bench: BenchmarkResult[] | null; running: boolean; fps: number | null } {
    const st = useLab.getState();
    return { bench: st.bench, running: st.benchRunning, fps: st.telemetry?.fps ?? null };
  }

  /** テスト用: 各レーンの経過時間とステップ数（比較時の同期確認） */
  debugLaneTimes(): Array<{ solver: string; simTime: number; stepCount: number }> {
    return this.lanes.map((l) => ({ solver: l.lane.kind, simTime: l.lane.simTime, stepCount: l.lane.stepCount }));
  }

  /** テスト用: 指定レーン・物体の最新頂点位置のコピー */
  debugPositions(laneIndex = 0, bodyIndex = 0): number[] {
    const b = this.lanes[laneIndex]?.lane.bodies[bodyIndex];
    return b ? Array.from(b.latestPositions) : [];
  }

  /** テスト用: プログラムから掴み操作を行う（UIと同じ経路でレーンへ適用） */
  debugGrab(vertex: number, target: Vec3 | null): void {
    if (target) {
      if (!this.grabState) this.beginGrab(0, vertex, target, 0);
      else for (const lr of this.lanes) lr.lane.updateGrab(target);
    } else this.endGrab();
  }

  dispose(): void {
    this.disposed = true;
    this.unsub();
    window.removeEventListener('keydown', this.keyHandler);
    this.grab.dispose();
    this.disposeLanes();
    disposeObject(this.grabMarker);
    disposeObject(this.grabLine);
    this.scene.dispose();
  }
}
