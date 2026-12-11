// 実験モード（仕様書 6章）。各実験はシーン構成（物体・コライダー）と、
// レーンごとのランタイム（キネマティック拘束・コライダーの時間発展）を定義する。
// 物体の頂点を直接スケール・移動することはしない（キネマティックなコライダー／ピン拘束のみを動かす）。
import * as THREE from 'three';
import type { BodyInit, PhysicsLane } from '../physics/core/lane.ts';
import type { ColliderSpec, MaterialParams, Quat, Vec3 } from '../physics/core/types.ts';
import { MATERIAL_PRESETS, type MaterialPresetId } from '../physics/core/params.ts';
import type { GeneratedShape } from '../physics/mesh/shapes.ts';

export type ExperimentId = 'drop' | 'grab' | 'press' | 'stretch' | 'twist' | 'obstacle' | 'recovery' | 'multi';
export type ObstacleCourse = 'stairs' | 'pegs' | 'ramp';

export interface ExperimentParams {
  dropHeight: number; // 物体中心の高さ (m)
  pressRatio: number; // 目標圧縮率 0..0.5
  pressSpeed: number; // m/s (<= 0.10)
  stretchRatio: number; // 全長に対する伸び 0..0.6
  stretchSpeed: number; // m/s
  twistAngleDeg: number; // 0..180
  twistSpeedDeg: number; // deg/s
  obstacleCourse: ObstacleCourse;
  recoverySquash: number; // 0..0.45
  multiCount: number; // 2..6
  multiMixed: boolean;
}

export const DEFAULT_EXPERIMENT_PARAMS: ExperimentParams = {
  dropHeight: 0.75,
  pressRatio: 0.35,
  pressSpeed: 0.08,
  stretchRatio: 0.35,
  stretchSpeed: 0.08,
  twistAngleDeg: 120,
  twistSpeedDeg: 90,
  obstacleCourse: 'stairs',
  recoverySquash: 0.35,
  multiCount: 4,
  multiMixed: true,
};

export interface ExperimentMeta {
  id: ExperimentId;
  label: string;
  labelJa: string;
  priority: 'P0' | 'P1' | 'P2';
  hint: string;
  /** 比較モード（NeDO vs XPBD）に対応するか */
  compare: boolean;
}

export const EXPERIMENTS: ExperimentMeta[] = [
  { id: 'drop', label: 'DROP', labelJa: '自由落下', priority: 'P0', hint: '床への自由落下。潰れ方・反発・減衰を観察。D キーで再落下。', compare: true },
  { id: 'grab', label: 'GRAB', labelJa: '掴む', priority: 'P0', hint: '物体表面を左ドラッグ（Pullモード）で掴んで引っ張る。離すと自律的に復元。', compare: true },
  { id: 'press', label: 'PRESS', labelJa: '圧縮', priority: 'P0', hint: '上下プレートで圧縮。横方向への膨張と体積比を観察。', compare: true },
  { id: 'stretch', label: 'STRETCH', labelJa: '引き伸ばし', priority: 'P1', hint: '両端の頂点群を固定具（キネマティック拘束）で左右に引く。', compare: true },
  { id: 'twist', label: 'TWIST', labelJa: 'ねじり', priority: 'P1', hint: '両端を固定し右端を回転。せん断変形と解放後の復元。', compare: true },
  { id: 'obstacle', label: 'OBSTACLE', labelJa: '障害物', priority: 'P1', hint: '階段・ペグ・斜面への落下。複数接触と摩擦。', compare: true },
  { id: 'recovery', label: 'RECOVERY', labelJa: '復元', priority: 'P1', hint: '潰れた（反転のない）初期形状から復元を開始。', compare: true },
  { id: 'multi', label: 'MULTI BODY', labelJa: '複数物体', priority: 'P2', hint: '複数の柔軟物体を落下。物体間衝突（NeDOのみ）。', compare: false },
];

export const FLOOR: ColliderSpec = { type: 'plane', normal: [0, 1, 0], offset: 0 };
const GAP = 0.004; // 初期配置で床・プレートと重ならないための隙間

export interface ExperimentStatus {
  phase: string;
  readouts: Array<{ label: string; value: string }>;
  actions: Array<{ id: string; label: string; disabled?: boolean }>;
}

export interface ExperimentRuntime {
  readonly kinematic: boolean;
  beforeStep(i: number): void;
  /** レーンローカル座標のキネマティック可視化オブジェクト */
  readonly visuals: THREE.Object3D;
  updateVisuals(): void;
  command(cmd: string): void;
  status(): ExperimentStatus;
  reset(): void;
  dispose(): void;
  /** 現在位置のキネマティックコライダー（CONTACT診断用） */
  kinematicSpecs?(): ColliderSpec[];
}

export interface ExperimentScene {
  bodies: BodyInit[];
  colliders: ColliderSpec[];
  analyticSurfaceContact: boolean;
  /** NeDO のコライダー接触バリア剛性（省略時はアプリ既定値 NEDO_CONTACT_STIFFNESS） */
  contactStiffness?: number;
  laneSpacing: number;
  startPaused: boolean;
  /** 体ごとの材質プリセット（MULTI の混合時のみ） */
  bodyMaterials?: MaterialPresetId[];
  createRuntime(lane: PhysicsLane): ExperimentRuntime;
}

/** 何もしないランタイム */
function staticRuntime(status: () => ExperimentStatus, onCommand?: (cmd: string) => void): ExperimentRuntime {
  return {
    kinematic: false,
    beforeStep() {},
    visuals: new THREE.Group(),
    updateVisuals() {},
    command(cmd) { onCommand?.(cmd); },
    status,
    reset() {},
    dispose() {},
  };
}

const plateMaterial = () => new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.35, transparent: true, opacity: 0.85 });
const clampMaterial = () => new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.5, roughness: 0.4, emissive: 0x3a2000 });

// ---------------- PRESS ----------------
function pressScene(shape: GeneratedShape, p: ExperimentParams): ExperimentScene {
  // プレートは厚め（半厚 4 cm）にする: 薄い箱だと強く押された頂点が厚みの半分を超えた時点で
  // 箱SDFの最近傍面が反対側に切り替わり、頂点が裏側へ抜けてしまうため。
  const plateHalf = 0.04;
  const bottomTop = 0.02; // 下部固定プレート上面（床から 2 cm）
  const H0 = shape.halfExtents[1] * 2;
  const bodyCenterY = bottomTop + shape.halfExtents[1] + GAP;
  const topStart = bottomTop + H0 + GAP + 0.03; // 上部プレート下面の初期位置
  const bottomPlate: ColliderSpec = { type: 'box', center: [0, bottomTop - plateHalf, 0], halfExtents: [0.26, plateHalf, 0.26], label: 'bottom-plate' };
  return {
    bodies: [{ shape, position: [0, bodyCenterY, 0] }],
    colliders: [FLOOR, bottomPlate],
    analyticSurfaceContact: false,
    laneSpacing: 0.62,
    startPaused: false,
    createRuntime(lane) {
      const dt = lane.fixedDt;
      const spec: ColliderSpec = { type: 'box', center: [0, topStart + plateHalf, 0], halfExtents: [0.26, plateHalf, 0.26], kinematic: true, label: 'top-plate' };
      const handle = lane.addKinematicCollider(spec);
      const vis = new THREE.Group();
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.52, 2 * plateHalf, 0.52), plateMaterial());
      plate.castShadow = true;
      vis.add(plate);
      let phase: 'open' | 'pressing' | 'holding' | 'releasing' = 'open';
      let y = topStart; // 上部プレート下面
      const target = () => bottomTop + H0 * (1 - p.pressRatio);
      const apply = () => handle.setPosition([0, y + plateHalf, 0]);
      apply();
      return {
        kinematic: true,
        visuals: vis,
        beforeStep() {
          const v = Math.min(0.1, p.pressSpeed) * dt;
          if (phase === 'pressing') {
            y = Math.max(target(), y - v);
            if (y <= target() + 1e-9) phase = 'holding';
          } else if (phase === 'releasing') {
            y = Math.min(topStart, y + v);
            if (y >= topStart - 1e-9) phase = 'open';
          }
          apply();
        },
        updateVisuals() { plate.position.set(0, y + plateHalf, 0); },
        command(cmd) {
          if (cmd === 'press') phase = 'pressing';
          if (cmd === 'release') phase = 'releasing';
        },
        status() {
          const gap = y - bottomTop;
          const comp = Math.max(0, 1 - gap / H0);
          return {
            phase: { open: 'OPEN', pressing: 'PRESSING', holding: 'HOLDING', releasing: 'RELEASING' }[phase],
            readouts: [
              { label: 'Plate gap', value: `${(gap * 1000).toFixed(1)} mm` },
              { label: 'Compression (plate)', value: `${(comp * 100).toFixed(1)} %` },
              { label: 'Target', value: `${(p.pressRatio * 100).toFixed(0)} %` },
            ],
            actions: [
              { id: 'press', label: 'PRESS 圧縮', disabled: phase === 'pressing' || phase === 'holding' },
              { id: 'release', label: 'RELEASE 解放', disabled: phase === 'open' || phase === 'releasing' },
            ],
          };
        },
        reset() { phase = 'open'; y = topStart; apply(); },
        dispose() { plate.geometry.dispose(); (plate.material as THREE.Material).dispose(); },
        kinematicSpecs: () => [{ ...spec, center: [0, y + plateHalf, 0] } as ColliderSpec],
      };
    },
  };
}

// ---------------- STRETCH / TWIST ----------------
function endGroups(shape: GeneratedShape, center: Vec3, frac = 0.12) {
  const r = shape.restPositions;
  const hx = shape.halfExtents[0];
  const left: number[] = [], right: number[] = [];
  for (let i = 0; i < shape.vertexCount; i++) {
    const x = r[i * 3]!;
    if (x <= -hx + 2 * hx * frac) left.push(i);
    else if (x >= hx - 2 * hx * frac) right.push(i);
  }
  const pos = (idx: number[]) => {
    const out = new Float32Array(idx.length * 3);
    idx.forEach((v, k) => { out[k * 3] = r[v * 3]! + center[0]; out[k * 3 + 1] = r[v * 3 + 1]! + center[1]; out[k * 3 + 2] = r[v * 3 + 2]! + center[2]; });
    return out;
  };
  return { left: new Uint32Array(left), right: new Uint32Array(right), leftPos: pos(left), rightPos: pos(right) };
}

function clampedScene(shape: GeneratedShape, p: ExperimentParams, mode: 'stretch' | 'twist'): ExperimentScene {
  const center: Vec3 = [0, Math.max(0.28, shape.halfExtents[1] + 0.16), 0];
  const hx = shape.halfExtents[0];
  const L = 2 * hx;
  return {
    bodies: [{ shape, position: center }],
    colliders: [FLOOR],
    analyticSurfaceContact: false,
    laneSpacing: Math.max(0.62, L * (mode === 'stretch' ? 2.2 : 1.5)),
    startPaused: false,
    createRuntime(lane) {
      const dt = lane.fixedDt;
      const g = endGroups(shape, center);
      const all = new Uint32Array([...g.left, ...g.right]);
      const targets = new Float32Array(all.length * 3);
      let phase: 'held' | 'active' | 'holding' | 'returning' | 'released' = 'held';
      let amount = 0; // stretch: 片側の移動量 (m) / twist: 角度 (rad)
      let dir = 1;
      const vis = new THREE.Group();
      const ch = Math.max(shape.halfExtents[1], shape.halfExtents[2]) * 2 + 0.03;
      const clampL = new THREE.Mesh(new THREE.BoxGeometry(0.03, ch, ch), clampMaterial());
      const clampR = new THREE.Mesh(new THREE.BoxGeometry(0.03, ch, ch), clampMaterial());
      vis.add(clampL, clampR);
      const maxAmount = () => (mode === 'stretch' ? (p.stretchRatio * L) / 2 : (p.twistAngleDeg * Math.PI) / 180);
      const rate = () => (mode === 'stretch' ? Math.min(0.15, p.stretchSpeed) : (p.twistSpeedDeg * Math.PI) / 180);
      const writeTargets = () => {
        const nl = g.left.length;
        for (let k = 0; k < nl; k++) {
          targets[k * 3] = g.leftPos[k * 3]! - (mode === 'stretch' ? amount : 0);
          targets[k * 3 + 1] = g.leftPos[k * 3 + 1]!;
          targets[k * 3 + 2] = g.leftPos[k * 3 + 2]!;
        }
        const th = mode === 'twist' ? amount * dir : 0;
        const c = Math.cos(th), s = Math.sin(th);
        for (let k = 0; k < g.right.length; k++) {
          const x = g.rightPos[k * 3]!, y = g.rightPos[k * 3 + 1]! - center[1], z = g.rightPos[k * 3 + 2]! - center[2];
          const o = (nl + k) * 3;
          targets[o] = x + (mode === 'stretch' ? amount : 0);
          targets[o + 1] = center[1] + c * y - s * z; // X軸回りの回転
          targets[o + 2] = center[2] + s * y + c * z;
        }
        lane.setPins(0, all, targets);
      };
      writeTargets();
      return {
        kinematic: true,
        visuals: vis,
        beforeStep() {
          if (phase === 'active') {
            amount = Math.min(maxAmount(), amount + rate() * dt);
            if (amount >= maxAmount() - 1e-9) phase = 'holding';
            writeTargets();
          } else if (phase === 'returning') {
            amount = Math.max(0, amount - rate() * dt);
            if (amount <= 1e-9) phase = 'held';
            writeTargets();
          }
        },
        updateVisuals() {
          const showClamps = phase !== 'released';
          clampL.visible = clampR.visible = showClamps;
          clampL.position.set(-hx - 0.015 - (mode === 'stretch' ? amount : 0), center[1], center[2]);
          clampR.position.set(hx + 0.015 + (mode === 'stretch' ? amount : 0), center[1], center[2]);
          clampR.rotation.x = mode === 'twist' ? amount * dir : 0;
        },
        command(cmd) {
          if (cmd === 'start' && phase !== 'released') phase = 'active';
          if (cmd === 'return' && phase !== 'released') phase = 'returning';
          if (cmd === 'reverse' && mode === 'twist' && phase !== 'released') { dir = -dir; writeTargets(); }
          if (cmd === 'release') { phase = 'released'; lane.clearPins(0); }
        },
        status() {
          const readouts = mode === 'stretch'
            ? [{ label: 'Clamp travel (each)', value: `${(amount * 1000).toFixed(1)} mm` }, { label: 'Nominal stretch', value: `${((2 * amount) / L * 100).toFixed(1)} %` }]
            : [{ label: 'Twist angle', value: `${((amount * dir * 180) / Math.PI).toFixed(1)}°` }, { label: 'Direction', value: dir > 0 ? '+X (CCW)' : '−X (CW)' }];
          readouts.push({ label: 'Pinned vertices', value: phase === 'released' ? '0' : String(all.length) });
          const actions = [
            { id: 'start', label: mode === 'stretch' ? 'STRETCH 引く' : 'TWIST ねじる', disabled: phase === 'released' || phase === 'active' },
            { id: 'return', label: 'RETURN 戻す', disabled: phase === 'released' || amount === 0 },
            { id: 'release', label: 'RELEASE 解放', disabled: phase === 'released' },
          ];
          if (mode === 'twist') actions.splice(1, 0, { id: 'reverse', label: 'REVERSE 逆回転', disabled: phase === 'released' });
          return { phase: phase.toUpperCase(), readouts, actions };
        },
        reset() { phase = 'held'; amount = 0; dir = 1; writeTargets(); },
        dispose() {
          for (const m of [clampL, clampR]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
        },
      };
    },
  };
}

// ---------------- OBSTACLE ----------------
function quatZ(angle: number): Quat { return [0, 0, Math.sin(angle / 2), Math.cos(angle / 2)]; }

function obstacleColliders(course: ObstacleCourse): ColliderSpec[] {
  if (course === 'stairs') {
    const steps: ColliderSpec[] = [];
    for (let k = 0; k < 4; k++) {
      const h = 0.36 - k * 0.09;
      steps.push({ type: 'box', center: [-0.3 + k * 0.2, h / 2, 0], halfExtents: [0.1, h / 2, 0.22] });
    }
    return [FLOOR, ...steps];
  }
  if (course === 'pegs') {
    const pegs: ColliderSpec[] = [];
    const rows = [[0.42, [-0.1, 0.1]], [0.27, [-0.2, 0, 0.2]], [0.12, [-0.1, 0.1]]] as const;
    for (const [y, xs] of rows) for (const x of xs) pegs.push({ type: 'capsule', a: [x, y, -0.2], b: [x, y, 0.2], radius: 0.02 });
    return [FLOOR, ...pegs];
  }
  // ramp: 斜面（Z軸回りに傾けた箱）
  return [FLOOR, { type: 'box', center: [0, 0.18, 0], halfExtents: [0.38, 0.015, 0.22], rotation: quatZ(-0.42) }];
}

function obstacleScene(shape: GeneratedShape, p: ExperimentParams): ExperimentScene {
  const start: Record<ObstacleCourse, Vec3> = { stairs: [-0.3, 0.36 + shape.halfExtents[1] + 0.12, 0], pegs: [-0.03, 0.75, 0.02], ramp: [-0.2, 0.55, 0] };
  return {
    bodies: [{ shape, position: start[p.obstacleCourse] }],
    colliders: obstacleColliders(p.obstacleCourse),
    analyticSurfaceContact: p.obstacleCourse === 'pegs',
    laneSpacing: 1.15,
    startPaused: false,
    createRuntime: () => staticRuntime(() => ({ phase: 'COURSE ' + p.obstacleCourse.toUpperCase(), readouts: [], actions: [{ id: 'drop', label: 'DROP 再落下' }] })),
  };
}

// ---------------- RECOVERY ----------------
/** 体積をほぼ保つ一様な潰し変形（アフィン写像、det>0 なので反転しない） */
export function squashedPositions(shape: GeneratedShape, squash: number, center: Vec3): Float32Array {
  const s = Math.min(0.45, Math.max(0, squash));
  const sy = 1 - s, sxz = 1 / Math.sqrt(sy);
  const r = shape.restPositions;
  const out = new Float32Array(r.length);
  for (let i = 0; i < r.length; i += 3) {
    out[i] = r[i]! * sxz + center[0];
    out[i + 1] = r[i + 1]! * sy + center[1];
    out[i + 2] = r[i + 2]! * sxz + center[2];
  }
  return out;
}

function recoveryScene(shape: GeneratedShape, p: ExperimentParams): ExperimentScene {
  const s = Math.min(0.45, Math.max(0, p.recoverySquash));
  const center: Vec3 = [0, shape.halfExtents[1] * (1 - s) + GAP, 0];
  return {
    bodies: [{ shape, position: center, initialPositions: squashedPositions(shape, s, center) }],
    colliders: [FLOOR],
    analyticSurfaceContact: false,
    laneSpacing: 0.66,
    startPaused: true,
    createRuntime: () => staticRuntime(() => ({
      phase: 'SQUASHED ' + (s * 100).toFixed(0) + '%',
      readouts: [{ label: 'Initial squash (Y)', value: `${(s * 100).toFixed(0)} %` }],
      actions: [{ id: 'start', label: 'START 復元開始' }],
    })),
  };
}

// ---------------- 組み立て ----------------
export function buildExperimentScene(id: ExperimentId, shape: GeneratedShape, p: ExperimentParams): ExperimentScene {
  switch (id) {
    case 'drop': {
      const h = Math.max(shape.halfExtents[1] + 0.01, Math.min(1.5, Math.max(0.3, p.dropHeight)));
      return {
        bodies: [{ shape, position: [0, h, 0] }],
        colliders: [FLOOR],
        analyticSurfaceContact: false,
        laneSpacing: 0.62,
        startPaused: false,
        createRuntime: () => staticRuntime(() => ({ phase: 'DROP h=' + h.toFixed(2) + ' m', readouts: [{ label: 'Drop height (center)', value: `${h.toFixed(2)} m` }], actions: [{ id: 'drop', label: 'DROP 再落下' }] })),
      };
    }
    case 'grab':
      return {
        bodies: [{ shape, position: [0, shape.halfExtents[1] + GAP, 0] }],
        colliders: [FLOOR],
        analyticSurfaceContact: false,
        laneSpacing: 0.62,
        startPaused: false,
        createRuntime: () => staticRuntime(() => ({ phase: 'READY', readouts: [], actions: [] })),
      };
    case 'press': return pressScene(shape, p);
    case 'stretch': return clampedScene(shape, p, 'stretch');
    case 'twist': return clampedScene(shape, p, 'twist');
    case 'obstacle': return obstacleScene(shape, p);
    case 'recovery': return recoveryScene(shape, p);
    case 'multi': {
      const n = Math.max(2, Math.min(6, Math.round(p.multiCount)));
      const bodies: BodyInit[] = [];
      const mats: MaterialPresetId[] = [];
      const ids = Object.keys(MATERIAL_PRESETS) as MaterialPresetId[];
      const spacingY = shape.halfExtents[1] * 2 + 0.06;
      for (let k = 0; k < n; k++) {
        // 真上に積むと対称で滑り落ちにくいので、わずかに交互にずらして物体同士を衝突させる
        const ox = (k % 2 === 0 ? -1 : 1) * 0.025 * Math.min(1, k);
        const oz = ((k % 3) - 1) * 0.02;
        const mat = ids[k % ids.length]!;
        mats.push(mat);
        bodies.push({
          shape,
          position: [ox, shape.halfExtents[1] + 0.03 + k * spacingY, oz],
          material: p.multiMixed ? MATERIAL_PRESETS[mat].params : undefined,
        });
      }
      return {
        bodies,
        colliders: [FLOOR],
        analyticSurfaceContact: false,
        laneSpacing: 0.9,
        startPaused: false,
        bodyMaterials: p.multiMixed ? mats : undefined,
        createRuntime: () => staticRuntime(() => ({ phase: `${n} BODIES`, readouts: [{ label: 'Bodies', value: String(n) }, { label: 'Materials', value: p.multiMixed ? 'mixed presets' : 'shared' }], actions: [{ id: 'drop', label: 'DROP 再落下' }] })),
      };
    }
  }
}

export function materialForBody(scene: ExperimentScene, index: number, fallback: MaterialParams): MaterialParams {
  const id = scene.bodyMaterials?.[index];
  return id ? MATERIAL_PRESETS[id].params : fallback;
}
