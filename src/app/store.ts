// UI状態（zustand）。Lab（物理・描画オーケストレーター）はこのストアを購読して設定を反映し、
// 計測値・状態をストアへ書き戻す。
import { create } from 'zustand';
import { DEFAULT_EXPERIMENT_PARAMS, type ExperimentId, type ExperimentParams, type ExperimentStatus } from '../experiments/experiments.ts';
import { MATERIAL_PRESETS, type MaterialPresetId } from '../physics/core/params.ts';
import type { LaneMetrics, MaterialParams, SolverKind } from '../physics/core/types.ts';
import type { Resolution, ShapeKind } from '../physics/mesh/shapes.ts';

export type VisMode = 'surface' | 'wireframe' | 'tet' | 'displacement' | 'strain' | 'contact';
export type InteractionMode = 'orbit' | 'pull';
export type Precision = 'fp32' | 'f16';

export interface LabConfig {
  experiment: ExperimentId;
  shape: ShapeKind;
  resolution: Resolution;
  presetId: MaterialPresetId | 'custom';
  material: MaterialParams;
  solver: SolverKind;
  compare: boolean;
  iterations: number;
  fixedDt: number;
  speed: number;
  gravity: number;
  precision: Precision;
  visMode: VisMode;
  xray: boolean;
  section: boolean;
  sectionCut: number; // -1..1（物体の半径に対する割合）
  interaction: InteractionMode;
  expParams: ExperimentParams;
  shadows: boolean;
  translucent: boolean;
}

export type LoadStepState = 'pending' | 'running' | 'done' | 'error' | 'skipped';
export interface LoadStep { id: string; label: string; state: LoadStepState; detail?: string }

export interface WeightsInfo {
  fileName: string;
  sha256: string;
  verified: boolean;
  paramCount: number;
  precision: string;
  checkpoint: string;
  upstreamCommit: string;
  byteLength: number;
}

export interface GpuInfo {
  webgpu: boolean;
  shaderF16: boolean;
  vendor: string;
  architecture: string;
  rendererBackend: string;
  reason?: string;
}

export interface TelemetrySnapshot {
  fps: number;
  frameMs: number;
  lanes: LaneMetrics[];
  droppedTime: number;
  overloaded: boolean;
}

export interface GraphSeries { key: string; label: string; unit: string; points: Array<[number, number]>; color: string }

export interface LabStatus {
  phase: 'loading' | 'ready' | 'error' | 'nogpu';
  error: string | null;
  steps: LoadStep[];
  playing: boolean;
  rebuilding: boolean;
  activeSolvers: SolverKind[];
  bindingMode: string;
  halted: string | null; // NaN・反転などで停止した理由
  warning: string | null;
}

export interface BenchmarkResult {
  solver: SolverKind;
  substeps: number;
  wallMs: number;
  msPerSubstep: number;
  vertices: number;
  tets: number;
  iterations: number;
  precision: string;
  note: string;
}

interface StoreState {
  config: LabConfig;
  status: LabStatus;
  weights: WeightsInfo | null;
  gpu: GpuInfo | null;
  telemetry: TelemetrySnapshot | null;
  graphs: GraphSeries[];
  expStatus: ExperimentStatus[];
  meshInfo: { vertices: number; tets: number; surfaceTris: number; edges: number } | null;
  bench: BenchmarkResult[] | null;
  benchRunning: boolean;
  helpOpen: boolean;
  setConfig: (patch: Partial<LabConfig>) => void;
  setExpParams: (patch: Partial<ExperimentParams>) => void;
  setStatus: (patch: Partial<LabStatus>) => void;
  setStep: (id: string, state: LoadStepState, detail?: string) => void;
}

const isTouch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;

export const initialConfig: LabConfig = {
  experiment: 'drop',
  shape: 'sphere',
  resolution: 'low',
  presetId: 'jelly',
  material: { ...MATERIAL_PRESETS.jelly.params },
  solver: 'nedo',
  compare: false,
  iterations: 5,
  fixedDt: 1 / 300,
  speed: 1,
  gravity: 9.81,
  precision: 'fp32',
  visMode: 'surface',
  xray: true,
  section: false,
  sectionCut: 0,
  interaction: isTouch ? 'orbit' : 'pull',
  expParams: { ...DEFAULT_EXPERIMENT_PARAMS },
  shadows: true,
  translucent: true,
};

export const useLab = create<StoreState>((set) => ({
  config: initialConfig,
  status: {
    phase: 'loading',
    error: null,
    steps: [
      { id: 'webgpu', label: 'WebGPU adapter / device', state: 'pending' },
      { id: 'renderer', label: 'Three.js WebGPURenderer', state: 'pending' },
      { id: 'weights', label: 'NeDO weights (.nedw, SHA-256)', state: 'pending' },
      { id: 'world', label: 'NeDO World + WGSL pipelines', state: 'pending' },
      { id: 'scene', label: 'Tet mesh + scene', state: 'pending' },
    ],
    playing: true,
    rebuilding: false,
    activeSolvers: [],
    bindingMode: '—',
    halted: null,
    warning: null,
  },
  weights: null,
  gpu: null,
  telemetry: null,
  graphs: [],
  expStatus: [],
  meshInfo: null,
  bench: null,
  benchRunning: false,
  helpOpen: false,
  setConfig: (patch) => set((s) => ({ config: { ...s.config, ...patch } })),
  setExpParams: (patch) => set((s) => ({ config: { ...s.config, expParams: { ...s.config.expParams, ...patch } } })),
  setStatus: (patch) => set((s) => ({ status: { ...s.status, ...patch } })),
  setStep: (id, state, detail) => set((s) => ({ status: { ...s.status, steps: s.status.steps.map((st) => (st.id === id ? { ...st, state, detail } : st)) } })),
}));
