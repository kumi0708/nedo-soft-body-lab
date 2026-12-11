// CPU XPBD 参照ソルバー（比較用、仕様書 9.2）。
// 距離拘束（四面体の辺）＋四面体の体積拘束をコンプライアンス付きで解く。
//   alphaTilde = compliance / dt^2
//   deltaLambda = (-C - alphaTilde * lambda) / (sum(w_i |grad_i C|^2) + alphaTilde)
//   deltaX_i = w_i * grad_i C * deltaLambda
// Young率/Poisson比 → コンプライアンスの対応は近似であり、NeDOの構成則（Stable Neo-Hookean）とは同一ではない。
import { extractUniqueTetEdges, tetSignedVolume } from '../mesh/topology.ts';
import type { ColliderSpec, MaterialParams, Vec3 } from '../core/types.ts';

export interface XpbdBodyDef {
  restPositions: Float32Array; // 原点中心の休止形状
  initialPositions: Float32Array;
  tetrahedra: Uint32Array;
}

interface ColliderState {
  spec: ColliderSpec;
  center: Vec3; // box/sphere の中心（キネマティック更新される）
  rotation: [number, number, number, number];
}

export interface XpbdGrab {
  body: number;
  vertices: Uint32Array;
  weights: Float32Array;
  offsets: Float32Array; // 各頂点の、掴んだ点からの相対位置（掴んだ瞬間）
  target: Vec3;
  stiffness: number;
  maxForce: number;
  damping: number;
}

/** 1物体分のXPBD状態 */
export class XpbdBody {
  readonly n: number;
  readonly tets: Uint32Array;
  readonly edges: Uint32Array;
  readonly restLen: Float64Array;
  readonly restVol: Float64Array;
  readonly x: Float64Array;
  readonly p: Float64Array;
  readonly v: Float64Array;
  readonly w: Float64Array; // 逆質量（ピン留め時は0）
  readonly mass: Float64Array;
  readonly baseW: Float64Array;
  readonly pinTargets: Float64Array;
  readonly pinned: Uint8Array;
  readonly lambdaE: Float64Array;
  readonly lambdaV: Float64Array;
  readonly inContact: Uint8Array;

  constructor(def: XpbdBodyDef, density: number) {
    this.n = def.restPositions.length / 3;
    this.tets = def.tetrahedra;
    this.edges = extractUniqueTetEdges(def.tetrahedra);
    const r = def.restPositions;
    this.restLen = new Float64Array(this.edges.length / 2);
    for (let e = 0; e < this.restLen.length; e++) {
      const a = this.edges[e * 2]!, b = this.edges[e * 2 + 1]!;
      this.restLen[e] = Math.hypot(r[a * 3]! - r[b * 3]!, r[a * 3 + 1]! - r[b * 3 + 1]!, r[a * 3 + 2]! - r[b * 3 + 2]!);
    }
    const tc = this.tets.length / 4;
    this.restVol = new Float64Array(tc);
    for (let t = 0; t < tc; t++) this.restVol[t] = tetSignedVolume(r, this.tets[t * 4]!, this.tets[t * 4 + 1]!, this.tets[t * 4 + 2]!, this.tets[t * 4 + 3]!);
    this.x = new Float64Array(def.initialPositions);
    this.p = new Float64Array(this.n * 3);
    this.v = new Float64Array(this.n * 3);
    this.mass = new Float64Array(this.n);
    this.w = new Float64Array(this.n);
    this.baseW = new Float64Array(this.n);
    this.pinTargets = new Float64Array(this.n * 3);
    this.pinned = new Uint8Array(this.n);
    this.lambdaE = new Float64Array(this.restLen.length);
    this.lambdaV = new Float64Array(tc);
    this.inContact = new Uint8Array(this.n);
    this.setDensity(density);
  }

  setDensity(density: number): void {
    this.mass.fill(0);
    const tc = this.tets.length / 4;
    for (let t = 0; t < tc; t++) {
      const m = (density * Math.abs(this.restVol[t]!)) / 4;
      for (let k = 0; k < 4; k++) this.mass[this.tets[t * 4 + k]!]! += m;
    }
    for (let i = 0; i < this.n; i++) {
      this.baseW[i] = this.mass[i]! > 0 ? 1 / this.mass[i]! : 0;
      this.w[i] = this.pinned[i] ? 0 : this.baseW[i]!;
    }
  }

  resetState(positions: ArrayLike<number>): void {
    for (let i = 0; i < this.n * 3; i++) this.x[i] = positions[i]!;
    this.v.fill(0);
    this.pinned.fill(0);
    for (let i = 0; i < this.n; i++) this.w[i] = this.baseW[i]!;
  }
}

export class XpbdSolver {
  readonly bodies: XpbdBody[] = [];
  private colliders: ColliderState[] = [];
  gravity: Vec3;
  iterations: number;
  readonly dt: number;
  material: MaterialParams;
  grab: XpbdGrab | null = null;
  simTime = 0;
  stepCount = 0;
  lastMaxSpeed = 0;
  lastContactCount = 0;

  constructor(defs: XpbdBodyDef[], material: MaterialParams, gravity: Vec3, iterations: number, dt: number) {
    this.material = material;
    this.gravity = gravity;
    this.iterations = iterations;
    this.dt = dt;
    for (const d of defs) this.bodies.push(new XpbdBody(d, material.density));
  }

  addCollider(spec: ColliderSpec): ColliderState {
    const c: ColliderState = {
      spec,
      center: spec.type === 'box' || spec.type === 'sphere' ? [...spec.center] as Vec3 : [0, 0, 0],
      rotation: spec.type === 'box' && spec.rotation ? [...spec.rotation] as [number, number, number, number] : [0, 0, 0, 1],
    };
    this.colliders.push(c);
    return c;
  }

  setColliderPose(c: ColliderState, center: Vec3, rotation?: [number, number, number, number]): void {
    c.center = [center[0], center[1], center[2]];
    if (rotation) c.rotation = [...rotation];
  }

  setMaterial(m: MaterialParams): void {
    const densityChanged = m.density !== this.material.density;
    this.material = m;
    if (densityChanged) for (const b of this.bodies) b.setDensity(m.density);
  }

  setPins(bodyIndex: number, indices: Uint32Array, targets: Float32Array): void {
    const b = this.bodies[bodyIndex];
    if (!b) return;
    for (let k = 0; k < indices.length; k++) {
      const i = indices[k]!;
      b.pinned[i] = 1;
      b.w[i] = 0;
      b.pinTargets[i * 3] = targets[k * 3]!;
      b.pinTargets[i * 3 + 1] = targets[k * 3 + 1]!;
      b.pinTargets[i * 3 + 2] = targets[k * 3 + 2]!;
    }
  }

  clearPins(bodyIndex: number): void {
    const b = this.bodies[bodyIndex];
    if (!b) return;
    for (let i = 0; i < b.n; i++) if (b.pinned[i]) { b.pinned[i] = 0; b.w[i] = b.baseW[i]!; }
  }

  step(): void {
    const dt = this.dt;
    const [gx, gy, gz] = this.gravity;
    const damp = Math.exp(-this.material.dampingRate * dt);
    for (const b of this.bodies) {
      for (let i = 0; i < b.n; i++) {
        const o = i * 3;
        if (b.pinned[i]) {
          b.p[o] = b.pinTargets[o]!; b.p[o + 1] = b.pinTargets[o + 1]!; b.p[o + 2] = b.pinTargets[o + 2]!;
          continue;
        }
        b.v[o] = (b.v[o]! + gx * dt) * damp;
        b.v[o + 1] = (b.v[o + 1]! + gy * dt) * damp;
        b.v[o + 2] = (b.v[o + 2]! + gz * dt) * damp;
        b.p[o] = b.x[o]! + b.v[o]! * dt;
        b.p[o + 1] = b.x[o + 1]! + b.v[o + 1]! * dt;
        b.p[o + 2] = b.x[o + 2]! + b.v[o + 2]! * dt;
      }
      b.lambdaE.fill(0);
      b.lambdaV.fill(0);
      b.inContact.fill(0);
    }
    let grabLambda = 0;

    const E = this.material.youngModulusPa;
    const nu = this.material.poissonRatio;
    const bulk = E / (3 * Math.max(1e-3, 1 - 2 * nu));
    const dt2 = dt * dt;

    for (let it = 0; it < this.iterations; it++) {
      for (const b of this.bodies) {
        this.solveEdges(b, E, dt2);
        this.solveVolumes(b, bulk, dt2);
      }
      if (this.grab) grabLambda = this.solveGrab(grabLambda, dt2);
      for (const b of this.bodies) this.solveCollisions(b);
    }

    let maxSpeed = 0, contacts = 0;
    const inv = 1 / dt;
    for (const b of this.bodies) {
      for (let i = 0; i < b.n; i++) {
        const o = i * 3;
        b.v[o] = (b.p[o]! - b.x[o]!) * inv;
        b.v[o + 1] = (b.p[o + 1]! - b.x[o + 1]!) * inv;
        b.v[o + 2] = (b.p[o + 2]! - b.x[o + 2]!) * inv;
        b.x[o] = b.p[o]!; b.x[o + 1] = b.p[o + 1]!; b.x[o + 2] = b.p[o + 2]!;
        const s = Math.hypot(b.v[o]!, b.v[o + 1]!, b.v[o + 2]!);
        if (s > maxSpeed) maxSpeed = s;
        if (b.inContact[i]) contacts++;
      }
    }
    this.lastMaxSpeed = maxSpeed;
    this.lastContactCount = contacts;
    this.simTime += dt;
    this.stepCount++;
  }

  /** 距離拘束: C = |x_a - x_b| - L0, compliance ≈ 1/(E·L0)（近似） */
  private solveEdges(b: XpbdBody, E: number, dt2: number): void {
    const { edges, restLen, p, w, lambdaE } = b;
    for (let e = 0; e < restLen.length; e++) {
      const a = edges[e * 2]!, c = edges[e * 2 + 1]!;
      const wa = w[a]!, wc = w[c]!;
      const wsum = wa + wc;
      if (wsum === 0) continue;
      const dx = p[a * 3]! - p[c * 3]!, dy = p[a * 3 + 1]! - p[c * 3 + 1]!, dz = p[a * 3 + 2]! - p[c * 3 + 2]!;
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (len < 1e-12) continue;
      const L0 = restLen[e]!;
      const C = len - L0;
      const alphaTilde = 1 / (E * L0) / dt2;
      const dl = (-C - alphaTilde * lambdaE[e]!) / (wsum + alphaTilde);
      lambdaE[e]! += dl;
      const nx = dx / len, ny = dy / len, nz = dz / len;
      p[a * 3]! += wa * nx * dl; p[a * 3 + 1]! += wa * ny * dl; p[a * 3 + 2]! += wa * nz * dl;
      p[c * 3]! -= wc * nx * dl; p[c * 3 + 1]! -= wc * ny * dl; p[c * 3 + 2]! -= wc * nz * dl;
    }
  }

  /** 体積拘束: C = V - V0, compliance ≈ V0^{-1}/K を体積で正規化（近似） */
  private solveVolumes(b: XpbdBody, bulk: number, dt2: number): void {
    const { tets, restVol, p, w, lambdaV } = b;
    const tc = restVol.length;
    for (let t = 0; t < tc; t++) {
      const i0 = tets[t * 4]!, i1 = tets[t * 4 + 1]!, i2 = tets[t * 4 + 2]!, i3 = tets[t * 4 + 3]!;
      const x0 = p[i0 * 3]!, y0 = p[i0 * 3 + 1]!, z0 = p[i0 * 3 + 2]!;
      const x1 = p[i1 * 3]!, y1 = p[i1 * 3 + 1]!, z1 = p[i1 * 3 + 2]!;
      const x2 = p[i2 * 3]!, y2 = p[i2 * 3 + 1]!, z2 = p[i2 * 3 + 2]!;
      const x3 = p[i3 * 3]!, y3 = p[i3 * 3 + 1]!, z3 = p[i3 * 3 + 2]!;
      // 勾配: grad_1 = (x2-x0)×(x3-x0)/6, grad_2 = (x3-x0)×(x1-x0)/6, grad_3 = (x1-x0)×(x2-x0)/6, grad_0 = -(g1+g2+g3)
      const ax = x1 - x0, ay = y1 - y0, az = z1 - z0;
      const bx = x2 - x0, by = y2 - y0, bz = z2 - z0;
      const cx = x3 - x0, cy = y3 - y0, cz = z3 - z0;
      const g1x = (by * cz - bz * cy) / 6, g1y = (bz * cx - bx * cz) / 6, g1z = (bx * cy - by * cx) / 6;
      const g2x = (cy * az - cz * ay) / 6, g2y = (cz * ax - cx * az) / 6, g2z = (cx * ay - cy * ax) / 6;
      const g3x = (ay * bz - az * by) / 6, g3y = (az * bx - ax * bz) / 6, g3z = (ax * by - ay * bx) / 6;
      const g0x = -(g1x + g2x + g3x), g0y = -(g1y + g2y + g3y), g0z = -(g1z + g2z + g3z);
      const V = ax * g1x + ay * g1y + az * g1z;
      const V0 = restVol[t]!;
      const C = V - V0;
      const w0 = w[i0]!, w1 = w[i1]!, w2 = w[i2]!, w3 = w[i3]!;
      const denom = w0 * (g0x * g0x + g0y * g0y + g0z * g0z) + w1 * (g1x * g1x + g1y * g1y + g1z * g1z)
        + w2 * (g2x * g2x + g2y * g2y + g2z * g2z) + w3 * (g3x * g3x + g3y * g3y + g3z * g3z);
      if (denom < 1e-30) continue;
      const alphaTilde = 1 / (bulk / Math.abs(V0)) / dt2;
      const dl = (-C - alphaTilde * lambdaV[t]!) / (denom + alphaTilde);
      lambdaV[t]! += dl;
      p[i0 * 3]! += w0 * g0x * dl; p[i0 * 3 + 1]! += w0 * g0y * dl; p[i0 * 3 + 2]! += w0 * g0z * dl;
      p[i1 * 3]! += w1 * g1x * dl; p[i1 * 3 + 1]! += w1 * g1y * dl; p[i1 * 3 + 2]! += w1 * g1z * dl;
      p[i2 * 3]! += w2 * g2x * dl; p[i2 * 3 + 1]! += w2 * g2y * dl; p[i2 * 3 + 2]! += w2 * g2z * dl;
      p[i3 * 3]! += w3 * g3x * dl; p[i3 * 3 + 1]! += w3 * g3y * dl; p[i3 * 3 + 2]! += w3 * g3z * dl;
    }
  }

  /**
   * 掴み拘束: 重み付き頂点群の重心をターゲットへ引く（剛性 k, compliance 1/k）。
   * 累積ラグランジュ乗数 |lambda| を maxForce·dt² で上限し、力の上限を表現する。
   */
  private solveGrab(lambda: number, dt2: number): number {
    const g = this.grab!;
    const b = this.bodies[g.body];
    if (!b) return lambda;
    // 現在の重み付き中心
    let cx = 0, cy = 0, cz = 0, denom = 0;
    for (let k = 0; k < g.vertices.length; k++) {
      const i = g.vertices[k]!, wk = g.weights[k]!;
      cx += wk * (b.p[i * 3]! - g.offsets[k * 3]!);
      cy += wk * (b.p[i * 3 + 1]! - g.offsets[k * 3 + 1]!);
      cz += wk * (b.p[i * 3 + 2]! - g.offsets[k * 3 + 2]!);
      denom += wk * wk * b.w[i]!;
    }
    const dx = cx - g.target[0], dy = cy - g.target[1], dz = cz - g.target[2];
    const C = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (C < 1e-9 || denom === 0) return lambda;
    const alphaTilde = 1 / g.stiffness / dt2;
    let dl = (-C - alphaTilde * lambda) / (denom + alphaTilde);
    const cap = g.maxForce * dt2;
    if (Math.abs(lambda + dl) > cap) dl = -cap - lambda; // λは負方向に増える
    const nx = dx / C, ny = dy / C, nz = dz / C;
    for (let k = 0; k < g.vertices.length; k++) {
      const i = g.vertices[k]!, wk = g.weights[k]! * b.w[i]!;
      b.p[i * 3]! += wk * nx * dl; b.p[i * 3 + 1]! += wk * ny * dl; b.p[i * 3 + 2]! += wk * nz * dl;
    }
    return lambda + dl;
  }

  private solveCollisions(b: XpbdBody): void {
    const mu = this.material.friction;
    const { p, x, w } = b;
    for (let i = 0; i < b.n; i++) {
      if (w[i] === 0) continue;
      const o = i * 3;
      for (const c of this.colliders) {
        const s = c.spec;
        let nx = 0, ny = 0, nz = 0, pen = 0;
        if (s.type === 'plane') {
          const d = p[o]! * s.normal[0] + p[o + 1]! * s.normal[1] + p[o + 2]! * s.normal[2] - s.offset;
          if (d >= 0) continue;
          pen = -d; nx = s.normal[0]; ny = s.normal[1]; nz = s.normal[2];
        } else if (s.type === 'sphere') {
          const dx = p[o]! - c.center[0], dy = p[o + 1]! - c.center[1], dz = p[o + 2]! - c.center[2];
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (d >= s.radius || d < 1e-12) continue;
          pen = s.radius - d; nx = dx / d; ny = dy / d; nz = dz / d;
        } else if (s.type === 'capsule') {
          const abx = s.b[0] - s.a[0], aby = s.b[1] - s.a[1], abz = s.b[2] - s.a[2];
          const apx = p[o]! - s.a[0], apy = p[o + 1]! - s.a[1], apz = p[o + 2]! - s.a[2];
          const t = Math.max(0, Math.min(1, (apx * abx + apy * aby + apz * abz) / (abx * abx + aby * aby + abz * abz)));
          const dx = apx - abx * t, dy = apy - aby * t, dz = apz - abz * t;
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (d >= s.radius || d < 1e-12) continue;
          pen = s.radius - d; nx = dx / d; ny = dy / d; nz = dz / d;
        } else {
          // box（回転は Y 軸回りなどを含む一般クォータニオン）
          const [qx, qy, qz, qw] = c.rotation;
          const rx = p[o]! - c.center[0], ry = p[o + 1]! - c.center[1], rz = p[o + 2]! - c.center[2];
          // ローカルへ: q^-1 * r
          const l = rotateVec(-qx, -qy, -qz, qw, rx, ry, rz);
          const h = s.halfExtents;
          const ex = h[0] - Math.abs(l[0]), ey = h[1] - Math.abs(l[1]), ez = h[2] - Math.abs(l[2]);
          if (ex <= 0 || ey <= 0 || ez <= 0) continue;
          let lnx = 0, lny = 0, lnz = 0;
          if (ex <= ey && ex <= ez) { pen = ex; lnx = Math.sign(l[0]) || 1; }
          else if (ey <= ez) { pen = ey; lny = Math.sign(l[1]) || 1; }
          else { pen = ez; lnz = Math.sign(l[2]) || 1; }
          const wn = rotateVec(qx, qy, qz, qw, lnx, lny, lnz);
          nx = wn[0]; ny = wn[1]; nz = wn[2];
        }
        // 法線方向へ押し出し
        p[o]! += nx * pen; p[o + 1]! += ny * pen; p[o + 2]! += nz * pen;
        b.inContact[i] = 1;
        // 位置ベースのクーロン摩擦（静止物体基準）
        const dx = p[o]! - x[o]!, dy = p[o + 1]! - x[o + 1]!, dz = p[o + 2]! - x[o + 2]!;
        const dn = dx * nx + dy * ny + dz * nz;
        const tx = dx - dn * nx, ty = dy - dn * ny, tz = dz - dn * nz;
        const tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
        if (tl > 1e-12) {
          const k = Math.min(1, (mu * pen) / tl);
          p[o]! -= tx * k; p[o + 1]! -= ty * k; p[o + 2]! -= tz * k;
        }
      }
    }
  }
}

/** クォータニオン (qx,qy,qz,qw) でベクトルを回転 */
export function rotateVec(qx: number, qy: number, qz: number, qw: number, vx: number, vy: number, vz: number): [number, number, number] {
  // t = 2 * cross(q.xyz, v); v' = v + w*t + cross(q.xyz, t)
  const tx = 2 * (qy * vz - qz * vy), ty = 2 * (qz * vx - qx * vz), tz = 2 * (qx * vy - qy * vx);
  return [vx + qw * tx + (qy * tz - qz * ty), vy + qw * ty + (qz * tx - qx * tz), vz + qw * tz + (qx * ty - qy * tx)];
}
