import { describe, expect, it } from 'vitest';
import { computeShapeMetrics, createTetDiagnostics, allocPerVertexFields, greenStrainNorm } from '../../src/physics/diagnostics/tetMetrics.ts';
import { generateShape } from '../../src/physics/mesh/shapes.ts';

function transform(pos: Float32Array, f: (x: number, y: number, z: number) => [number, number, number]): Float32Array {
  const out = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) { const r = f(pos[i]!, pos[i + 1]!, pos[i + 2]!); out[i] = r[0]; out[i + 1] = r[1]; out[i + 2] = r[2]; }
  return out;
}

describe('ひずみ・体積診断', () => {
  const shape = generateShape('cube', 'low');
  const ctx = createTetDiagnostics(shape.restPositions, shape.tetrahedra);

  it('休止形状: 体積比100%、ひずみ≈0、反転0', () => {
    const m = computeShapeMetrics(ctx, shape.restPositions);
    expect(m.volumeRatio).toBeCloseTo(1, 6);
    expect(m.maxStrain).toBeLessThan(1e-5);
    expect(m.invertedTets).toBe(0);
    expect(m.minDetF).toBeCloseTo(1, 5);
    expect(m.maxShapeDisplacement).toBeLessThan(1e-6);
  });

  it('平行移動・剛体回転: ひずみ≈0、剛体除去変位≈0', () => {
    const a = 0.7, c = Math.cos(a), s = Math.sin(a);
    const moved = transform(shape.restPositions, (x, y, z) => [c * x + s * z + 0.3, y + 0.8, -s * x + c * z - 0.1]);
    const fields = allocPerVertexFields(shape.vertexCount);
    const m = computeShapeMetrics(ctx, moved, fields);
    expect(m.maxStrain).toBeLessThan(1e-4);
    expect(m.volumeRatio).toBeCloseTo(1, 5);
    expect(m.maxShapeDisplacement).toBeLessThan(1e-5);
    expect(Math.max(...fields.strain)).toBeLessThan(1e-4);
  });

  it('一様スケール s: 体積比 s^3、ひずみ = |(s^2-1)/2|·√3', () => {
    const sc = 1.1;
    const m = computeShapeMetrics(ctx, transform(shape.restPositions, (x, y, z) => [x * sc, y * sc, z * sc]));
    expect(m.volumeRatio).toBeCloseTo(sc ** 3, 4);
    expect(m.maxStrain).toBeCloseTo(Math.abs((sc * sc - 1) / 2) * Math.sqrt(3), 4);
    expect(m.minDetF).toBeCloseTo(sc ** 3, 4);
  });

  it('鏡映（反転）: 全四面体が反転と判定され、絶対体積比は100%のまま', () => {
    const m = computeShapeMetrics(ctx, transform(shape.restPositions, (x, y, z) => [-x, y, z]));
    expect(m.invertedTets).toBe(shape.tetCount);
    expect(m.volumeRatio).toBeCloseTo(1, 5); // 絶対体積は反転を隠す → 反転数を別表示する理由
    expect(m.signedVolumeRatio).toBeCloseTo(-1, 5);
    expect(m.minDetF).toBeLessThan(0);
  });

  it('greenStrainNorm(I) = 0', () => {
    expect(greenStrainNorm([1, 0, 0, 0, 1, 0, 0, 0, 1])).toBe(0);
  });
});
