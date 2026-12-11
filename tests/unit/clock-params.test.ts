import { describe, expect, it } from 'vitest';
import { FixedStepClock } from '../../src/physics/core/clock.ts';
import { clamp, logSliderToValue, MATERIAL_PRESETS, PARAM_RANGES, sanitizeMaterial, valueToLogSlider } from '../../src/physics/core/params.ts';
import { RingBuffer } from '../../src/telemetry/RingBuffer.ts';

describe('固定時間刻みクロック', () => {
  it('固定dtの整数倍だけステップし、端数を蓄積する', () => {
    const c = new FixedStepClock({ fixedDt: 1 / 300 });
    expect(c.tick(1 / 60).steps).toBe(5);
    let total = 0;
    for (let i = 0; i < 100; i++) total += c.tick(1 / 144).steps;
    expect(total).toBe(Math.floor((100 / 144) * 300 + 1e-6));
  });
  it('停止中は時間を進めない', () => {
    const c = new FixedStepClock({ fixedDt: 1 / 300 });
    c.paused = true;
    expect(c.tick(0.5).steps).toBe(0);
    c.paused = false;
    expect(c.tick(1 / 60).steps).toBe(5); // 停止中の時間は蓄積されない
  });
  it('巨大なdelta（タブ復帰）は 0.05 s にクランプし、最大ステップ超過分は破棄時間として記録', () => {
    const c = new FixedStepClock({ fixedDt: 1 / 300, maxStepsPerFrame: 10 });
    const r = c.tick(10);
    expect(r.steps).toBe(10);
    expect(r.droppedTime).toBeCloseTo(5 / 300, 9); // 0.05 s = 15 steps → 5 steps 破棄
    expect(c.lastOverloaded).toBe(true);
    expect(c.totalDropped).toBeCloseTo(5 / 300, 9);
  });
  it('再生速度 0.25× でステップ数が1/4', () => {
    const c = new FixedStepClock({ fixedDt: 1 / 240 });
    c.speed = 0.25;
    let s = 0;
    for (let i = 0; i < 60; i++) s += c.tick(1 / 60).steps;
    expect(s).toBe(60);
  });
  it('reset で蓄積と破棄時間を消去', () => {
    const c = new FixedStepClock({ fixedDt: 1 / 300, maxStepsPerFrame: 2 });
    c.tick(0.05);
    c.reset();
    expect(c.totalDropped).toBe(0);
    expect(c.tick(1 / 300).steps).toBe(1);
  });
  it('NaN・負のdeltaは無視', () => {
    const c = new FixedStepClock({ fixedDt: 1 / 300 });
    expect(c.tick(NaN).steps).toBe(0);
    expect(c.tick(-1).steps).toBe(0);
  });
});

describe('パラメーター範囲', () => {
  it('材質の範囲制限（Poisson比は0.5未満）', () => {
    const m = sanitizeMaterial({ youngModulusPa: 1e9, poissonRatio: 0.6, density: -5, dampingRate: NaN, friction: 3 });
    expect(m.youngModulusPa).toBe(PARAM_RANGES.youngModulusPa.max);
    expect(m.poissonRatio).toBeLessThan(0.5);
    expect(m.density).toBe(PARAM_RANGES.density.min);
    expect(m.dampingRate).toBe(PARAM_RANGES.dampingRate.min);
    expect(m.friction).toBe(1);
  });
  it('全プリセットが範囲内で Poisson比 < 0.5', () => {
    for (const p of Object.values(MATERIAL_PRESETS)) {
      expect(sanitizeMaterial(p.params)).toEqual(p.params);
      expect(p.params.poissonRatio).toBeLessThan(0.5);
    }
  });
  it('対数スライダーの往復変換', () => {
    for (const v of [10_000, 30_000, 100_000, 300_000]) expect(logSliderToValue(valueToLogSlider(v, PARAM_RANGES.youngModulusPa), PARAM_RANGES.youngModulusPa)).toBeCloseTo(v, 3);
  });
  it('clamp は非有限値を最小値にする', () => {
    expect(clamp(Infinity, { min: 1, max: 2 })).toBe(1);
  });
});

describe('リングバッファ', () => {
  it('容量を超えると古い値から捨てる', () => {
    const r = new RingBuffer(3);
    for (let i = 0; i < 5; i++) r.push(i, i * 10);
    expect(r.toArray()).toEqual([[2, 20], [3, 30], [4, 40]]);
    expect(r.last()).toBe(40);
    r.clear();
    expect(r.length).toBe(0);
  });
});
