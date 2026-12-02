import { test, expect, Page } from '@playwright/test';

// Item 18 (owner, 1 Dec): the DJ button opens a DJ panel, like the Sound pop-up, instead of flipping the DJ at once. The panel holds the on/off switch
// and every DJ setting (the ones in Settings → DJ), a link to the Settings section, and the app's one close X; a click outside, Escape and Back close it.
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load'); await page.waitForTimeout(1500);
}
async function playSomething(page: Page) {
  await page.goto('/artist/Hires%20Lab'); await page.waitForTimeout(800);
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await page.waitForTimeout(1200);
}
const settings = async (page: Page) => (await page.request.get('/api/dj/settings')).json();
const reset = (page: Page) => page.request.post('/api/dj/settings', { data: { enabled: false, chatty: 'often', talkAfterSkips: true, style: 'classic', deviceVoice: false, firstSong: true, before: false, captions: true, cue: true } });

test.describe.serial('the DJ panel', () => {
  test.afterEach(async ({ page }) => { await reset(page).catch(() => { }); });

  test('the player bar\'s DJ button opens the panel; its switch lights the button; its settings are the Settings ones', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page); await reset(page);
    await playSomething(page);
    const btn = page.locator('.player .bar-dj');
    await expect(btn).toBeVisible({ timeout: 20_000 });
    await expect(btn).not.toHaveClass(/\bon\b/);
    await btn.click();
    const pop = page.locator('.dj-pop');
    await expect(pop).toBeVisible();
    await expect(btn).not.toHaveClass(/\bon\b/);   // opening the panel does not change the DJ
    // the on/off switch, lit on the button as the other controls are
    await pop.locator('.dj-pop-on').click();
    await expect(btn).toHaveClass(/\bon\b/);
    // every group of settings is there
    for (const h of ['How often it talks', 'Its voice', 'Between songs']) await expect(pop.getByRole('heading', { name: h })).toBeVisible();
    await expect(pop.locator('.dj-skips')).toBeAttached();
    await expect(pop.locator('.dj-device')).toBeAttached();
    await expect(pop.locator('.dj-first')).toBeAttached();
    // a setting changed here is the one Settings → DJ saves
    await pop.locator('.dj-chatty button', { hasText: 'Every song' }).click();
    await expect.poll(async () => (await settings(page)).chatty).toBe('every');
    await pop.locator('.dj-style button', { hasText: 'Hype' }).click();
    await expect.poll(async () => (await settings(page)).style).toBe('hype');
    // the volume sliders (owner, 2 Dec: "a bit buggy"): the whole row wide, the filled part of the track and the number follow the value
    for (const cls of ['.dj-volume', '.dj-duck']) {
      const r = pop.locator(cls);
      const sb = (await r.boundingBox())!, pb = (await pop.boundingBox())!;
      expect(sb.width).toBeGreaterThan(pb.width * 0.6);
      expect(sb.height).toBeGreaterThanOrEqual(24);
      expect(await r.evaluate((e: HTMLInputElement) => e.style.getPropertyValue('--fill'))).toBe(`${await r.inputValue()}%`);
      await r.fill('35');
      expect(await r.evaluate((e: HTMLInputElement) => e.style.getPropertyValue('--fill'))).toBe('35%');
      await expect(r.locator('xpath=following-sibling::output')).toHaveText('35%');
    }
    // the corner X: the app's one close, 44 px
    await page.waitForTimeout(500);
    const x = pop.locator('.k-close'); const b = (await x.boundingBox())!, p = (await pop.boundingBox())!;
    expect(Math.round(b.width)).toBe(44); expect(Math.round(b.height)).toBe(44);
    expect(p.x + p.width - (b.x + b.width)).toBeLessThan(24); expect(b.y - p.y).toBeLessThan(24);
    await page.screenshot({ path: process.env.DJ_SHOT || 'dj-panel.png' });
    await x.click();
    await expect(pop).toHaveCount(0);
  });

  test('a click outside, Escape and Back close the panel; the DJ button opens and closes it', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page); await reset(page);
    await playSomething(page);
    const btn = page.locator('.player .bar-dj'), pop = page.locator('.dj-pop');
    await btn.click(); await expect(pop).toBeVisible();
    await btn.click(); await expect(pop).toHaveCount(0);
    await btn.click(); await expect(pop).toBeVisible(); await page.waitForTimeout(400);
    await page.mouse.click(300, 300); await expect(pop).toHaveCount(0);
    await btn.click(); await expect(pop).toBeVisible(); await page.waitForTimeout(400);
    await page.keyboard.press('Escape'); await expect(pop).toHaveCount(0);
    const before = page.url();
    await btn.click(); await expect(pop).toBeVisible(); await page.waitForTimeout(600);
    await page.goBack(); await expect(pop).toHaveCount(0);
    expect(page.url()).toBe(before);
  });

  test('in Now Playing the DJ button opens it above the player, Escape closes only the panel, and All DJ settings opens Settings at the DJ section', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page); await reset(page);
    await playSomething(page);
    await page.getByRole('button', { name: 'Open Now Playing' }).click();
    await expect(page.locator('.ls-names h2')).toBeVisible(); await page.waitForTimeout(1000);
    const btn = page.locator('.ls-dock .ls-dj').locator('visible=true').first(), pop = page.locator('.dj-pop');
    await btn.click(); await expect(pop).toBeVisible(); await page.waitForTimeout(400);
    expect(await pop.evaluate((e) => { const r = e.getBoundingClientRect(); const top = document.elementFromPoint(r.x + r.width / 2, r.y + 30); return !!top && e.contains(top); })).toBe(true);
    await page.keyboard.press('Escape'); await expect(pop).toHaveCount(0);
    await expect(page.locator('.ls-names h2')).toBeVisible();   // the player stays open
    await btn.click(); await expect(pop).toBeVisible();
    await pop.getByRole('button', { name: /All DJ settings/ }).click();
    await page.waitForURL(/\/settings/, { timeout: 10_000 });
    expect(page.url()).toContain('#dj');
    await expect(page.locator('.dj-pop')).toHaveCount(0);
  });
});
