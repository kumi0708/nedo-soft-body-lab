// 四面体メッシュの診断: 体積比、反転数、det(F)、Green-Lagrangeひずみ、剛体除去変位。
// すべてCPU上で、非同期読み戻しした頂点位置から計算する（描画ループをブロックしない）。
import { buildVertexTetAdjacency, tetSignedVolume, type VertexTetAdjacency } from '../mesh/topology.ts';
import type { BodyShapeMetrics } from '../core/types.ts';

export interface TetDiagnosticsContext {
  vertexCount: number;
  tetCount: number;
  tetrahedra: Uint32Array;
  restPositions: Float32Array;
  restVolumes: Float32Array;
  restVolumeTotal: number;
  /** 各四面体の Dm^{-1}（列優先 3x3 = 9要素） */
  dmInv: Float32Array;
  adjacency: VertexTetAdjacency;
  restCentroid: [number, number, number];
  restHeight: number;
}

/** 3x3 行列（列優先）の逆行列。特異な場合は null。 */
export function invert3(m: ArrayLike<number>, out: Float64Array | Float32Array): boolean {
  const a = m[0]!, b = m[3]!, c = m[6]!;
  const d = m[1]!, e = m[4]!, f = m[7]!;
  const g = m[2]!, h = m[5]!, i = m[8]!;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-30) return false;
  const inv = 1 / det;
  // 列優先で格納
  out[0] = A * inv; out[1] = B * inv; out[2] = C * inv;
  out[3] = -(b * i - c * h) * inv; out[4] = (a * i - c * g) * inv; out[5] = -(a * h - b * g) * inv;
  out[6] = (b * f - c * e) * inv; out[7] = -(a * f - c * d) * inv; out[8] = (a * e - b * d) * inv;
  return true;
}

/** 四面体の辺行列 [x1-x0, x2-x0, x3-x0]（列優先）を out に書き込む */
function edgeMatrix(p: ArrayLike<number>, i0: number, i1: number, i2: number, i3: number, out: Float64Array): void {
  const x0 = p[i0 * 3]!, y0 = p[i0 * 3 + 1]!, z0 = p[i0 * 3 + 2]!;
  out[0] = p[i1 * 3]! - x0; out[1] = p[i1 * 3 + 1]! - y0; out[2] = p[i1 * 3 + 2]! - z0;
  out[3] = p[i2 * 3]! - x0; out[4] = p[i2 * 3 + 1]! - y0; out[5] = p[i2 * 3 + 2]! - z0;
  out[6] = p[i3 * 3]! - x0; out[7] = p[i3 * 3 + 1]! - y0; out[8] = p[i3 * 3 + 2]! - z0;
}

/** 列優先 3x3 行列積 out = A * B */
function mul3(A: ArrayLike<number>, B: ArrayLike<number>, out: Float64Array): void {
  for (let c = 0; c < 3; c++) {
    for (let r = 0; r < 3; r++) {
      out[c * 3 + r] = A[r]! * B[c * 3]! + A[3 + r]! * B[c * 3 + 1]! + A[6 + r]! * B[c * 3 + 2]!;
    }
  }
}

export function det3(m: ArrayLike<number>): number {
  return m[0]! * (m[4]! * m[8]! - m[7]! * m[5]!) - m[3]! * (m[1]! * m[8]! - m[7]! * m[2]!) + m[6]! * (m[1]! * m[5]! - m[4]! * m[2]!);
}

/** Green-Lagrange ひずみ E = (F^T F - I)/2 のFrobeniusノルム */
export function greenStrainNorm(F: ArrayLike<number>): number {
  // C = F^T F（対称）
  let sum = 0;
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      let c = 0;
      for (let k = 0; k < 3; k++) c += F[i * 3 + k]! * F[j * 3 + k]!; // 列i・列jの内積
      const e = 0.5 * (c - (i === j ? 1 : 0));
      sum += e * e;
    }
  }
  return Math.sqrt(sum);
}

export function createTetDiagnostics(restPositions: Float32Array, tetrahedra: Uint32Array): TetDiagnosticsContext {
  const vertexCount = restPositions.length / 3;
  const tetCount = tetrahedra.length / 4;
  const restVolumes = new Float32Array(tetCount);
  const dmInv = new Float32Array(tetCount * 9);
  const Dm = new Float64Array(9);
  const inv = new Float64Array(9);
  let total = 0;
  for (let t = 0; t < tetCount; t++) {
    const a = tetrahedra[t * 4]!, b = tetrahedra[t * 4 + 1]!, c = tetrahedra[t * 4 + 2]!, d = tetrahedra[t * 4 + 3]!;
    const v = tetSignedVolume(restPositions, a, b, c, d);
    restVolumes[t] = v;
    total += Math.abs(v);
    edgeMatrix(restPositions, a, b, c, d, Dm);
    if (invert3(Dm, inv)) dmInv.set(inv, t * 9);
  }
  let cx = 0, cy = 0, cz = 0, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < vertexCount; i++) {
    cx += restPositions[i * 3]!; cy += restPositions[i * 3 + 1]!; cz += restPositions[i * 3 + 2]!;
    minY = Math.min(minY, restPositions[i * 3 + 1]!); maxY = Math.max(maxY, restPositions[i * 3 + 1]!);
  }
  return {
    vertexCount,
    tetCount,
    tetrahedra,
    restPositions,
    restVolumes,
    restVolumeTotal: total,
    dmInv,
    adjacency: buildVertexTetAdjacency(vertexCount, tetrahedra),
    restCentroid: [cx / vertexCount, cy / vertexCount, cz / vertexCount],
    restHeight: maxY - minY,
  };
}

/** 極分解による回転抽出（Higham反復）。A は列優先 3x3。 */
export function polarRotation(A: ArrayLike<number>, out: Float64Array): void {
  const R = new Float64Array(9);
  for (let i = 0; i < 9; i++) R[i] = A[i]!;
  const invT = new Float64Array(9);
  const inv = new Float64Array(9);
  for (let it = 0; it < 30; it++) {
    if (!invert3(R, inv)) break;
    // inv^T
    for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) invT[c * 3 + r] = inv[r * 3 + c]!;
    let diff = 0;
    for (let i = 0; i < 9; i++) {
      const n = 0.5 * (R[i]! + invT[i]!);
      diff += Math.abs(n - R[i]!);
      R[i] = n;
    }
    if (diff < 1e-10) break;
  }
  out.set(R);
}

export interface PerVertexFields {
  strain: Float32Array; // 隣接四面体の体積重み付き平均
  displacement: Float32Array; // 剛体除去変位（m）
}

export function allocPerVertexFields(vertexCount: number): PerVertexFields {
  return { strain: new Float32Array(vertexCount), displacement: new Float32Array(vertexCount) };
}

const scratchDs = new Float64Array(9);
const scratchF = new Float64Array(9);

/**
 * 現在形状から診断値を計算する。fields を渡すと頂点ごとのひずみ・変位も書き込む。
 * 体積比は各要素の絶対体積合計 / 初期体積。反転数は別に数える。
 */
export function computeShapeMetrics(ctx: TetDiagnosticsContext, positions: Float32Array, fields?: PerVertexFields, tetStrainOut?: Float32Array): BodyShapeMetrics {
  const { tetCount, tetrahedra, dmInv, restVolumes } = ctx;
  let absTotal = 0, signedTotal = 0, inverted = 0, minDet = Infinity, maxStrain = 0, strainAcc = 0, volAcc = 0;
  const tetStrain = tetStrainOut ?? new Float32Array(tetCount);
  for (let t = 0; t < tetCount; t++) {
    const a = tetrahedra[t * 4]!, b = tetrahedra[t * 4 + 1]!, c = tetrahedra[t * 4 + 2]!, d = tetrahedra[t * 4 + 3]!;
    const v = tetSignedVolume(positions, a, b, c, d);
    absTotal += Math.abs(v);
    signedTotal += v;
    const v0 = restVolumes[t]!;
    const J = v0 !== 0 ? v / v0 : 0; // det(F) = V / V0
    if (J <= 0) inverted++;
    if (J < minDet) minDet = J;
    edgeMatrix(positions, a, b, c, d, scratchDs);
    mul3(scratchDs, dmInv.subarray(t * 9, t * 9 + 9), scratchF);
    const s = greenStrainNorm(scratchF);
    tetStrain[t] = s;
    if (s > maxStrain) maxStrain = s;
    strainAcc += s * Math.abs(v0);
    volAcc += Math.abs(v0);
  }

  // 剛体（並進・回転）を除いた形状変位
  const n = ctx.vertexCount;
  let cx = 0, cy = 0, cz = 0, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    cx += positions[i * 3]!; cy += positions[i * 3 + 1]!; cz += positions[i * 3 + 2]!;
    minY = Math.min(minY, positions[i * 3 + 1]!); maxY = Math.max(maxY, positions[i * 3 + 1]!);
  }
  cx /= n; cy /= n; cz /= n;
  const [rx, ry, rz] = ctx.restCentroid;
  const A = new Float64Array(9);
  const rp = ctx.restPositions;
  for (let i = 0; i < n; i++) {
    const px = positions[i * 3]! - cx, py = positions[i * 3 + 1]! - cy, pz = positions[i * 3 + 2]! - cz;
    const qx = rp[i * 3]! - rx, qy = rp[i * 3 + 1]! - ry, qz = rp[i * 3 + 2]! - rz;
    // A += p q^T（列優先: 列jに q_j * p）
    A[0]! += px * qx; A[1]! += py * qx; A[2]! += pz * qx;
    A[3]! += px * qy; A[4]! += py * qy; A[5]! += pz * qy;
    A[6]! += px * qz; A[7]! += py * qz; A[8]! += pz * qz;
  }
  const R = new Float64Array(9);
  polarRotation(A, R);
  let maxDisp = 0;
  for (let i = 0; i < n; i++) {
    const qx = rp[i * 3]! - rx, qy = rp[i * 3 + 1]! - ry, qz = rp[i * 3 + 2]! - rz;
    const ex = R[0]! * qx + R[3]! * qy + R[6]! * qz + cx;
    const ey = R[1]! * qx + R[4]! * qy + R[7]! * qz + cy;
    const ez = R[2]! * qx + R[5]! * qy + R[8]! * qz + cz;
    const dx = positions[i * 3]! - ex, dy = positions[i * 3 + 1]! - ey, dz = positions[i * 3 + 2]! - ez;
    const disp = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (disp > maxDisp) maxDisp = disp;
    if (fields) fields.displacement[i] = disp;
  }

  if (fields) {
    const { offsets, tets } = ctx.adjacency;
    for (let i = 0; i < n; i++) {
      let acc = 0, w = 0;
      for (let k = offsets[i]!; k < offsets[i + 1]!; k++) {
        const t = tets[k]!;
        const vw = Math.abs(restVolumes[t]!);
        acc += tetStrain[t]! * vw;
        w += vw;
      }
      fields.strain[i] = w > 0 ? acc / w : 0;
    }
  }

  return {
    volumeRatio: ctx.restVolumeTotal > 0 ? absTotal / ctx.restVolumeTotal : 0,
    signedVolumeRatio: ctx.restVolumeTotal > 0 ? signedTotal / ctx.restVolumeTotal : 0,
    invertedTets: inverted,
    minDetF: minDet,
    maxStrain,
    meanStrain: volAcc > 0 ? strainAcc / volAcc : 0,
    maxShapeDisplacement: maxDisp,
    heightRatio: ctx.restHeight > 0 ? (maxY - minY) / ctx.restHeight : 0,
  };
}

/** 全座標が有限か */
export function allFinite(a: Float32Array): boolean {
  for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i]!)) return false;
  return true;
}
