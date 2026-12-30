import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// Every list inside a page opens a bit at a time (owner, 14 Dec: "…"),
// except Home's Up next, which shows what fits and opens whole (4a1, 22 Dec).
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
  if (new URL(page.url()).pathname === '/') await setupDone(page);
}

async function playThenHome(page: Page, play: () => Promise<void>) {
  await play();
  await expect(page.locator('.player')).toHaveCount(1, { timeout: 20_000 });
  const close = page.getByRole('button', { name: 'Close Now Playing' });
  if (await close.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false)) { await close.click(); await expect(close).toBeHidden(); await page.waitForTimeout(400); }   // (closing steps back in the history: let that finish)
  await page.goto('/');
  await page.waitForTimeout(2500);
  const back = page.locator('.htri-back-now:visible');
  if (await back.count()) await back.first().click().catch(() => {});
}

// Home's Up next is the exception (4a1, 22 Dec; it scrolled in a box of its own before): the songs that fit, every one behind Show all (on a phone's width behind the songs button), nothing scrolls inside the page
for (const [w, h] of [[1440, 900], [390, 844]] as const) {
  test(`Home's Up next shows what fits, every song behind one button (${w}x${h})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await playThenHome(page, async () => { await page.goto('/songs'); await page.locator('.tracks .track-main').nth(4).click(); });
    const rows = page.locator('.htri-queue li.track');
    await expect(rows.first()).toBeVisible({ timeout: 10_000 });
    const total = Number((await page.locator('.htri-list-head').first().innerText()).replace(/\D+/g, ''));
    expect(total).toBeGreaterThan(20);
    await expect(rows).toHaveCount(Math.min(total, 24));   // (the page is sent the first ones only, the rest with Show all: 1q4, 30 Dec)
    const seen = page.locator('.htri-queue li.track:visible');
    expect(await seen.count()).toBeLessThan(12);
    await expect(page.locator('.home-tri').getByRole('button', { name: /^Show (\d+ )?more/ })).toHaveCount(0);   // no steps here (.htri-more, the old step button, is Open player's class since 4a1)
    // nothing scrolls inside the page
    const scrolls = await page.locator('.htri-queue').evaluate((ol) => {
      for (let e: HTMLElement | null = ol as HTMLElement; e && e !== document.body; e = e.parentElement) {
        const o = getComputedStyle(e).overflowY; if ((o === 'auto' || o === 'scroll') && e.scrollHeight > e.clientHeight + 20) return true; }
      return false; });
    expect(scrolls).toBe(false);
    // a phone's width has the songs' own button left of the name instead of the words Show all (4a1, 23 Dec)
    await page.locator(w > 760 ? '.htri-all' : '.htri-queue-btn').click();
    await expect(seen).toHaveCount(total);
  });
}

// a song on its own (from Search, or an album's last): nothing is queued, so Home lists what Autoplay plays next (owner, 15 Dec: "…")
test('Home shows Autoplay\'s next songs when nothing is queued', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  // the stand-in's songs end after 3 s, and Autoplay has moved on to its own list by the time Home is looked at: this one goes on
  await page.addInitScript(() => { const op = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.loop = true; return op.call(this); }; });
  await signIn(page);
  await playThenHome(page, async () => {
    const top = page.locator('section[aria-label="Top result"]', { hasText: 'Velvet 1' });
    await expect(async () => { await page.goto('/search?q=Velvet%201'); await expect(top).toBeVisible({ timeout: 8000 }); }).toPass({ timeout: 40_000 });
    await top.getByRole('button', { name: /^Play/ }).first().click();
    // held there: a test song lasts 3 s, and once Autoplay has gone on, its songs are the queue
    await page.locator('.player').getByRole('button', { name: 'Pause', exact: true }).first().evaluate((b) => (b as HTMLElement).click());   // (Now Playing may lie over the bar)
  });
  await expect(page.locator('.htri-list-head', { hasText: /Autoplay/ })).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.htri-queue li.track').first()).toBeVisible();
});

// 1f5 (reopened, 24 Dec): the rule was tested, not its use. The same check on the phone: show-more-android.mjs
test('Search\'s songs and Radio\'s stations open by a press', async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page);
  const songs = page.locator('section[aria-label="Songs"]'), rows = songs.locator('.tracks .track');
  await expect(async () => { await page.goto('/search?q=lab%201'); await expect(rows.first()).toBeVisible({ timeout: 8000 }); }).toPass({ timeout: 40_000 });
  const more = songs.locator('.sr-more');
  await expect(more).toHaveText('See all songs');   // (beside a Top result, as on the phone)
  const few = await rows.count(); expect(few).toBeLessThanOrEqual(8);
  await more.click();
  await expect(async () => expect(await page.locator('.tracks .track:visible').count()).toBeGreaterThan(few)).toPass({ timeout: 15_000 });
  // what was searched for is still what is listed
  for (const t of (await page.locator('.tracks .track:visible').allInnerTexts()).slice(0, 12)) expect(t).toMatch(/lab/i);

  await page.goto('/radio');
  const found = page.locator('.radio-found'), step = page.getByTestId('live-radio').locator('.radio-more');
  await expect(async () => { await page.locator('.radio-find').fill(''); await page.locator('.radio-find').pressSequentially('lab wave'); await expect(step).toHaveText('Show all 40', { timeout: 6000 }); }).toPass({ timeout: 40_000 });
  const start = await found.locator('> *').count(); expect(start).toBeLessThan(40);
  await step.click(); await expect(found.locator('> *')).toHaveCount(40); await expect(step).toHaveCount(0);
});
