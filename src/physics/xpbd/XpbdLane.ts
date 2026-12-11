// XPBD ソルバーをレーンAPIへ橋渡しする。描画メッシュはCPUで頂点を更新する。
import * as THREE from 'three';
import type { GrabOptionsLite, LaneBody, LaneSetup, LaneSolverMetrics, PhysicsLane, SolverStepStats } from '../core/lane.ts';
import type { ColliderSpec, KinematicColliderHandle, MaterialParams, SolverCapabilities, Vec3 } from '../core/types.ts';
import { translated } from '../mesh/shapes.ts';
import { XpbdSolver } from './XpbdSolver.ts';

export const XPBD_CAPABILITIES: SolverCapabilities = {
  grab: true,
  kinematicColliders: true,
  pins: true,
  contactLoad: false,
  gradientRms: false,
  interBodyContact: false,
  gpuDirectRender: false,
};

interface XpbdLaneBody extends LaneBody {
  latestPositions: Float32Array;
  readbackSeq: number;
}

export class XpbdLane implements PhysicsLane {
  readonly kind = 'xpbd' as const;
  readonly capabilities = XPBD_CAPABILITIES;
  readonly bodies: XpbdLaneBody[] = [];
  readonly fixedDt: number;
  readonly lastStats: SolverStepStats = { cpuMs: 0, steps: 0 };
  readonly solver: XpbdSolver;
  private dirty = true;

  constructor(setup: LaneSetup, createMaterial: () => THREE.Material) {
    this.fixedDt = setup.fixedDt;
    const defs = setup.bodies.map((b) => ({
      restPositions: b.shape.restPositions,
      initialPositions: b.initialPositions ?? translated(b.shape.restPositions, b.position),
      tetrahedra: b.shape.tetrahedra,
    }));
    this.solver = new XpbdSolver(defs, setup.material, setup.gravity, setup.iterations, setup.fixedDt);
    for (const c of setup.colliders) this.solver.addCollider(c);
    defs.forEach((d, i) => {
      const shape = setup.bodies[i]!.shape;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(d.initialPositions), 3));
      geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(d.initialPositions.length), 3));
      geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(d.initialPositions.length).fill(1), 3));
      geometry.setIndex(new THREE.BufferAttribute(shape.surfaceTriangles, 1));
      geometry.computeVertexNormals();
      const mesh = new THREE.Mesh(geometry, createMaterial());
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.bodies.push({
        index: i,
        shape,
        vertexCount: shape.vertexCount,
        tetCount: shape.tetCount,
        mesh,
        latestPositions: new Float32Array(d.initialPositions),
        initialPositions: new Float32Array(d.initialPositions),
        readbackSeq: 0,
      });
    });
  }

  get simTime(): number { return this.solver.simTime; }
  get stepCount(): number { return this.solver.stepCount; }
  get iterations(): number { return this.solver.iterations; }

  addKinematicCollider(spec: ColliderSpec): KinematicColliderHandle {
    const c = this.solver.addCollider(spec);
    return { spec, setPosition: (center: Vec3, rotation) => this.solver.setColliderPose(c, center, rotation) };
  }

  step(count: number, beforeEach?: (i: number) => void): void {
    const t0 = performance.now();
    for (let i = 0; i < count; i++) {
      beforeEach?.(i);
      this.solver.step();
    }
    if (count > 0) this.dirty = true;
    this.syncRender();
    this.lastStats.cpuMs = performance.now() - t0;
    this.lastStats.steps = count;
  }

  syncRender(): void {
    if (!this.dirty) return;
    this.dirty = false;
    this.solver.bodies.forEach((sb, i) => {
      const lb = this.bodies[i]!;
      const pos = lb.latestPositions;
      for (let k = 0; k < pos.length; k++) pos[k] = sb.x[k]!;
      const attr = lb.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      (attr.array as Float32Array).set(pos);
      attr.needsUpdate = true;
      lb.mesh.geometry.computeVertexNormals();
      lb.readbackSeq++;
    });
  }

  pollReadback(): boolean { return false; } // CPUソルバーは同期的に latestPositions を更新済み

  reset(): void {
    this.endGrab();
    this.solver.bodies.forEach((b, i) => b.resetState(this.bodies[i]!.initialPositions));
    this.solver.simTime = 0;
    this.solver.stepCount = 0;
    this.dirty = true;
    this.syncRender();
  }

  resetBody(index: number, positions: Float32Array): void {
    this.solver.bodies[index]?.resetState(positions);
    this.dirty = true;
    this.syncRender();
  }

  setMaterial(m: MaterialParams): void { this.solver.setMaterial(m); }
  setGravity(g: Vec3): void { this.solver.gravity = g; }
  setIterations(n: number): void { this.solver.iterations = n; }

  beginGrab(bodyIndex: number, vertex: number, target: Vec3, opts: GrabOptionsLite): void {
    const b = this.solver.bodies[bodyIndex];
    if (!b) return;
    // 半径内の頂点群を距離で重み付け（NeDOの patch grab に対応する近似）
    const vx = b.x[vertex * 3]!, vy = b.x[vertex * 3 + 1]!, vz = b.x[vertex * 3 + 2]!;
    const verts: number[] = [], weights: number[] = [], offsets: number[] = [];
    for (let i = 0; i < b.n; i++) {
      const dx = b.x[i * 3]! - vx, dy = b.x[i * 3 + 1]! - vy, dz = b.x[i * 3 + 2]! - vz;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (i === vertex || d < opts.radius) {
        verts.push(i);
        weights.push(Math.max(0.05, 1 - d / Math.max(1e-6, opts.radius)));
        offsets.push(dx, dy, dz);
      }
    }
    const wsum = weights.reduce((a, c) => a + c, 0);
    this.solver.grab = {
      body: bodyIndex,
      vertices: new Uint32Array(verts),
      weights: new Float32Array(weights.map((w) => w / wsum)),
      offsets: new Float32Array(offsets),
      target: [...target] as Vec3,
      stiffness: opts.stiffness,
      maxForce: opts.maxForce,
      damping: opts.damping,
    };
  }

  updateGrab(target: Vec3): void { if (this.solver.grab) this.solver.grab.target = [...target] as Vec3; }
  endGrab(): void { this.solver.grab = null; }
  setPins(bodyIndex: number, indices: Uint32Array, targets: Float32Array): void { this.solver.setPins(bodyIndex, indices, targets); }
  clearPins(bodyIndex: number): void { this.solver.clearPins(bodyIndex); }

  async readSolverMetrics(): Promise<LaneSolverMetrics> {
    let nan = false;
    for (const b of this.bodies) for (let i = 0; i < b.latestPositions.length; i++) if (!Number.isFinite(b.latestPositions[i]!)) { nan = true; break; }
    return {
      maxSpeed: this.solver.lastMaxSpeed,
      contactVertexCount: this.solver.lastContactCount,
      contactLoadN: null,
      gradRms: null,
      invertedReported: null,
      nanDetected: nan,
    };
  }

  dispose(): void {
    for (const b of this.bodies) { b.mesh.geometry.dispose(); (b.mesh.material as THREE.Material).dispose(); }
  }
}
