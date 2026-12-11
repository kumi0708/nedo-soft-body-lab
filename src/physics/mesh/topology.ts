// 四面体メッシュのトポロジー処理: 符号付き体積、境界面抽出、辺の重複排除、検証。

/** 四面体の符号付き体積 V = dot(b-a, cross(c-a, d-a)) / 6 */
export function tetSignedVolume(p: ArrayLike<number>, a: number, b: number, c: number, d: number): number {
  const ax = p[a * 3]!, ay = p[a * 3 + 1]!, az = p[a * 3 + 2]!;
  const bx = p[b * 3]! - ax, by = p[b * 3 + 1]! - ay, bz = p[b * 3 + 2]! - az;
  const cx = p[c * 3]! - ax, cy = p[c * 3 + 1]! - ay, cz = p[c * 3 + 2]! - az;
  const dx = p[d * 3]! - ax, dy = p[d * 3 + 1]! - ay, dz = p[d * 3 + 2]! - az;
  return (bx * (cy * dz - cz * dy) + by * (cz * dx - cx * dz) + bz * (cx * dy - cy * dx)) / 6;
}

export type TetOrientation = 'positive' | 'negative' | 'zero';

export function classifyTet(volume: number, eps = 1e-12): TetOrientation {
  if (volume > eps) return 'positive';
  if (volume < -eps) return 'negative';
  return 'zero';
}

// 四面体 (a,b,c,d) が正の向きのとき、外向き法線になる面の頂点順
const TET_FACES: ReadonlyArray<readonly [number, number, number]> = [
  [0, 2, 1],
  [0, 1, 3],
  [0, 3, 2],
  [1, 2, 3],
];

function faceKey(a: number, b: number, c: number): string {
  // ソート済みの3頂点でキーを作る
  let x = a, y = b, z = c, t: number;
  if (x > y) { t = x; x = y; y = t; }
  if (y > z) { t = y; y = z; z = t; }
  if (x > y) { t = x; x = y; y = t; }
  return `${x},${y},${z}`;
}

/**
 * 境界面（1つの四面体にのみ属する面）を抽出する。
 * 正の向きの四面体を前提に、外向き法線となる巻き順で返す。
 */
export function extractSurfaceTriangles(tetrahedra: Uint32Array): Uint32Array {
  const counts = new Map<string, { n: number; tri: [number, number, number] }>();
  const tetCount = tetrahedra.length / 4;
  for (let t = 0; t < tetCount; t++) {
    const v = [tetrahedra[t * 4]!, tetrahedra[t * 4 + 1]!, tetrahedra[t * 4 + 2]!, tetrahedra[t * 4 + 3]!];
    for (const f of TET_FACES) {
      const a = v[f[0]]!, b = v[f[1]]!, c = v[f[2]]!;
      const k = faceKey(a, b, c);
      const e = counts.get(k);
      if (e) e.n++;
      else counts.set(k, { n: 1, tri: [a, b, c] });
    }
  }
  const out: number[] = [];
  for (const e of counts.values()) if (e.n === 1) out.push(e.tri[0], e.tri[1], e.tri[2]);
  return new Uint32Array(out);
}

/** 四面体の辺を重複排除して返す（[i0,j0,i1,j1,...]、i<j）。 */
export function extractUniqueTetEdges(tetrahedra: Uint32Array): Uint32Array {
  const seen = new Set<number>();
  const out: number[] = [];
  const pairs = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]] as const;
  const tetCount = tetrahedra.length / 4;
  let maxV = 0;
  for (let i = 0; i < tetrahedra.length; i++) maxV = Math.max(maxV, tetrahedra[i]!);
  const stride = maxV + 1;
  for (let t = 0; t < tetCount; t++) {
    for (const [p, q] of pairs) {
      let a = tetrahedra[t * 4 + p]!, b = tetrahedra[t * 4 + q]!;
      if (a > b) { const tmp = a; a = b; b = tmp; }
      const key = a * stride + b;
      if (!seen.has(key)) { seen.add(key); out.push(a, b); }
    }
  }
  return new Uint32Array(out);
}

/** 三角形メッシュの辺を重複排除して返す。 */
export function extractUniqueTriangleEdges(triangles: Uint32Array): Uint32Array {
  const seen = new Set<string>();
  const out: number[] = [];
  for (let t = 0; t < triangles.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      let a = triangles[t + e]!, b = triangles[t + ((e + 1) % 3)]!;
      if (a > b) { const tmp = a; a = b; b = tmp; }
      const k = `${a},${b}`;
      if (!seen.has(k)) { seen.add(k); out.push(a, b); }
    }
  }
  return new Uint32Array(out);
}

/** 頂点ごとの隣接四面体（CSR形式） */
export interface VertexTetAdjacency {
  offsets: Uint32Array;
  tets: Uint32Array;
}

export function buildVertexTetAdjacency(vertexCount: number, tetrahedra: Uint32Array): VertexTetAdjacency {
  const counts = new Uint32Array(vertexCount + 1);
  for (let i = 0; i < tetrahedra.length; i++) counts[tetrahedra[i]! + 1]!++;
  for (let i = 0; i < vertexCount; i++) counts[i + 1]! += counts[i]!;
  const offsets = counts.slice();
  const fill = counts.slice(0, vertexCount);
  const tets = new Uint32Array(tetrahedra.length);
  for (let i = 0; i < tetrahedra.length; i++) {
    const v = tetrahedra[i]!;
    tets[fill[v]!++] = Math.floor(i / 4);
  }
  return { offsets, tets };
}

export interface TetMeshIssue {
  kind: 'non_finite' | 'index_out_of_bounds' | 'inverted' | 'zero_volume' | 'unreferenced_vertex';
  index: number;
}

export interface TetMeshValidation {
  valid: boolean;
  vertexCount: number;
  tetCount: number;
  positive: number;
  negative: number;
  zero: number;
  issues: TetMeshIssue[];
}

/** 四面体メッシュの初期検証（ゼロ体積・反転・範囲外・NaN・未接続頂点）。 */
export function validateTetMeshData(positions: Float32Array, tetrahedra: Uint32Array, volumeEps = 1e-12): TetMeshValidation {
  const vertexCount = positions.length / 3;
  const tetCount = tetrahedra.length / 4;
  const issues: TetMeshIssue[] = [];
  for (let i = 0; i < positions.length; i++) {
    if (!Number.isFinite(positions[i]!)) { issues.push({ kind: 'non_finite', index: Math.floor(i / 3) }); break; }
  }
  const used = new Uint8Array(vertexCount);
  let positive = 0, negative = 0, zero = 0;
  for (let t = 0; t < tetCount; t++) {
    const a = tetrahedra[t * 4]!, b = tetrahedra[t * 4 + 1]!, c = tetrahedra[t * 4 + 2]!, d = tetrahedra[t * 4 + 3]!;
    if (a >= vertexCount || b >= vertexCount || c >= vertexCount || d >= vertexCount) {
      issues.push({ kind: 'index_out_of_bounds', index: t });
      continue;
    }
    used[a] = used[b] = used[c] = used[d] = 1;
    const o = classifyTet(tetSignedVolume(positions, a, b, c, d), volumeEps);
    if (o === 'positive') positive++;
    else if (o === 'negative') { negative++; issues.push({ kind: 'inverted', index: t }); }
    else { zero++; issues.push({ kind: 'zero_volume', index: t }); }
  }
  for (let v = 0; v < vertexCount; v++) if (!used[v]) issues.push({ kind: 'unreferenced_vertex', index: v });
  return { valid: issues.length === 0, vertexCount, tetCount, positive, negative, zero, issues };
}
