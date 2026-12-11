// 実測ベンチマーク（npm run bench）。結果は test-results/benchmark.json と標準出力に出す。
// 数値は実行環境（GPU・ブラウザ・電源設定）に強く依存する。docs/BENCHMARKS.md に記録する。
import { writeFileSync, mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { openLab, waitSimTime } from './helpers.ts';

interface BenchRow { solver: string; substeps: number; wallMs: number; msPerSubstep: number; vertices: number; tets: number; iterations: number; precision: string }
type LabDbg = { debugBenchmark(): { bench: BenchRow[] | null; running: boolean; fps: number | null } };

test.skip(!process.env.RUN_BENCH, 'npm run bench で実行');
test.setTimeout(600_000);

test('解像度別ベンチマーク（NeDO WebGPU / XPBD CPU）', async ({ page, browserName }) => {
  await openLab(page);
  await page.getByTestId('exp-drop').click();
  const out: Array<Record<string, unknown>> = [];
  for (const res of ['low', 'medium', 'high']) {
    await page.locator(`[data-testid=res-seg] button[data-value=${res}]`).click();
    await expect(page.getByTestId('live-pill')).toHaveAttribute('data-state', 'live', { timeout: 90_000 });
    await page.getByTestId('reset').click();
    await waitSimTime(page, 1.0);
    // 描画込みの実 FPS（画面上の表示値と同じ。ヘッドレスでは vsync の影響を受ける）
    await page.waitForTimeout(2000);
    const fps = await page.evaluate(() => (window as unknown as { __nedoLab: LabDbg }).__nedoLab.debugBenchmark().fps);
    await page.getByTestId('bench-btn').click();
    await expect.poll(async () => page.evaluate(() => { const d = (window as unknown as { __nedoLab: LabDbg }).__nedoLab.debugBenchmark(); return !d.running && d.bench !== null; }), { timeout: 180_000 }).toBe(true);
    const bench = await page.evaluate(() => (window as unknown as { __nedoLab: LabDbg }).__nedoLab.debugBenchmark().bench);
    for (const r of bench ?? []) out.push({ resolution: res, liveFps: fps, ...r });
  }
  const meta = { date: new Date().toISOString(), browserName, userAgent: await page.evaluate(() => navigator.userAgent) };
  mkdirSync('test-results', { recursive: true });
  writeFileSync('test-results/benchmark.json', JSON.stringify({ meta, rows: out }, null, 2));
  console.log(JSON.stringify(meta));
  console.table(out.map((r) => ({ res: r.resolution, solver: r.solver, verts: r.vertices, tets: r.tets, iter: r.iterations, prec: r.precision, 'ms/substep': (r.msPerSubstep as number).toFixed(3), liveFps: r.liveFps })));
  expect(out.length).toBeGreaterThanOrEqual(3);
});
