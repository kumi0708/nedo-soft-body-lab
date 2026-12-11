// NeDO最小動作検証ページ: WebGPU上で学習済み重みを使い、球体を床に落とす。
// 描画は行わず、readPositions()の読み戻しで落下・接触・復元を確認する。
import { createWorld, createTetSphere, probeCapabilities, SoftBodyPresets } from 'nedo-web-sim';
import { loadBundledWeights } from '../physics/nedo/weights.ts';

const logEl = document.getElementById('log')!;
const lines: string[] = [];
const log = (s: string) => { lines.push(s); logEl.textContent = lines.join('\n'); };

async function run() {
  const caps = await probeCapabilities();
  log('caps ' + JSON.stringify(caps));
  const t0 = performance.now();
  const q = new URLSearchParams(location.search);
  const cs = Number(q.get('cs')) || undefined;
  const res = Number(q.get('res')) || 5;
  // 本体アプリと同じく、SHA-256 検証済みの同梱 .nedw を明示的に渡す
  const weights = await loadBundledWeights('fp32');
  log(`weights ${weights.fileName} sha256=${weights.sha256.slice(0, 16)}… verified=${weights.verified}`);
  const world = await createWorld({ weights: weights.buffer.slice(0), fixedDt: 1 / 300, solverIterations: 5, precision: 'fp32', contact: { dat: true, tetInversionGuard: true, refreshMode: 'substep', ...(cs ? { bodyContactStiffness: cs } : {}) } });
  log(`world backend=${world.backend} precision=${world.precision} init=${(performance.now() - t0).toFixed(1)}ms`);
  const s = createTetSphere({ radius: 0.12, resolution: res, center: [0, 0.75, 0] });
  const body = world.addSoftBody({ positions: s.positions, tetrahedra: s.tetrahedra, material: SoftBodyPresets.jelly, selfContact: false });
  world.addCollider({ type: 'plane', normal: [0, 1, 0], offset: 0 });
  const out = new Float32Array(s.vertexCount * 3);
  const samples: Array<Record<string, number | boolean>> = [];
  let minYAll = 1e9;
  for (let k = 0; k < 200; k++) {
    const ts = performance.now();
    world.step(3);
    await body.readPositions(out);
    const ms = performance.now() - ts;
    let minY = 1e9, maxY = -1e9;
    for (let i = 1; i < out.length; i += 3) { minY = Math.min(minY, out[i]!); maxY = Math.max(maxY, out[i]!); }
    minYAll = Math.min(minYAll, minY);
    const d = await world.readDiagnostics();
    const row = { t: +world.simTime.toFixed(3), minY: +minY.toFixed(4), height: +(maxY - minY).toFixed(4), inv: d.invertedTetCount, nan: d.nanDetected, ms: +ms.toFixed(2) };
    samples.push(row);
    if (k % 10 === 0) log(JSON.stringify(row));
  }
  (window as unknown as { __probe: unknown }).__probe = { ok: true, samples, minYAll, backend: world.backend, precision: world.precision, caps };
  log('DONE');
}
run().catch((e) => { log('ERROR ' + (e as Error).stack); (window as unknown as { __probe: unknown }).__probe = { ok: false, error: String(e) }; });
