// 材質プリセットとパラメーター範囲（仕様書 8章）。
// これらはデモ用の初期値であり、実在材料の実測物性値ではない。
import type { MaterialParams } from './types.ts';

export type MaterialPresetId = 'jelly' | 'rubber' | 'foam' | 'firmGel' | 'silicone';

export interface MaterialPreset {
  id: MaterialPresetId;
  label: string;
  labelJa: string;
  color: number;
  params: MaterialParams;
}

export const MATERIAL_PRESETS: Record<MaterialPresetId, MaterialPreset> = {
  jelly: { id: 'jelly', label: 'JELLY', labelJa: 'ゼリー', color: 0x5eead4, params: { youngModulusPa: 30_000, poissonRatio: 0.44, density: 1000, dampingRate: 0.5, friction: 0.5 } },
  rubber: { id: 'rubber', label: 'RUBBER', labelJa: 'ゴム', color: 0xfb923c, params: { youngModulusPa: 100_000, poissonRatio: 0.4, density: 1100, dampingRate: 0.3, friction: 0.6 } },
  foam: { id: 'foam', label: 'FOAM', labelJa: 'フォーム', color: 0xfde047, params: { youngModulusPa: 15_000, poissonRatio: 0.25, density: 250, dampingRate: 1.5, friction: 0.8 } },
  firmGel: { id: 'firmGel', label: 'FIRM GEL', labelJa: '硬めのゲル', color: 0x60a5fa, params: { youngModulusPa: 300_000, poissonRatio: 0.42, density: 1050, dampingRate: 0.4, friction: 0.6 } },
  silicone: { id: 'silicone', label: 'SILICONE-LIKE', labelJa: 'シリコーン風', color: 0xc084fc, params: { youngModulusPa: 60_000, poissonRatio: 0.47, density: 1050, dampingRate: 2.0, friction: 0.65 } },
};

export interface ParamRange { min: number; max: number }

export const PARAM_RANGES = {
  youngModulusPa: { min: 10_000, max: 300_000 },
  poissonRatio: { min: 0.1, max: 0.48 },
  density: { min: 200, max: 1500 },
  dampingRate: { min: 0, max: 5 },
  friction: { min: 0, max: 1 },
  gravity: { min: 0, max: 20 },
  dropHeight: { min: 0.3, max: 1.5 },
} as const satisfies Record<string, ParamRange>;

export const ITERATION_OPTIONS = [5, 10, 20, 30] as const;
export const DT_OPTIONS = [
  { label: '1/120 s', value: 1 / 120 },
  { label: '1/240 s', value: 1 / 240 },
  { label: '1/300 s', value: 1 / 300 },
] as const;
export const SPEED_OPTIONS = [0.25, 0.5, 1] as const;

export function clamp(v: number, r: ParamRange): number {
  if (!Number.isFinite(v)) return r.min;
  return Math.min(r.max, Math.max(r.min, v));
}

/** 材質パラメーターを範囲内に収める（Poisson比は0.5未満を厳守）。 */
export function sanitizeMaterial(m: MaterialParams): MaterialParams {
  return {
    youngModulusPa: clamp(m.youngModulusPa, PARAM_RANGES.youngModulusPa),
    poissonRatio: Math.min(0.49, clamp(m.poissonRatio, PARAM_RANGES.poissonRatio)),
    density: clamp(m.density, PARAM_RANGES.density),
    dampingRate: clamp(m.dampingRate, PARAM_RANGES.dampingRate),
    friction: clamp(m.friction, PARAM_RANGES.friction),
  };
}

/** 対数スライダー（0..1）⇔ 値 */
export function logSliderToValue(t: number, r: ParamRange): number {
  const lo = Math.log(r.min), hi = Math.log(r.max);
  return Math.exp(lo + (hi - lo) * Math.min(1, Math.max(0, t)));
}
export function valueToLogSlider(v: number, r: ParamRange): number {
  const lo = Math.log(r.min), hi = Math.log(r.max);
  return (Math.log(Math.min(r.max, Math.max(r.min, v))) - lo) / (hi - lo);
}
