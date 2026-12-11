// 実際の NeDO 学習済み重みを、ライブラリの cpu-ref バックエンド（Node 上で動く参照実装）で実行する統合テスト。
// WebGPU を必要としないため CI でも実行できる。ブラウザ版は WebGPU バックエンドを使う（e2e テストで検証）。
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createWorld } from 'nedo-web-sim';
import { generateShape, translated } from '../../src/physics/mesh/shapes.ts';
import { computeShapeMetrics, createTetDiagnostics, allFinite } from '../../src/physics/diagnostics/tetMetrics.ts';

const dir = new URL('../../public/assets/weights/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('nedo-2026-12-05.manifest.json', dir), 'utf8')) as { artifacts: Record<string, { file: string; sha256: string; byteLength: number }> };

describe('NeDO cpu-ref 統合（実重み）', () => {
  it('同梱重みのSHA-256がマニフェストと一致', () => {
    for (const f of Object.values(manifest.artifacts)) {
      const buf = readFileSync(new URL(f.file, dir));
      expect(buf.byteLength).toBe(f.byteLength);
      expect(createHash('sha256').update(buf).digest('hex')).toBe(f.sha256);
    }
  });

  it('小さな立方体が床に落ち、NaN・反転なく着地する', async () => {
    const fp32 = manifest.artifacts.fp32!;
    const weights = new Uint8Array(readFileSync(new URL(fp32.file, dir)));
    const world = await createWorld({ backend: 'cpu-ref', weights, fixedDt: 1 / 300, solverIterations: 5, contact: { bodyContactStiffness: 20000 } });
    expect(world.backend).toBe('cpu-ref');
    world.addCollider({ type: 'plane', normal: [0, 1, 0], offset: 0, friction: 0.5 });
    const shape = generateShape('cube', 'low');
    const body = world.addSoftBody({
      positions: shape.restPositions,
      tetrahedra: shape.tetrahedra,
      initialPositions: translated(shape.restPositions, [0, 0.2, 0]),
      material: { youngModulus: 80_000, poissonRatio: 0.45, density: 1100 },
      selfContact: false,
    });
    for (let i = 0; i < 90; i++) world.step(1); // 0.3 s
    const p = await body.readPositions();
    expect(allFinite(p)).toBe(true);
    let minY = Infinity, maxY = -Infinity;
    for (let i = 1; i < p.length; i += 3) { minY = Math.min(minY, p[i]!); maxY = Math.max(maxY, p[i]!); }
    expect(minY).toBeLessThan(0.02); // 床まで落ちた
    expect(minY).toBeGreaterThan(-0.01); // 大きく貫通しない
    const m = computeShapeMetrics(createTetDiagnostics(shape.restPositions, shape.tetrahedra), p);
    expect(m.invertedTets).toBe(0);
    expect(m.volumeRatio).toBeGreaterThan(0.8);
    world.dispose();
  });
});
