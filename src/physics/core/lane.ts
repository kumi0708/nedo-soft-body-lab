// 「レーン」= 1つのソルバーで動く物理シーン（物体群＋コライダー）。
// 比較モードでは NeDO レーンと XPBD レーンを左右に並べる。
// 物理座標はレーンローカル（各レーンの床は y=0）。描画側で offsetX を加える。
import type * as THREE from 'three';
import type { GeneratedShape } from '../mesh/shapes.ts';
import type { ColliderSpec, KinematicColliderHandle, MaterialParams, SolverCapabilities, SolverKind, Vec3 } from './types.ts';

export interface BodyInit {
  shape: GeneratedShape;
  /** 休止形状（原点中心）を平行移動した初期位置 */
  position: Vec3;
  /** 初期変形（RECOVERY用）。省略時は休止形状を平行移動したもの */
  initialPositions?: Float32Array;
  /** 物体固有の材質（MULTI の混合時）。省略時はレーン共通の材質 */
  material?: MaterialParams;
}

export interface LaneSetup {
  bodies: BodyInit[];
  colliders: ColliderSpec[];
  material: MaterialParams;
  gravity: Vec3;
  iterations: number;
  fixedDt: number;
}

export interface GrabOptionsLite {
  stiffness: number; // N/m
  maxForce: number; // N
  damping: number; // N·s/m
  radius: number; // m
}

export interface LaneBody {
  readonly index: number;
  readonly shape: GeneratedShape;
  readonly vertexCount: number;
  readonly tetCount: number;
  /** 描画用メッシュ（ソルバーが頂点を更新する） */
  readonly mesh: THREE.Mesh;
  /** 最新の読み戻し済み頂点位置（レーンローカル、非同期のため数フレーム遅れうる） */
  readonly latestPositions: Float32Array;
  /** 初期位置（リセット用） */
  readonly initialPositions: Float32Array;
  /** 読み戻しが更新されるたびに増える */
  readonly readbackSeq: number;
}

export interface SolverStepStats {
  /** 直近フレームでのCPU側エンコード/計算時間（ms） */
  cpuMs: number;
  steps: number;
}

export interface LaneSolverMetrics {
  maxSpeed: number | null;
  contactVertexCount: number | null;
  contactLoadN: number | null;
  gradRms: number | null;
  invertedReported: number | null;
  nanDetected: boolean;
}

export interface PhysicsLane {
  readonly kind: SolverKind;
  readonly capabilities: SolverCapabilities;
  readonly bodies: readonly LaneBody[];
  readonly simTime: number;
  readonly stepCount: number;
  readonly iterations: number;
  readonly fixedDt: number;
  readonly lastStats: SolverStepStats;
  addKinematicCollider(spec: ColliderSpec): KinematicColliderHandle;
  /** count 回の固定ステップを実行。beforeEach はキネマティック要素を各ステップ時刻へ更新するために使う。 */
  step(count: number, beforeEach?: (i: number) => void): void;
  /** 描画メッシュを現在の物理状態に同期（ステップなし、リセット後など） */
  syncRender(): void;
  /** 非同期読み戻しの結果を取り込む。更新があれば true */
  pollReadback(): boolean;
  reset(): void;
  resetBody(index: number, positions: Float32Array): void;
  setMaterial(m: MaterialParams): void;
  setGravity(g: Vec3): void;
  setIterations(n: number): void;
  beginGrab(bodyIndex: number, vertex: number, target: Vec3, opts: GrabOptionsLite): void;
  updateGrab(target: Vec3): void;
  endGrab(): void;
  setPins(bodyIndex: number, indices: Uint32Array, targets: Float32Array): void;
  clearPins(bodyIndex: number): void;
  readSolverMetrics(): Promise<LaneSolverMetrics>;
  dispose(): void;
}
