// 形状生成: ライブラリの検証済みジェネレーター（Kuhn分割の箱・球）を利用し、
// Capsule / Beam / Rounded Cube は箱メッシュを向きを保つ連続写像で変形して生成する。
// 生成後は必ず validateTetMeshData で正の体積を検証する。
import { createTetBox, createTetSphere } from 'nedo-web-sim';
import { extractSurfaceTriangles, validateTetMeshData, type TetMeshValidation } from './topology.ts';
import type { TetMeshData } from '../core/types.ts';

export type ShapeKind = 'sphere' | 'cube' | 'capsule' | 'beam' | 'roundedCube';
export type Resolution = 'low' | 'medium' | 'high';

export const SHAPE_LABELS: Record<ShapeKind, string> = {
  sphere: 'Sphere',
  cube: 'Cube',
  capsule: 'Capsule',
  beam: 'Beam',
  roundedCube: 'Rounded Cube',
};

/** 基本寸法: 直径・一辺 約0.24 m */
export const BASE_SIZE = 0.24;

export interface GeneratedShape extends TetMeshData {
  kind: ShapeKind;
  resolution: Resolution;
  vertexCount: number;
  tetCount: number;
  /** 休止形状のAABB半径（中心からの最大距離）とY方向の半高さ */
  halfExtents: [number, number, number];
  validation: TetMeshValidation;
}

// 解像度ごとの分割数（実測: sphere 5→216頂点, 8→729頂点, 12→2197頂点）
const SPHERE_RES: Record<Resolution, number> = { low: 5, medium: 8, high: 12 };
const CUBE_CELLS: Record<Resolution, number> = { low: 5, medium: 8, high: 12 };

function centerToOrigin(pos: Float32Array): void {
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    minX = Math.min(minX, pos[i]!); maxX = Math.max(maxX, pos[i]!);
    minY = Math.min(minY, pos[i + 1]!); maxY = Math.max(maxY, pos[i + 1]!);
    minZ = Math.min(minZ, pos[i + 2]!); maxZ = Math.max(maxZ, pos[i + 2]!);
  }
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, cz = (minZ + maxZ) / 2;
  for (let i = 0; i < pos.length; i += 3) { pos[i]! -= cx; pos[i + 1]! -= cy; pos[i + 2]! -= cz; }
}

function halfExtentsOf(pos: Float32Array): [number, number, number] {
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < pos.length; i += 3) {
    x = Math.max(x, Math.abs(pos[i]!)); y = Math.max(y, Math.abs(pos[i + 1]!)); z = Math.max(z, Math.abs(pos[i + 2]!));
  }
  return [x, y, z];
}

/** 立方体 [-1,1]^3 上の点を球へ写像（elliptical grid mapping、向き保存） */
function cubeToSphere(x: number, y: number, z: number): [number, number, number] {
  const x2 = x * x, y2 = y * y, z2 = z * z;
  return [
    x * Math.sqrt(Math.max(0, 1 - y2 / 2 - z2 / 2 + (y2 * z2) / 3)),
    y * Math.sqrt(Math.max(0, 1 - z2 / 2 - x2 / 2 + (z2 * x2) / 3)),
    z * Math.sqrt(Math.max(0, 1 - x2 / 2 - y2 / 2 + (x2 * y2) / 3)),
  ];
}

function makeRoundedCube(res: Resolution): { positions: Float32Array; tetrahedra: Uint32Array } {
  const n = CUBE_CELLS[res];
  const box = createTetBox({ size: [2, 2, 2], cells: [n, n, n], center: [0, 0, 0] });
  const pos = new Float32Array(box.positions);
  const k = 0.45; // 立方体と球の補間率（0=立方体, 1=球）
  const half = BASE_SIZE / 2;
  for (let i = 0; i < pos.length; i += 3) {
    const [sx, sy, sz] = cubeToSphere(pos[i]!, pos[i + 1]!, pos[i + 2]!);
    pos[i] = ((1 - k) * pos[i]! + k * sx) * half;
    pos[i + 1] = ((1 - k) * pos[i + 1]! + k * sy) * half;
    pos[i + 2] = ((1 - k) * pos[i + 2]! + k * sz) * half;
  }
  return { positions: pos, tetrahedra: new Uint32Array(box.tetrahedra) };
}

function makeCapsule(res: Resolution): { positions: Float32Array; tetrahedra: Uint32Array } {
  // [-1,1] x [-2,2] x [-1,1] の箱を、円柱部（|y|<=1）と半球部（|y|>1）へ連続写像する。
  const n = Math.max(4, CUBE_CELLS[res] - 1);
  const box = createTetBox({ size: [2, 4, 2], cells: [n, 2 * n, n], center: [0, 0, 0] });
  const pos = new Float32Array(box.positions);
  const r = BASE_SIZE * 0.42; // 半径（全長 ≈ 4r ≈ 0.40 m）
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i]!, y = pos[i + 1]!, z = pos[i + 2]!;
    let ox: number, oy: number, oz: number;
    if (Math.abs(y) <= 1) {
      // 円柱部: xz平面を円盤へ写像
      ox = x * Math.sqrt(Math.max(0, 1 - (z * z) / 2));
      oz = z * Math.sqrt(Math.max(0, 1 - (x * x) / 2));
      oy = y;
    } else {
      const s = Math.sign(y);
      const t = y - s; // [-1,0) または (0,1]
      const [mx, my, mz] = cubeToSphere(x, t, z);
      ox = mx; oy = my + s; oz = mz;
    }
    pos[i] = ox * r; pos[i + 1] = oy * r; pos[i + 2] = oz * r;
  }
  return { positions: pos, tetrahedra: new Uint32Array(box.tetrahedra) };
}

function makeBeam(res: Resolution): { positions: Float32Array; tetrahedra: Uint32Array } {
  const n = Math.max(3, Math.round(CUBE_CELLS[res] * 0.6));
  const box = createTetBox({ size: [0.40, 0.12, 0.12], cells: [n * 3, n, n], center: [0, 0, 0] });
  return { positions: new Float32Array(box.positions), tetrahedra: new Uint32Array(box.tetrahedra) };
}

export function generateShape(kind: ShapeKind, resolution: Resolution): GeneratedShape {
  let positions: Float32Array;
  let tetrahedra: Uint32Array;
  switch (kind) {
    case 'sphere': {
      const s = createTetSphere({ radius: BASE_SIZE / 2, resolution: SPHERE_RES[resolution], center: [0, 0, 0] });
      positions = new Float32Array(s.positions); tetrahedra = new Uint32Array(s.tetrahedra);
      break;
    }
    case 'cube': {
      const n = CUBE_CELLS[resolution];
      const b = createTetBox({ size: [BASE_SIZE, BASE_SIZE, BASE_SIZE], cells: [n, n, n], center: [0, 0, 0] });
      positions = new Float32Array(b.positions); tetrahedra = new Uint32Array(b.tetrahedra);
      break;
    }
    case 'roundedCube': ({ positions, tetrahedra } = makeRoundedCube(resolution)); break;
    case 'capsule': ({ positions, tetrahedra } = makeCapsule(resolution)); break;
    case 'beam': ({ positions, tetrahedra } = makeBeam(resolution)); break;
  }
  centerToOrigin(positions);
  const validation = validateTetMeshData(positions, tetrahedra);
  if (!validation.valid) {
    throw new Error(`四面体メッシュの検証に失敗しました (${kind}/${resolution}): ${validation.issues.slice(0, 5).map((i) => `${i.kind}#${i.index}`).join(', ')}`);
  }
  return {
    kind,
    resolution,
    restPositions: positions,
    tetrahedra,
    surfaceTriangles: extractSurfaceTriangles(tetrahedra),
    vertexCount: positions.length / 3,
    tetCount: tetrahedra.length / 4,
    halfExtents: halfExtentsOf(positions),
    validation,
  };
}

/** 原点中心の休止形状を平行移動したコピーを返す */
export function translated(pos: Float32Array, t: readonly [number, number, number]): Float32Array {
  const out = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) {
    out[i] = pos[i]! + t[0]; out[i + 1] = pos[i + 1]! + t[1]; out[i + 2] = pos[i + 2]! + t[2];
  }
  return out;
}
