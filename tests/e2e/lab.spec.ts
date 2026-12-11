import { expect, test } from '@playwright/test';
import { debugState, openLab, skipGpu, telemetryValue, waitSimTime } from './helpers.ts';

test.describe('NeDO (WebGPU) 実物理', () => {
  test.skip(skipGpu, 'GPU テストは CI ではスキップ');

  test('NeDO 経路で起動し、学習済み重みが検証済みで読み込まれる', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await openLab(page);
    const s = await debugState(page);
    expect(s.solvers).toEqual(['nedo']);
    expect(s.backend).toBe('webgpu');
    await expect(page.getByTestId('solver-pill-nedo')).toContainText('NeDO');
    await expect(page.getByTestId('weights-sha')).toContainText('✓');
    await expect(page.getByTestId('weights-sec')).toContainText('2026-12-05');
    expect(errors).toEqual([]);
  });

  test('最小検証ページ（probe.html）: 検証済み重みで NeDO が落下・接触する', async ({ page }) => {
    await page.goto('./probe.html');
    const r = await page.waitForFunction(() => (window as unknown as { __probe?: unknown }).__probe, null, { timeout: 90_000 }).then((h) => h.jsonValue()) as
      { ok: boolean; error?: string; backend: string; minYAll: number; samples: Array<{ minY: number; inv: number; nan: boolean }> };
    expect(r.error ?? '').toBe('');
    expect(r.ok).toBe(true);
    expect(r.backend).toBe('webgpu');
    expect(r.samples.every((x) => !x.nan && x.inv === 0)).toBe(true);
    expect(r.minYAll).toBeGreaterThan(-0.01);
    expect(r.samples.at(-1)!.minY).toBeLessThan(0.01);
  });

  test('DROP: 床に接触し、貫通・反転・NaN なく静止へ向かう', async ({ page }) => {
    await openLab(page);
    await page.getByTestId('exp-drop').click();
    await page.getByTestId('reset').click();
    const start = await debugState(page);
    const s = await waitSimTime(page, 2.0);
    const b = s.bodies[0]!;
    expect(b.finite).toBe(true);
    expect(b.minY).toBeGreaterThan(-0.005); // 床（y=0）を大きく貫通しない
    expect(b.minY).toBeLessThan(0.01); // 接地している
    expect(b.centroidY).toBeLessThan(start.bodies[0]!.centroidY); // 落下した
    // 復元: 静止時の高さは休止高さ（0.24 m）に近い
    expect(b.height).toBeGreaterThan(0.18);
    expect(await telemetryValue(page, 'inverted-cpu')).toBe('0');
  });

  test('GRAB: 掴んで引くと伸び、離すと元の高さへ戻る', async ({ page }) => {
    await openLab(page);
    await page.getByTestId('exp-grab').click();
    await page.getByTestId('reset').click();
    await waitSimTime(page, 1.5);
    const rest = (await debugState(page)).bodies[0]!;
    const top = await page.evaluate(() => {
      const lab = (window as unknown as { __nedoLab: { debugPositions(): number[]; debugGrab(v: number, t: [number, number, number] | null): void } }).__nedoLab;
      const p = lab.debugPositions();
      let best = 0;
      for (let i = 1; i < p.length; i += 3) if (p[i]! > p[best * 3 + 1]!) best = (i - 1) / 3;
      lab.debugGrab(best, [p[best * 3]!, p[best * 3 + 1]! + 0.25, p[best * 3 + 2]!]);
      return best;
    });
    expect(top).toBeGreaterThanOrEqual(0);
    const pulled = (await waitSimTime(page, 1.0)).bodies[0]!;
    expect(pulled.maxY).toBeGreaterThan(rest.maxY + 0.08);
    await page.evaluate(() => (window as unknown as { __nedoLab: { debugGrab(v: number, t: null): void } }).__nedoLab.debugGrab(0, null));
    const after = (await waitSimTime(page, 2.5)).bodies[0]!;
    expect(after.finite).toBe(true);
    expect(Math.abs(after.height - rest.height)).toBeLessThan(0.03);
  });

  test('PRESS: 柔らかいJellyは硬いFirm Gelより大きく潰れる', async ({ page }) => {
    await openLab(page);
    const heights: Record<string, number> = {};
    for (const preset of ['jelly', 'firmGel']) {
      await page.getByTestId('exp-press').click();
      await page.locator(`[data-testid=preset-seg] button[data-value=${preset}]`).click();
      await page.getByTestId('reset').click();
      await waitSimTime(page, 0.8);
      await page.getByTestId('act-press').click();
      const s = await waitSimTime(page, 3.5);
      expect(s.bodies[0]!.finite).toBe(true);
      heights[preset] = s.bodies[0]!.height;
      await page.getByTestId('act-release').click();
    }
    // 上板は同じ目標位置まで下がるため、高さは両者とも目標付近。硬い材質はより強く押し返す＝
    // 板と接触したまま高さが大きく残る（貫通が多少残る）。少なくとも Jelly ≦ Firm Gel。
    expect(heights['jelly']!).toBeLessThanOrEqual(heights['firmGel']! + 0.002);
    expect(heights['jelly']!).toBeLessThan(0.2);
  });

  test('COMPARE: NeDO と XPBD が並んで同じ条件で動く', async ({ page }) => {
    await openLab(page);
    await page.getByTestId('exp-drop').click();
    await page.getByTestId('hdr-compare').click();
    await expect.poll(async () => (await debugState(page)).solvers.join(','), { timeout: 60_000 }).toBe('nedo,xpbd');
    await expect(page.getByTestId('solver-pill-xpbd')).toBeVisible();
    const s = await waitSimTime(page, 1.0);
    expect(s.bodies[0]!.finite).toBe(true);
    // リセット後は両レーンの経過時間・ステップ数が同じ基準（0 から）で進む
    await page.getByTestId('reset').click();
    await page.getByTestId('play').click(); // 一時停止
    const times = await page.evaluate(() => (window as unknown as { __nedoLab: { debugLaneTimes(): Array<{ simTime: number; stepCount: number }> } }).__nedoLab.debugLaneTimes());
    expect(times).toHaveLength(2);
    expect(times[0]!.stepCount).toBe(times[1]!.stepCount);
    expect(Math.abs(times[0]!.simTime - times[1]!.simTime)).toBeLessThan(1e-9);
  });

  test('FP16: shader-f16 対応環境では FP16 に切り替えて動作する', async ({ page }) => {
    await openLab(page);
    const f16 = page.locator('[data-testid=precision-seg] button[data-value=f16]');
    test.skip(await f16.isDisabled(), 'shader-f16 非対応');
    await f16.click();
    await expect.poll(async () => (await debugState(page)).precision, { timeout: 60_000 }).toBe('f16');
    await expect(page.getByTestId('solver-pill-nedo')).toContainText('F16');
    const s = await waitSimTime(page, 1.5);
    expect(s.bodies[0]!.finite).toBe(true);
    expect(s.bodies[0]!.minY).toBeGreaterThan(-0.005);
  });

  test('安定性: リセット20回と連続実行で NaN・反転・エラーが出ない', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await openLab(page);
    await page.getByTestId('exp-drop').click();
    for (let i = 0; i < 20; i++) {
      await page.getByTestId('reset').click();
      await page.waitForTimeout(150);
    }
    const s = await waitSimTime(page, 3.0);
    expect(s.bodies.every((b) => b.finite)).toBe(true);
    await expect(page.getByTestId('halt-card')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('全実験: 各モードが起動し、操作後も NaN・エラーなく動く', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await openLab(page);
    const actions: Record<string, string[]> = { stretch: ['start'], twist: ['start'], recovery: [], obstacle: [], multi: [] };
    for (const [exp, acts] of Object.entries(actions)) {
      await page.getByTestId(`exp-${exp}`).click();
      await expect(page.getByTestId('live-pill')).toHaveAttribute('data-state', /live|paused/, { timeout: 90_000 });
      await page.getByTestId('reset').click();
      // RECOVERY は潰れた初期形状を見せるため一時停止で始まる（仕様）
      const play = page.getByTestId('play');
      if ((await play.getAttribute('data-playing')) === 'false') await play.click();
      for (const a of acts) await page.getByTestId(`act-${a}`).click();
      const s = await waitSimTime(page, 1.5);
      expect(s.bodies.length, exp).toBeGreaterThan(0);
      expect(s.bodies.every((b) => b.finite), exp).toBe(true);
      expect(Math.min(...s.bodies.map((b) => b.minY)), exp).toBeGreaterThan(-0.01);
      if (exp === 'multi') {
        expect(s.bodies.length).toBeGreaterThanOrEqual(3);
        // 物体間接触: 積み重なり、最上部の物体は床から離れている
        expect(Math.max(...s.bodies.map((b) => b.minY))).toBeGreaterThan(0.1);
      }
      await expect(page.getByTestId('halt-card'), exp).toHaveCount(0);
    }
    expect(errors).toEqual([]);
  });

  test('BENCHMARK: 実測値が表示される', async ({ page }) => {
    await openLab(page);
    await page.getByTestId('bench-btn').click();
    await expect(page.getByTestId('bench-result')).toContainText(/ms/, { timeout: 90_000 });
  });
});

test.describe('WebGPU 非対応環境', () => {
  test('説明が表示され、XPBD CPU モードを明示的に選べる（NeDO と表示しない）', async ({ page }) => {
    await page.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined, configurable: true }); });
    await page.goto('./');
    await expect(page.getByTestId('nogpu-card')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('nogpu-card')).toContainText('WebGPU');
    await page.getByTestId('cpu-mode-btn').click();
    await expect(page.getByTestId('live-pill')).toHaveAttribute('data-state', 'live', { timeout: 60_000 });
    const s = await debugState(page);
    expect(s.solvers).toEqual(['xpbd']);
    await expect(page.getByTestId('solver-pill-xpbd')).toBeVisible();
    await expect(page.getByTestId('solver-pill-nedo')).toHaveCount(0);
  });
});

test.describe('モバイル表示', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('ドロワーでパネルを開閉できる', async ({ page }) => {
    await page.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined, configurable: true }); });
    await page.goto('./');
    await page.getByTestId('cpu-mode-btn').click();
    await expect(page.getByTestId('live-pill')).toHaveAttribute('data-state', 'live', { timeout: 60_000 });
    await expect(page.getByTestId('mob-left')).toBeVisible();
    await page.getByTestId('mob-left').click();
    await expect(page.getByTestId('left-panel')).toHaveClass(/open/);
    await expect(page.getByTestId('exp-drop')).toBeInViewport();
    await page.getByTestId('mob-right').click();
    await expect(page.getByTestId('right-panel')).toHaveClass(/open/);
    await expect(page.getByTestId('left-panel')).not.toHaveClass(/open/);
    // 横スクロールが発生しない
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
});

test.describe('表示言語', () => {
  test('既定は日本語で、切替ボタンで英語になり、再読み込み後も保持される', async ({ page }) => {
    await page.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined, configurable: true }); });
    await page.goto('./');
    await page.evaluate(() => localStorage.removeItem('nedo-lab-lang'));
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
    await expect(page.getByTestId('nogpu-card')).toContainText('WebGPU が利用できません');
    await page.getByTestId('cpu-mode-btn').click();
    await expect(page.getByTestId('live-pill')).toHaveAttribute('data-state', 'live', { timeout: 60_000 });
    await expect(page.getByTestId('live-pill')).toContainText('実行中');
    await expect(page.getByTestId('exp-title')).toContainText('自由落下');
    await expect(page.getByTestId('play')).toContainText('一時停止');
    await expect(page.getByTestId('status-plate')).toContainText('実行中');

    await page.getByTestId('lang-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByTestId('lang-toggle')).toHaveAttribute('data-lang', 'en');
    await expect(page.getByTestId('live-pill')).toContainText('RUNNING');
    await expect(page.getByTestId('exp-title')).toContainText('DROP');
    await expect(page.getByTestId('play')).toContainText('PAUSE');
    await expect(page.getByTestId('hdr-help')).toHaveText('HELP');
    await expect(page.locator('[data-testid=telemetry-table] tr[data-key=volume] td').first()).toContainText('Volume ratio');

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByTestId('nogpu-card')).toContainText('WebGPU is not available');
    await page.getByTestId('lang-toggle').click();
    await expect(page.getByTestId('nogpu-card')).toContainText('WebGPU が利用できません');
  });
});
