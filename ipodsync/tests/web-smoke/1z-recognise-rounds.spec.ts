import { test, expect, Page } from '@playwright/test';

// "What's this song?" in quick checks (owner, 7 Dec: "it said a random song at 24%, then I said listen again and it got it"): a weak guess is not the answer,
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
      { ready: true, found: null, guesses: [{ path: o, title: 'Random', artist: 'Nobody', sure: 24, at: 3 }, { path: p, title: 'X', artist: 'Y', sure: 20, at: 30 }], progress: { done: 1, total: 1 } },
      { ready: false, found: null, guesses: [{ path: p, title: 'X', artist: 'Y', sure: 31, at: 40 }], progress: { done: 1, total: 2 } },
    ];
    // the browser's quick checks stood in for: each answer goes to the page, which says when to stop (and a third is never asked for)
    w.flacie.recogniseLive = async (net: any) => {
      for (let i = 0; i < 6; i++) { await new Promise((r) => setTimeout(r, 300)); w.__goes++; if (await net.invokeMethodAsync('Heard', JSON.stringify(answers[Math.min(i, answers.length - 1)]))) break; }
      return JSON.stringify({ ok: true });
    };
  }, [path!, other]);
  await page.getByRole('button', { name: "What's this song?" }).first().click();
  // two goes, then the song: not "Still learning", not the 24% guess
  await expect(page.locator('.rec-full .rec-chip')).toContainText('From your library', { timeout: 15_000 });
  expect(await page.evaluate(() => (window as any).__goes)).toBe(2);
  await expect(page.locator('.rec-full')).not.toContainText('Still learning');
  await expect(page.locator('.rec-full')).not.toContainText('Random');
});
