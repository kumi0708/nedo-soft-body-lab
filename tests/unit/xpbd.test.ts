import { describe, expect, it } from 'vitest';
import { XpbdSolver } from '../../src/physics/xpbd/XpbdSolver.ts';
import { generateShape, translated } from '../../src/physics/mesh/shapes.ts';
import { MATERIAL_PRESETS } from '../../src/physics/core/params.ts';
import { computeShapeMetrics, createTetDiagnostics } from '../../src/physics/diagnostics/tetMetrics.ts';

const shape = generateShape('cube', 'low');
const mat = MATERIAL_PRESETS.rubber.params;

function positions(s: XpbdSolver): Float32Array {
  return Float32Array.from(s.bodies[0]!.x);
}

describe('XPBD 参照ソルバー', () => {
  it('無重力・休止形状では動かない（拘束が満たされている）', () => {
    const s = new XpbdSolver([{ restPositions: shape.restPositions, initialPositions: shape.restPositions, tetrahedra: shape.tetrahedra }], mat, [0, 0, 0], 10, 1 / 300);
    for (let i = 0; i < 60; i++) s.step();
    const p = positions(s);
    let maxD = 0;
    for (let i = 0; i < p.length; i++) maxD = Math.max(maxD, Math.abs(p[i]! - shape.restPositions[i]!));
    expect(maxD).toBeLessThan(1e-6);
  });

  it('床に落下して接地・静止し、体積を大きく失わず反転もしない', () => {
    const init = translated(shape.restPositions, [0, 0.5, 0]);
    const s = new XpbdSolver([{ restPositions: shape.restPositions, initialPositions: init, tetrahedra: shape.tetrahedra }], mat, [0, -9.81, 0], 10, 1 / 300);
    s.addCollider({ type: 'plane', normal: [0, 1, 0], offset: 0, friction: 0.5 });
    for (let i = 0; i < 900; i++) s.step();
    const p = positions(s);
    let minY = Infinity;
    for (let i = 1; i < p.length; i += 3) minY = Math.min(minY, p[i]!);
    expect(minY).toBeGreaterThan(-2e-3);
    expect(minY).toBeLessThan(0.01);
    const m = computeShapeMetrics(createTetDiagnostics(shape.restPositions, shape.tetrahedra), p);
    expect(m.invertedTets).toBe(0);
    expect(m.volumeRatio).toBeGreaterThan(0.85);
    expect(m.volumeRatio).toBeLessThan(1.1);
    expect(s.lastMaxSpeed).toBeLessThan(0.2);
  });

  it('ピン留めした頂点は目標位置に固定される', () => {
    const s = new XpbdSolver([{ restPositions: shape.restPositions, initialPositions: shape.restPositions, tetrahedra: shape.tetrahedra }], mat, [0, -9.81, 0], 10, 1 / 300);
    const idx = new Uint32Array([0, 1, 2]);
    const tgt = new Float32Array([0, 1, 0, 0.1, 1, 0, 0.2, 1, 0]);
    s.setPins(0, idx, tgt);
    for (let i = 0; i < 30; i++) s.step();
    const p = positions(s);
    for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) expect(p[idx[k]! * 3 + c]!).toBeCloseTo(tgt[k * 3 + c]!, 6);
    s.clearPins(0);
    expect(s.bodies[0]!.pinned[0]).toBe(0);
  });
});
