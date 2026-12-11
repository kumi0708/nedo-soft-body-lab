import { describe, expect, it } from 'vitest';
import { createTetBox } from 'nedo-web-sim';
import {
  classifyTet, extractSurfaceTriangles, extractUniqueTetEdges, extractUniqueTriangleEdges, tetSignedVolume, validateTetMeshData,
} from '../../src/physics/mesh/topology.ts';

const unitTet = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]);

describe('四面体の符号付き体積', () => {
  it('正の向きは正の体積 1/6', () => {
    expect(tetSignedVolume(unitTet, 0, 1, 2, 3)).toBeCloseTo(1 / 6, 10);
    expect(classifyTet(tetSignedVolume(unitTet, 0, 1, 2, 3))).toBe('positive');
  });
  it('頂点を入れ替えると負（反転）', () => {
    expect(tetSignedVolume(unitTet, 0, 2, 1, 3)).toBeCloseTo(-1 / 6, 10);
    expect(classifyTet(tetSignedVolume(unitTet, 0, 2, 1, 3))).toBe('negative');
  });
  it('同一平面上の4点はゼロ体積', () => {
    const flat = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]);
    expect(classifyTet(tetSignedVolume(flat, 0, 1, 2, 3))).toBe('zero');
  });
});

describe('境界面抽出', () => {
  it('単一四面体は4面で、すべて外向き法線', () => {
    const tris = extractSurfaceTriangles(new Uint32Array([0, 1, 2, 3]));
    expect(tris.length / 3).toBe(4);
    const c = [0.25, 0.25, 0.25];
    for (let t = 0; t < 4; t++) {
      const [a, b, d] = [tris[t * 3]!, tris[t * 3 + 1]!, tris[t * 3 + 2]!];
      const p = (i: number) => [unitTet[i * 3]!, unitTet[i * 3 + 1]!, unitTet[i * 3 + 2]!];
      const A = p(a), B = p(b), D = p(d);
      const u = [B[0]! - A[0]!, B[1]! - A[1]!, B[2]! - A[2]!], v = [D[0]! - A[0]!, D[1]! - A[1]!, D[2]! - A[2]!];
      const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
      const fc = [(A[0]! + B[0]! + D[0]!) / 3 - c[0]!, (A[1]! + B[1]! + D[1]!) / 3 - c[1]!, (A[2]! + B[2]! + D[2]!) / 3 - c[2]!];
      expect(n[0]! * fc[0]! + n[1]! * fc[1]! + n[2]! * fc[2]!).toBeGreaterThan(0);
    }
  });
  it('n^3 セルの箱は 12n^2 個の境界三角形を持ち、発散定理で体積が一致する', () => {
    for (const n of [2, 3, 5]) {
      const box = createTetBox({ size: [1, 1, 1], cells: [n, n, n] });
      const tris = extractSurfaceTriangles(box.tetrahedra);
      expect(tris.length / 3).toBe(12 * n * n);
      // 符号付き体積 = Σ dot(a, cross(b, c)) / 6（外向き巻き順なら正で1.0）
      let vol = 0;
      const P = box.positions;
      for (let t = 0; t < tris.length; t += 3) vol += tetSignedVolume(new Float32Array([0, 0, 0, ...[tris[t]!, tris[t + 1]!, tris[t + 2]!].flatMap((i) => [P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!])]), 0, 1, 2, 3);
      expect(vol).toBeCloseTo(1, 4);
    }
  });
});

describe('辺の重複排除', () => {
  it('単一四面体は6辺', () => {
    expect(extractUniqueTetEdges(new Uint32Array([0, 1, 2, 3])).length / 2).toBe(6);
  });
  it('面を共有する2つの四面体は9辺', () => {
    expect(extractUniqueTetEdges(new Uint32Array([0, 1, 2, 3, 1, 2, 3, 4])).length / 2).toBe(9);
  });
  it('三角形メッシュの辺（2三角形で5辺）', () => {
    expect(extractUniqueTriangleEdges(new Uint32Array([0, 1, 2, 2, 1, 3])).length / 2).toBe(5);
  });
});

describe('メッシュ検証', () => {
  it('正常な箱メッシュは有効', () => {
    const box = createTetBox({ size: [0.2, 0.2, 0.2], cells: [3, 3, 3] });
    const r = validateTetMeshData(box.positions, box.tetrahedra);
    expect(r.valid).toBe(true);
    expect(r.positive).toBe(box.tetCount);
  });
  it('反転・ゼロ体積・範囲外・NaN・未接続頂点を検出', () => {
    const pos = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 1, 0, 9, 9, 9]);
    const r = validateTetMeshData(pos, new Uint32Array([0, 2, 1, 3, 0, 1, 2, 4, 0, 1, 2, 99]));
    const kinds = r.issues.map((i) => i.kind);
    expect(kinds).toContain('inverted');
    expect(kinds).toContain('zero_volume');
    expect(kinds).toContain('index_out_of_bounds');
    expect(kinds).toContain('unreferenced_vertex');
    const nan = new Float32Array(unitTet); nan[4] = NaN;
    expect(validateTetMeshData(nan, new Uint32Array([0, 1, 2, 3])).issues.map((i) => i.kind)).toContain('non_finite');
  });
});
