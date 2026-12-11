// NeDO ソルバーアダプター: nedo-web-sim@0.5.0 の World を包み、レーンAPIへ橋渡しする。
// 物理エネルギー・勾配・接触・DAT・頂点更新はすべてライブラリ（WebGPU/WGSL + 学習済みGNN）に委譲する。
// このクラスは XPBD 等へ自動フォールバックしない。初期化失敗時は例外をそのまま投げる。
import * as THREE from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import {
  createWorld,
  type BodyReadbackStream,
  type Collider,
  type GrabHandle,
  type SoftBody,
  type World,
} from 'nedo-web-sim';
import { createGeometryFromTetMesh, createThreeBinding, type ThreeBinding } from 'nedo-web-sim/three';
import type { BodyInit, GrabOptionsLite, LaneBody, LaneSetup, LaneSolverMetrics, PhysicsLane, SolverStepStats } from '../core/lane.ts';
import type { ColliderSpec, KinematicColliderHandle, MaterialParams, SolverCapabilities, Vec3 } from '../core/types.ts';
import { translated } from '../mesh/shapes.ts';
import type { LoadedWeights } from './weights.ts';

export interface NedoLaneOptions {
  device: GPUDevice;
  renderer: WebGPURenderer;
  weights: LoadedWeights;
  precision: 'fp32' | 'f16';
  setup: LaneSetup;
  createMaterial: () => THREE.Material;
  analyticSurfaceContact: boolean;
  contactStiffness?: number;
  onNaN?: () => void;
  onDeviceLost?: (reason: string) => void;
}

interface NedoBody extends LaneBody {
  soft: SoftBody;
  binding: ThreeBinding;
  stream: BodyReadbackStream;
  latestPositions: Float32Array;
  readbackSeq: number;
}

function toNedoMaterial(m: MaterialParams) {
  return {
    youngModulus: m.youngModulusPa,
    poissonRatio: m.poissonRatio,
    density: m.density,
    dampingRate: m.dampingRate,
    friction: m.friction,
    clothFriction: m.friction,
  };
}

/**
 * コライダー接触バリア剛性。ライブラリ既定値は 1000 だが、実測で DROP 時の床貫通が
 * 最大 6.7 mm（LOW）、PRESS(FIRM GEL) 時のプレート貫通が約 16 mm となったため 20000 に調整した。
 * 20000 では床貫通 < 0.1 mm、PRESS 貫通 約 3 mm、反転・NaN なし（docs/NEDO_INTEGRATION.md 参照）。
 */
export const NEDO_CONTACT_STIFFNESS = 20000;

export const NEDO_CAPABILITIES: SolverCapabilities = {
  grab: true,
  kinematicColliders: true,
  pins: true,
  contactLoad: true,
  gradientRms: true,
  interBodyContact: true,
  gpuDirectRender: true,
};

export class NedoLane implements PhysicsLane {
  readonly kind = 'nedo' as const;
  readonly capabilities = NEDO_CAPABILITIES;
  readonly bodies: NedoBody[] = [];
  readonly fixedDt: number;
  readonly lastStats: SolverStepStats = { cpuMs: 0, steps: 0 };
  readonly bindingMode: string;
  private world: World;
  private device: GPUDevice;
  private grabHandle: GrabHandle | null = null;
  private pinned: Map<number, Uint32Array> = new Map();
  private _iterations: number;
  private _nanFlag = false;
  private disposers: Array<() => void> = [];

  private constructor(world: World, device: GPUDevice, setup: LaneSetup) {
    this.world = world;
    this.device = device;
    this.fixedDt = setup.fixedDt;
    this._iterations = setup.iterations;
    this.bindingMode = 'webgpu-direct';
  }

  static async create(opts: NedoLaneOptions): Promise<NedoLane> {
    const { setup } = opts;
    const world = await createWorld({
      device: opts.device,
      backend: 'webgpu',
      precision: opts.precision,
      weights: opts.weights.buffer.slice(0),
      fixedDt: setup.fixedDt,
      solverIterations: setup.iterations,
      gravity: setup.gravity,
      maxSubsteps: 16,
      contact: {
        dat: true,
        tetInversionGuard: true,
        refreshMode: 'substep',
        analyticSurfaceContact: opts.analyticSurfaceContact,
        bodyContactStiffness: opts.contactStiffness ?? NEDO_CONTACT_STIFFNESS,
      },
    });
    if (world.backend !== 'webgpu') {
      world.dispose();
      throw new Error(`NeDO World が WebGPU バックエンドで初期化されませんでした (backend=${world.backend})`);
    }
    await world.warmPipelines(['tet', 'telemetry', ...(opts.analyticSurfaceContact ? (['analyticSurface'] as const) : [])]);
    const lane = new NedoLane(world, opts.device, setup);
    lane.disposers.push(world.on('nanDetected', () => { lane._nanFlag = true; opts.onNaN?.(); }));
    lane.disposers.push(world.on('deviceLost', (e) => opts.onDeviceLost?.(e.reason || e.message)));

    for (const c of setup.colliders) lane.addColliderInternal(c);
    setup.bodies.forEach((b, i) => lane.addBody(b, i, setup.material, opts));
    // トポロジー構築と初期描画同期
    lane.syncRender();
    let mode = 'webgpu-direct';
    for (const b of lane.bodies) if (b.binding.mode !== 'webgpu-direct') mode = b.binding.mode;
    (lane as { bindingMode: string }).bindingMode = mode;
    return lane;
  }

  private addBody(init: BodyInit, index: number, material: MaterialParams, opts: NedoLaneOptions): void {
    const { shape } = init;
    const initial = init.initialPositions ?? translated(shape.restPositions, init.position);
    const soft = this.world.addSoftBody({
      positions: shape.restPositions,
      tetrahedra: shape.tetrahedra,
      initialPositions: initial,
      material: toNedoMaterial(init.material ?? material),
      selfContact: false, // 凸形状: 自己接触は省略（物体間接触は有効）
      label: `body-${index}`,
    });
    const geometry = createGeometryFromTetMesh(initial, shape.tetrahedra);
    const colors = new Float32Array(shape.vertexCount * 3).fill(1);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mesh = new THREE.Mesh(geometry, opts.createMaterial());
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const binding = createThreeBinding({ renderer: opts.renderer, world: this.world, body: soft, mesh });
    const stream = soft.createReadbackStream();
    this.bodies.push({
      index,
      shape,
      vertexCount: shape.vertexCount,
      tetCount: shape.tetCount,
      mesh,
      soft,
      binding,
      stream,
      latestPositions: new Float32Array(initial),
      initialPositions: new Float32Array(initial),
      readbackSeq: 0,
    });
  }

  private addColliderInternal(spec: ColliderSpec): Collider {
    switch (spec.type) {
      case 'plane': return this.world.addCollider({ type: 'plane', normal: spec.normal, offset: spec.offset, friction: spec.friction });
      case 'box': return this.world.addCollider({ type: 'box', center: spec.center, halfExtents: spec.halfExtents, rotation: spec.rotation, friction: spec.friction, label: spec.label });
      case 'sphere': return this.world.addCollider({ type: 'sphere', center: spec.center, radius: spec.radius, friction: spec.friction });
      case 'capsule': return this.world.addCollider({ type: 'capsule', a: spec.a, b: spec.b, radius: spec.radius, friction: spec.friction });
    }
  }

  // ライブラリの World は物体を reset しても simTime / stepCount を戻さないため、
  // リセット時点の値を差し引いて「実験開始からの時間」を返す（XPBD レーンと同じ基準にそろえる）。
  private simTimeOrigin = 0;
  private stepCountOrigin = 0;
  get simTime(): number { return this.world.simTime - this.simTimeOrigin; }
  get stepCount(): number { return this.world.stepCount - this.stepCountOrigin; }
  get iterations(): number { return this._iterations; }
  get precision(): 'fp32' | 'f16' { return this.world.precision; }

  addKinematicCollider(spec: ColliderSpec): KinematicColliderHandle {
    const c = this.addColliderInternal(spec);
    return {
      spec,
      setPosition: (center: Vec3, rotation) => c.setTransform(center, rotation),
    };
  }

  step(count: number, beforeEach?: (i: number) => void): void {
    if (count <= 0 || this.world.isDisposed) { this.lastStats.steps = 0; return; }
    const t0 = performance.now();
    const enc = this.device.createCommandEncoder({ label: 'lab-nedo-frame' });
    if (beforeEach) {
      // キネマティック要素を各固定ステップの時刻に合わせて更新（コマンド順にスナップショットされる）
      for (let i = 0; i < count; i++) {
        beforeEach(i);
        this.world.encodeStep(enc, 1, { exportRender: i === count - 1 });
      }
    } else {
      this.world.encodeStep(enc, count);
    }
    for (const b of this.bodies) b.binding.update(enc);
    this.device.queue.submit([enc.finish()]);
    // 非同期の読み戻し（進行中ならスキップ）。描画ループはブロックしない。
    for (const b of this.bodies) b.stream.scheduleReadback();
    this.lastStats.cpuMs = performance.now() - t0;
    this.lastStats.steps = count;
  }

  syncRender(): void {
    if (this.world.isDisposed) return;
    const enc = this.device.createCommandEncoder({ label: 'lab-nedo-sync' });
    for (const b of this.bodies) b.binding.update(enc);
    this.device.queue.submit([enc.finish()]);
    for (const b of this.bodies) b.stream.scheduleReadback();
  }

  pollReadback(): boolean {
    let any = false;
    for (const b of this.bodies) {
      if (b.stream.consumeLatest(b.latestPositions)) { b.readbackSeq++; any = true; }
    }
    return any;
  }

  reset(): void {
    this.endGrab();
    for (const b of this.bodies) {
      this.clearPins(b.index);
      b.soft.reset(b.initialPositions);
      b.latestPositions.set(b.initialPositions);
    }
    this._nanFlag = false;
    this.simTimeOrigin = this.world.simTime;
    this.stepCountOrigin = this.world.stepCount;
    this.syncRender();
  }

  resetBody(index: number, positions: Float32Array): void {
    const b = this.bodies[index];
    if (!b) return;
    b.soft.reset(positions);
    b.latestPositions.set(positions);
    this.syncRender();
  }

  setMaterial(m: MaterialParams): void {
    for (const b of this.bodies) b.soft.setMaterial(toNedoMaterial(m));
  }

  setGravity(g: Vec3): void { this.world.setGravity(g); }

  setIterations(n: number): void {
    this._iterations = n;
    this.world.setSolverIterations(n);
  }

  beginGrab(bodyIndex: number, vertex: number, target: Vec3, opts: GrabOptionsLite): void {
    this.endGrab();
    const b = this.bodies[bodyIndex];
    if (!b) return;
    this.grabHandle = b.soft.grab(vertex, target, { stiffness: opts.stiffness, maxForce: opts.maxForce, damping: opts.damping, radius: opts.radius });
  }

  updateGrab(target: Vec3): void { this.grabHandle?.setTarget(target); }

  endGrab(): void {
    if (this.grabHandle) { this.grabHandle.release(); this.grabHandle = null; }
  }

  setPins(bodyIndex: number, indices: Uint32Array, targets: Float32Array): void {
    const b = this.bodies[bodyIndex];
    if (!b) return;
    this.pinned.set(bodyIndex, indices);
    b.soft.setPinTargets(indices, targets);
  }

  clearPins(bodyIndex: number): void {
    const b = this.bodies[bodyIndex];
    const idx = this.pinned.get(bodyIndex);
    if (!b || !idx) return;
    for (let i = 0; i < idx.length; i++) b.soft.unpinVertex(idx[i]!);
    this.pinned.delete(bodyIndex);
  }

  async readSolverMetrics(): Promise<LaneSolverMetrics> {
    if (this.world.isDisposed) return { maxSpeed: null, contactVertexCount: null, contactLoadN: null, gradRms: null, invertedReported: null, nanDetected: false };
    const [tel, diag] = await Promise.all([this.world.readTelemetry(), this.world.readDiagnostics()]);
    let contacts = 0, load = 0, maxSpeed = 0;
    for (const t of tel) { contacts += t.contactVertexCount; load += t.totalContactLoad; maxSpeed = Math.max(maxSpeed, t.maxSpeed); }
    const grad = diag.groupGradRms.length ? Math.max(...diag.groupGradRms) : null;
    return {
      maxSpeed,
      contactVertexCount: contacts,
      contactLoadN: load,
      gradRms: grad,
      invertedReported: diag.invertedTetCount,
      nanDetected: diag.nanDetected || this._nanFlag,
    };
  }

  dispose(): void {
    this.endGrab();
    for (const d of this.disposers) d();
    for (const b of this.bodies) {
      b.stream.dispose();
      b.binding.dispose();
      b.mesh.geometry.dispose();
      (b.mesh.material as THREE.Material).dispose();
    }
    // 共有GPUDeviceはThree.jsの所有物。world.dispose() はデバイスを破棄しない（ライブラリ仕様）。
    this.world.dispose();
  }
}
