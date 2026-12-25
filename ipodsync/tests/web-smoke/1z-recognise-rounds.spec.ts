import { test, expect, Page } from '@playwright/test';

// "What's this song?" in quick checks (owner, 7 Dec: "…"): a weak guess is not the answer,
// it listens again by itself, and the same song on top twice is found. The recordings are stood in for (flacie.recognise), the answers are real paths.
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1000);
}

test('a weak guess listens again; the same song twice is found', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  // a song of the library: the one the bar plays
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  const path = await page.locator('.player').getAttribute('data-pip-path', { timeout: 20_000 });
  const other = path!.replace(/.$/, (c) => (c === 'x' ? 'y' : 'x'));
  await page.evaluate(([p, o]) => {
    const w = window as any; w.__goes = 0;
    const answers = [
      { ready: true, found: null, guesses: [{ path: o, title: 'Random', artist: 'Nobody', sure: 24, at: 3 }, { path: p, title: 'X', artist: 'Y', sure: 20, at: 0 }], progress: { done: 1, total: 1 } },
      { ready: false, found: null, guesses: [{ path: p, title: 'X', artist: 'Y', sure: 31, at: 0 }], progress: { done: 1, total: 2 } },
    ];
    // the browser's quick checks stood in for: each answer goes to the page, which says when to stop (and a third is never asked for)
    w.flacie.recogniseLive = async (net: any) => {
      for (let i = 0; i < 6; i++) { await new Promise((r) => setTimeout(r, 300)); w.__goes++; if (await net.invokeMethodAsync('Heard', JSON.stringify(answers[Math.min(i, answers.length - 1)]))) break; }
      return JSON.stringify({ ok: true });
    };
  }, [path!, other]);
  await page.getByRole('button', { name: "What's this song?" }).first().click();
  // two goes, then straight into Now Playing on that song, the place it was carried on from marked (owner, 15 Dec, 1q3)
  await expect(page.locator('.np.ls')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.rec-full')).toHaveCount(0);
  await expect(page.locator('.np-carried')).toContainText(/Carried on from Listen · 0:0\d/);
  await page.locator('.np .ls-transport').getByRole('button', { name: 'Pause' }).click();   // (the test songs last 3 s; the first Pause is the cover, which moves with the music since 4j4: the press waited 4.7 s for it to stand still and the next song had begun, run 51769270889)
  expect(await page.evaluate(() => (window as any).__goes)).toBe(2);
  expect(await page.locator('.player').getAttribute('data-pip-path')).toBe(path);
  await expect(page.locator('.ls-ring')).toHaveAttribute('data-mark', /^[01]/);
  for (const w of [1280, 390, 320]) {
    await page.setViewportSize({ width: w, height: w > 1000 ? 900 : 780 }); await page.waitForTimeout(900);
    await page.screenshot({ path: `test-results/carried-${w}.png` });
    const b = (await page.locator('.np-carried').boundingBox())!;
    const chip = await page.locator('.np .ls-chips .ls-chip').first().boundingBox(), heart = await page.locator('.np .ls-title .ls-heart').first().boundingBox();
    if (chip && heart && chip.y + chip.height > heart.y && chip.y < heart.y + heart.height) expect(chip.x + chip.width).toBeLessThanOrEqual(heart.x + 1);
    expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(w);
  }
});

test('nothing found: it closes with a word, no page in the way', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  await page.evaluate(() => {
    (window as any).flacie.recogniseLive = async (net: any) => { await net.invokeMethodAsync('Heard', JSON.stringify({ ready: true, found: null, guesses: [], progress: { done: 1, total: 1 } })); return JSON.stringify({ ok: true }); };
  });
  await page.getByRole('button', { name: "What's this song?" }).first().click();
  await expect(page.locator('.toast')).toContainText('No song found', { timeout: 15_000 });
  await expect(page.locator('.rec-full')).toHaveCount(0);
});
