import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// 4i2 (24 Dec): a page opened by its address. The Top result of a search has its cover's colours from the server's drawing on, and the copy Blazor puts in goes
// on from there (it was hidden until then, and rose in afterwards); an album's one soft cover is a small picture made once, not a blur as wide as the window.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
const song = async () => (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=20`, { headers: { authorization: 'MediaBrowser Token="mock-token"' } })).json()).Items[0].Name as string;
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
    const go = () => {
      const c = document.querySelector('.sr-best') as HTMLElement | null;
      if (c && c !== was) { was = c; w.__cards.push({ accent: c.dataset.accent ?? '', from: +getComputedStyle(c).opacity, top: 0 }); }
      if (c) { const l = w.__cards.at(-1); l.accent ||= c.dataset.accent ?? ''; l.top = Math.max(l.top, +getComputedStyle(c).opacity); }
      requestAnimationFrame(go);
    };
    requestAnimationFrame(go);
  });
  await page.goto(`/search?q=${encodeURIComponent(await song())}`);
  await expect.poll(() => page.evaluate(() => (window as any).__cards.length), { message: 'the page is live: its card was put in anew' }).toBeGreaterThan(1);
  await expect.poll(() => page.evaluate(() => (window as any).__cards.at(-1).top)).toBe(1);
  const [first, next] = await page.evaluate(() => (window as any).__cards);
  expect(first.accent, "the server's drawing has the cover's colours").not.toBe('');
  expect(next.accent).not.toBe('');
  expect(next.from, 'the new copy goes on from where the first one was').toBeGreaterThanOrEqual(first.top - .05);
});

test("4i2: an album's soft cover is one small picture, made again for another width", async ({ page }) => {
  test.setTimeout(90_000); await page.setViewportSize({ width: 1440, height: 900 }); await signIn(page);
  await page.goto('/albums'); await page.goto((await page.locator('main a[href^="/album/"]').first().getAttribute('href'))!);
  const soft = () => page.evaluate(() => { const b = document.querySelector('.pg-band') as HTMLElement, i = b.querySelector('.cover img')!; return { pic: b.style.getPropertyValue('--soft'), drawn: getComputedStyle(b).backgroundImage.startsWith('url("data:image/png'), filter: getComputedStyle(i).filter, seen: getComputedStyle(i).visibility, imgs: b.querySelectorAll('img').length }; });
  await expect.poll(async () => (await soft()).drawn).toBe(true);
  const a = await soft(); expect([a.filter, a.seen, a.imgs]).toEqual(['none', 'hidden', 1]);
  await page.setViewportSize({ width: 1920, height: 950 });
  await expect.poll(async () => (await soft()).pic, { message: 'another width, another picture' }).not.toBe(a.pic);
});
