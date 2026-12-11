import { describe, expect, it } from 'vitest';
import { generateShape, type Resolution, type ShapeKind } from '../../src/physics/mesh/shapes.ts';

const RANGES: Record<Resolution, [number, number]> = { low: [100, 300], medium: [300, 1000], high: [1000, 2500] };

describe('形状生成', () => {
  for (const kind of ['sphere', 'cube', 'capsule', 'beam', 'roundedCube'] as ShapeKind[]) {
    for (const res of ['low', 'medium', 'high'] as Resolution[]) {
      it(`${kind}/${res}: 全四面体が正の体積で、境界面が閉じている`, () => {
        const s = generateShape(kind, res);
        expect(s.validation.valid).toBe(true);
        expect(s.validation.negative).toBe(0);
        expect(s.validation.zero).toBe(0);
        // 閉じた多様体: 境界三角形の各辺はちょうど2回使われる
        const count = new Map<string, number>();
        const t = s.surfaceTriangles;
        for (let i = 0; i < t.length; i += 3) for (let e = 0; e < 3; e++) {
          const a = t[i + e]!, b = t[i + ((e + 1) % 3)]!;
          const k = a < b ? `${a},${b}` : `${b},${a}`;
          count.set(k, (count.get(k) ?? 0) + 1);
        }
        for (const c of count.values()) expect(c).toBe(2);
        if (kind === 'sphere' || kind === 'cube') {
          const [lo, hi] = RANGES[res];
          expect(s.vertexCount).toBeGreaterThanOrEqual(lo);
          expect(s.vertexCount).toBeLessThanOrEqual(hi);
        }
        // 原点中心
        expect(Math.abs(s.halfExtents[1])).toBeGreaterThan(0.04);
      });
    }
  }
  it('Sphere/Cube の基本寸法は約0.24 m', () => {
    expect(generateShape('sphere', 'low').halfExtents[1] * 2).toBeCloseTo(0.24, 2);
    expect(generateShape('cube', 'low').halfExtents[1] * 2).toBeCloseTo(0.24, 3);
  });
});
