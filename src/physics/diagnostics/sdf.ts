// コライダーの符号付き距離（CONTACT表示の「コライダー近傍診断」用）。
// これは読み戻した頂点位置からの推定であり、ソルバー内部の接触点そのものではない。
import type { ColliderSpec } from '../core/types.ts';
import { rotateVec } from '../xpbd/XpbdSolver.ts';

export function colliderSdf(spec: ColliderSpec, x: number, y: number, z: number): number {
  switch (spec.type) {
    case 'plane':
      return x * spec.normal[0] + y * spec.normal[1] + z * spec.normal[2] - spec.offset;
    case 'sphere':
      return Math.hypot(x - spec.center[0], y - spec.center[1], z - spec.center[2]) - spec.radius;
    case 'capsule': {
      const abx = spec.b[0] - spec.a[0], aby = spec.b[1] - spec.a[1], abz = spec.b[2] - spec.a[2];
      const apx = x - spec.a[0], apy = y - spec.a[1], apz = z - spec.a[2];
      const t = Math.max(0, Math.min(1, (apx * abx + apy * aby + apz * abz) / (abx * abx + aby * aby + abz * abz)));
      return Math.hypot(apx - abx * t, apy - aby * t, apz - abz * t) - spec.radius;
    }
    case 'box': {
      const q = spec.rotation ?? [0, 0, 0, 1];
      const l = rotateVec(-q[0], -q[1], -q[2], q[3], x - spec.center[0], y - spec.center[1], z - spec.center[2]);
      const dx = Math.abs(l[0]) - spec.halfExtents[0], dy = Math.abs(l[1]) - spec.halfExtents[1], dz = Math.abs(l[2]) - spec.halfExtents[2];
      const outside = Math.hypot(Math.max(dx, 0), Math.max(dy, 0), Math.max(dz, 0));
      return outside + Math.min(Math.max(dx, dy, dz), 0);
    }
  }
}
