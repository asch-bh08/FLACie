import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// 4i2 (24 Dec): a page opened by its address. The Top result of a search has its cover's colours from the server's drawing on, and the copy Blazor puts in goes
// on from there (it was hidden until then, and rose in afterwards).
async function signIn(page: Page) {
  await page.goto('/login'); await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw'); await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForLoadState('load'); await page.waitForTimeout(1500);
  if (new URL(page.url()).pathname === '/') await setupDone(page);
}

test('4i2: the Top result is in its colours before the page is live, and does not begin again', async ({ page }) => {
  test.setTimeout(90_000); await signIn(page);
  await page.addInitScript(() => {
    const w = window as any; w.__cards = []; let was: Element | null = null;
    // a card is counted the moment it is put in: counted at frames only, the server's card was missed whenever the live page took its place before the first
    // frame was drawn. Its opacity is read at frames, as it is seen.
    const see = () => {
      const c = document.querySelector('.sr-best') as HTMLElement | null;
      if (c && c !== was) { was = c; w.__cards.push({ accent: '', from: null, top: 0 }); }
      if (c) w.__cards.at(-1).accent ||= c.dataset.accent ?? '';
      return c;
    };
    new MutationObserver(see).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'data-accent'] });
    const go = () => {
      const c = see();
      if (c) { const l = w.__cards.at(-1), o = +getComputedStyle(c).opacity; l.from ??= o; l.top = Math.max(l.top, o); }
      requestAnimationFrame(go);
    };
    requestAnimationFrame(go);
  });
  // (a song by name: it was read from the server's drawing of Songs, whose rows are only put in by the live page, so it searched for a word nothing matches, 24 Dec)
  await page.goto('/search?q=Velvet%209');
  await expect.poll(() => page.evaluate(() => (window as any).__cards.length), { message: 'the page is live: its card was put in anew' }).toBeGreaterThan(1);
  await expect.poll(() => page.evaluate(() => (window as any).__cards.at(-1).top)).toBe(1);
  const [first, next] = await page.evaluate(() => (window as any).__cards);
  expect(first.accent, "the server's drawing has the cover's colours").not.toBe('');
  expect(next.accent).not.toBe('');
  expect(next.from, 'the new copy goes on from where the first one was').toBeGreaterThanOrEqual(first.top - .05);
});

