import { test, expect, type Page } from '@playwright/test';
import { setupDone } from './setup-done';

// The tuner on the Radio page (4i4, 24 Dec): three kinds, a dial under a needle, and the station it stops on plays. The stations are mock-jellyfin.mjs's.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
test.use({ locale: 'en-GB' });

async function open(page: Page, w: number, h: number) {
  await page.setViewportSize({ width: w, height: h });
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto('/radio');
  await expect(page.locator('.tuner-stop').first()).toBeVisible({ timeout: 20_000 });
}
/** The names on the dial once the lists are in (they come one after the other). */
async function names(page: Page) {
  let was = ''; await expect.poll(async () => { const n = (await page.locator('.tuner-name').allTextContents()).join('|'), same = n === was; was = n; return same && n.split('|').length > 2; }, { timeout: 20_000, intervals: [700] }).toBe(true);
  return was.split('|');
}
/** The station under the needle, and how far its middle is from it. */
const needle = (page: Page) => page.evaluate(() => {
  const r = document.querySelector('.tuner-reel')!, b = r.getBoundingClientRect(), m = b.left + b.width / 2;
  return [...r.children].map((e) => { const x = e.getBoundingClientRect(); return { id: (e as HTMLElement).dataset.stop!, off: Math.abs(x.left + x.width / 2 - m) }; }).sort((a, c) => a.off - c.off)[0];
});
const now = (page: Page) => page.locator('.tuner-now');

for (const [w, h] of [[1440, 900], [390, 844]] as const) {
  test(`a drag along the dial tunes in to the station it stops on, and nothing plays before (${w}x${h})`, async ({ page, request }) => {
    await open(page, w, h);
    await expect(now(page)).toContainText('Turn the dial to start a station');
    const dial = await names(page);
    expect(await page.locator('.tuner-stop').first().getAttribute('data-stop'), 'it starts on the first one').toBe((await needle(page)).id);
    await page.locator('.tuner').scrollIntoViewIfNeeded();
    const b = (await page.locator('.tuner-reel').boundingBox())!, y = b.y + b.height / 2, x = b.x + b.width / 2 + 60;
    await page.mouse.move(x, y); await page.mouse.down(); for (let i = 1; i <= 8; i++) await page.mouse.move(x - i * 14, y); await page.waitForTimeout(250); await page.mouse.up();   // (stopped before it lets go: a drag, not a flick)
    await expect(now(page).locator('b')).toHaveText(dial[1], { timeout: 15_000 });
    await expect(now(page)).toContainText('ON AIR');
    const at = await needle(page); expect(at.off).toBeLessThan(2);
    await expect(page.locator('.tuner-stop.on')).toHaveAttribute('data-stop', at.id);
    await expect.poll(async () => (await (await request.get(`${MOCK}/__radio/plays`)).json()).includes(at.id), { timeout: 15_000 }).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  });
}

test('a tap, the arrow keys, Stop and Next all keep the needle on what plays', async ({ page }) => {
  await open(page, 390, 844);
  const dial = await names(page);
  await page.locator('.tuner-stop').nth(1).click();
  await expect(now(page).locator('b')).toHaveText(dial[1], { timeout: 15_000 });
  await page.locator('.tuner-reel').focus(); await page.keyboard.press('ArrowRight');   // (at once, while the dial still moves)
  await expect(now(page).locator('b')).toHaveText(dial[2], { timeout: 15_000 });
  await expect.poll(async () => (await needle(page)).off).toBeLessThan(2);
  await now(page).getByRole('button', { name: 'Stop' }).click();
  await expect(now(page).getByRole('button', { name: 'Play', exact: true })).toBeVisible({ timeout: 10_000 });
  await now(page).getByRole('button', { name: 'Play', exact: true }).click();
  await expect(now(page).getByRole('button', { name: 'Stop' })).toBeVisible({ timeout: 15_000 });
  // the next station from Home's strip and from the dial in Now Playing: the needle goes with it
  await page.locator('.player .bar-song').click();
  const np = page.getByTestId('np-tuner'); await expect(np.locator('.tuner-stop.on .tuner-name')).toHaveText(dial[2], { timeout: 15_000 });
  await np.locator('.tuner-stop').filter({ hasText: dial[1] }).first().click();
  await expect(np.locator('.tuner-stop.on .tuner-name')).toHaveText(dial[1], { timeout: 15_000 });
});

test('the strip on Home: play, stop, the next station, and a tap opens Radio', async ({ page }) => {
  await open(page, 390, 844); const dial = await names(page);
  await page.locator('.tuner-stop').nth(1).click(); await expect(now(page)).toContainText('ON AIR', { timeout: 15_000 });
  await page.goto('/'); await setupDone(page); const strip = page.getByTestId('onair-strip'); await expect(strip).toContainText(dial[1], { timeout: 20_000 });
  const play = strip.locator('.tuner-btn.go'); if ((await play.getAttribute('aria-label'))!.startsWith('Play')) await play.click();
  await expect(play).toHaveAttribute('aria-label', `Stop ${dial[1]}`, { timeout: 15_000 }); await expect(strip).toContainText('ON AIR');
  await strip.getByRole('button', { name: 'Next station' }).click(); await expect(play).not.toHaveAttribute('aria-label', `Stop ${dial[1]}`, { timeout: 15_000 });
  await expect(play).toHaveAttribute('aria-label', /^Stop /, { timeout: 15_000 }); await play.click(); await expect(play).toHaveAttribute('aria-label', /^Play /);
  for (const [w, h] of [[320, 568], [390, 844], [820, 1180], [1440, 900]]) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(300); const b = (await strip.boundingBox())!, dialTop = (await page.locator('.home-tri').boundingBox())!.y;
    expect(b.x >= 0 && b.x + b.width <= w && b.height < 100 && b.y + b.height <= dialTop + 1, `${w}: ${JSON.stringify(b)} dial ${dialTop}`).toBe(true);
  }
  await strip.locator('.onair-open').click(); await expect(page).toHaveURL(/\/radio$/);
});

test('Save puts the station on the dial and in Your stations', async ({ page }) => {
  await open(page, 1440, 900);
  await page.locator('.tuner-stop').nth(1).click();
  const save = now(page).getByRole('button', { name: /your stations$/ }); await expect(save).toBeVisible({ timeout: 15_000 });
  const was = await save.getAttribute('aria-pressed'); await save.click();
  await expect(save).toHaveAttribute('aria-pressed', was === 'true' ? 'false' : 'true');
  if (was !== 'true') { await expect(page.getByRole('region', { name: 'Your stations' })).toBeVisible(); await save.click(); }
  await expect(save).toHaveAttribute('aria-pressed', 'false');
});

test('Mixes: the third kind says what it is and one plays; the page opens on it again', async ({ page }) => {
  await open(page, 390, 844);
  await page.getByRole('tab', { name: 'Mixes' }).click();
  await expect(page.locator('.radio-say')).toContainText('An endless playlist, only for you');
  await page.locator('.tuner-stop').first().click();
  await expect(now(page)).toContainText('MIX', { timeout: 30_000 });
  // (what plays is kept in the browser a moment after it started)
  await expect.poll(() => page.evaluate(() => [localStorage, sessionStorage].some((s) => Object.keys(s).some((k) => /"c":"[^"]+ Radio"/.test(s.getItem(k) ?? '')))), { timeout: 15_000 }).toBe(true);
  await page.goto('/radio');
  await expect(page.getByRole('tab', { name: 'Mixes' })).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 });
});

test('whole at every size, and all the page had is still there', async ({ page }) => {
  await open(page, 1440, 900);
  for (const [w, h] of [[320, 568], [360, 740], [820, 1180], [1024, 768], [1920, 1080]]) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(250);
    const bad = await page.evaluate(() => {
      const out: string[] = []; if (document.documentElement.scrollWidth > innerWidth + 1) out.push('wider than the screen');
      for (const e of document.querySelectorAll<HTMLElement>('.radio-kinds button')) if (e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().height < 44) out.push(`${e.textContent} cut or small`);
      for (const e of document.querySelectorAll<HTMLElement>('.tuner-btn')) { const b = e.getBoundingClientRect(); if (b.width < 44 || b.right > innerWidth) out.push('button small or off'); }
      return out;
    });
    expect(bad, `${w}x${h}`).toEqual([]);
  }
  await expect(page.locator('.radio-find')).toBeVisible();
  for (const n of ['Local radio', 'Popular stations', 'Mixes for you', 'Browse all DAB radio']) await expect(page.getByRole('region', { name: n })).toBeAttached();
});
