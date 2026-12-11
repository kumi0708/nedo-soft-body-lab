// アプリ内部のソルバー抽象化用の型定義（外部ライブラリのAPIではない）。
// 仕様書 9.3 のインターフェース案をベースに、実際の採用ライブラリに合わせて拡張している。

export type SolverKind = 'nedo' | 'xpbd';
export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];

/** 四面体メッシュ（休止形状）。 */
export interface TetMeshData {
  restPositions: Float32Array;
  tetrahedra: Uint32Array;
  surfaceTriangles: Uint32Array;
}

/** UI上の材質パラメーター（内部単位はSI）。 */
export interface MaterialParams {
  youngModulusPa: number;
  poissonRatio: number;
  density: number;
  dampingRate: number;
  friction: number;
}

export interface SimulationConfig {
  fixedDt: number;
  iterations: number;
  gravity: Vec3;
  material: MaterialParams;
}

/** ソルバーごとの対応機能。UI側はこれを見て未対応機能を無効化する。 */
export interface SolverCapabilities {
  grab: boolean;
  kinematicColliders: boolean;
  pins: boolean;
  /** GPU側で集計された接触荷重（N）が取得できるか */
  contactLoad: boolean;
  /** 学習済みGNNの勾配RMSが取得できるか */
  gradientRms: boolean;
  /** 複数物体間の衝突 */
  interBodyContact: boolean;
  /** GPU上で描画バッファへ直接転送できるか */
  gpuDirectRender: boolean;
}

/** 物理コライダーの記述（レーンローカル座標）。 */
export type ColliderSpec =
  | { type: 'plane'; normal: Vec3; offset: number; friction?: number }
  | { type: 'box'; center: Vec3; halfExtents: Vec3; rotation?: Quat; friction?: number; kinematic?: boolean; label?: string }
  | { type: 'sphere'; center: Vec3; radius: number; friction?: number }
  | { type: 'capsule'; a: Vec3; b: Vec3; radius: number; friction?: number };

export interface KinematicColliderHandle {
  setPosition(center: Vec3, rotation?: Quat): void;
  readonly spec: ColliderSpec;
}

/** 1物体分のメトリクス（休止形状との比較から計算、CPU側） */
export interface BodyShapeMetrics {
  volumeRatio: number; // 絶対体積合計 / 初期体積
  signedVolumeRatio: number;
  invertedTets: number;
  minDetF: number;
  maxStrain: number;
  meanStrain: number;
  maxShapeDisplacement: number; // m（並進・回転除去）
  heightRatio: number; // 現在のY方向の高さ / 休止形状の高さ
}

export interface LaneMetrics {
  solver: SolverKind;
  simTime: number;
  stepCount: number;
  vertices: number;
  tets: number;
  surfaceTriangles: number;
  iterations: number;
  shape: BodyShapeMetrics | null;
  maxSpeed: number | null;
  contactVertexCount: number | null;
  contactLoadN: number | null;
  gradRms: number | null;
  inverted: number | null; // ソルバー報告値（NeDOはGPU診断）
  nanDetected: boolean;
  /** 1ステップあたりのCPUエンコード/計算時間（ms）。CPU計測であることに注意 */
  cpuStepMs: number | null;
}
