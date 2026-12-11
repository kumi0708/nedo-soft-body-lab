import { expect, type Page, test } from '@playwright/test';

export interface DebugBody { minY: number; maxY: number; height: number; centroidY: number; finite: boolean; readbackSeq: number }
export interface DebugState { solvers: string[]; backend: string; precision: string; simTime: number; stepCount: number; playing: boolean; bodies: DebugBody[] }

/** CI や GPU のない環境では GPU 依存テストをスキップ（SKIP_GPU_TESTS=1 または CI=true） */
export const skipGpu = Boolean(process.env.SKIP_GPU_TESTS) || Boolean(process.env.CI);

export async function requireWebGPU(page: Page): Promise<void> {
  const ok = await page.evaluate(async () => {
    const gpu = (navigator as Navigator & { gpu?: GPU }).gpu;
    if (!gpu) return false;
    return Boolean(await gpu.requestAdapter());
  });
  test.skip(!ok, 'この環境では WebGPU アダプターが取得できません');
}

export async function openLab(page: Page, query = ''): Promise<void> {
  await page.goto(`./${query}`);
  await requireWebGPU(page);
  await expect(page.getByTestId('live-pill')).toHaveAttribute('data-state', 'live', { timeout: 90_000 });
}

export function debugState(page: Page): Promise<DebugState> {
  return page.evaluate(() => (window as unknown as { __nedoLab: { debugState(): DebugState } }).__nedoLab.debugState());
}

/** 物理時間が指定秒だけ進むまで待つ */
export async function waitSimTime(page: Page, seconds: number): Promise<DebugState> {
  const t0 = (await debugState(page)).simTime;
  await expect.poll(async () => (await debugState(page)).simTime - t0, { timeout: 60_000 }).toBeGreaterThan(seconds);
  return debugState(page);
}

/** 計測表の行（data-key）から先頭レーンの値を取る。表示言語に依存しない */
export async function telemetryValue(page: Page, key: string): Promise<string> {
  return (await page.locator(`[data-testid=telemetry-table] tr[data-key=${key}] td[data-v]`).first().getAttribute('data-v')) ?? '';
}
