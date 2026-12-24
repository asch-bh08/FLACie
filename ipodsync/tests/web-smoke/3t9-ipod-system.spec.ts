import { test, expect, Page } from '@playwright/test';
import { signIn } from './sharp-helpers';
import { down, openRow, toRow } from './ipod-helpers';

// Each iPod runs the system it really had (3t9, 23 Dec): the black-and-white one drawn in whole pixels of a 160x128 screen, the 2005 colour one with
// full-width lists, the 2007 one with half menus and a cover beside them; the words of a song as a plain page of text.
const open = async (page: Page, model: string) => {
  await page.evaluate((m) => localStorage.setItem('flacie.ipod', JSON.stringify({ model: m, look: 1, scene: 0 })), model);
  await page.goto('/retro'); await expect(page.getByTestId('ipod')).toHaveAttribute('data-model', model, { timeout: 20_000 });
  await expect(page.getByTestId('ipod-list')).toBeVisible({ timeout: 20_000 }); await page.getByTestId('ipod-keys').focus();
};
/** A part of the screen in the screen's own pixels. */
const at = (page: Page, sel: string) => page.evaluate((q) => {
  const s = document.querySelector('.lcd-in') as HTMLElement, e = document.querySelector(q)!, a = s.getBoundingClientRect(), b = e.getBoundingClientRect(), k = a.width / s.offsetWidth, l = a.height / s.offsetHeight;
  return { x: +((b.left - a.left) / k).toFixed(1), y: +((b.top - a.top) / l).toFixed(1), w: +(b.width / k).toFixed(1), h: +(b.height / l).toFixed(1) };
}, sel);
const words = async (page: Page) => { const ly = page.getByTestId('ipod-lyrics'); await expect(async () => { if (!(await ly.count())) { await page.keyboard.press('Enter'); await page.waitForTimeout(200); } expect(await ly.count()).toBe(1); }).toPass({ timeout: 40_000 }); return ly; };

test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1366, height: 768 }); await signIn(page); });

test('the black-and-white system: a 20 px title bar and six rows of 18, an outlined scroll bar, the backlight', async ({ page }) => {
  await open(page, 'ipod4');
  expect(await at(page, '.lcd-hdr')).toEqual({ x: 0, y: 0, w: 160, h: 20 });
  expect(await at(page, '[data-testid=ipod-row].sel')).toEqual({ x: 0, y: 20, w: 160, h: 18 });
  const lit = await page.locator('.lcd-in').evaluate((e) => getComputedStyle(e).backgroundColor);
  await openRow(page, 'Backlight');
  await expect.poll(() => page.locator('.lcd-in').evaluate((e) => getComputedStyle(e).backgroundColor)).not.toBe(lit);
  await page.keyboard.press('Enter'); await expect.poll(() => page.locator('.lcd-in').evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(lit);
  await openRow(page, 'Music', 'Songs');
  expect(await page.getByTestId('ipod-row').count()).toBe(6);
  expect(await at(page, '.lcd-scroll')).toEqual({ x: 153, y: 20, w: 7, h: 108 });
  // the song that plays: "1 of 12", three centred lines, the bar and the times, all on the screen and none on another; it is marked in the list
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await expect(page.getByTestId('ipod-np')).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press('Space'); await expect(page.getByTestId('ipod-time')).toBeVisible({ timeout: 10_000 });
  const rows = []; for (const q of ['.mnp-line', '[data-testid=ipod-np-title]', '.lnp-meta span', '.lnp-album', '.mnp-bar', '.mnp-times']) rows.push(await at(page, q));
  for (let i = 0; i < rows.length; i++) { expect(rows[i].x).toBeGreaterThanOrEqual(0); expect(rows[i].x + rows[i].w).toBeLessThanOrEqual(160); expect(rows[i].y + rows[i].h).toBeLessThanOrEqual(128); if (i) expect(rows[i].y, String(i)).toBeGreaterThanOrEqual(rows[i - 1].y + rows[i - 1].h - 0.2); }
  await page.keyboard.press('Escape'); await expect(page.getByTestId('ipod-row-playing')).toHaveCount(1);
  // left alone, the stars give the wheel back to the volume
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await openRow(page, 'Now Playing');
  await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); await expect(page.getByTestId('ipod-rating')).toBeVisible();
  await expect(page.getByTestId('ipod-rating')).toHaveCount(0, { timeout: 8_000 });
  await page.keyboard.press('ArrowUp'); await expect(page.getByTestId('ipod-volume')).toBeVisible();
});

test('the colour systems: full-width lists in 2005; half menus, two-line albums in 2007', async ({ page }) => {
  await open(page, 'video5');
  await openRow(page, 'Music', 'Albums'); expect((await at(page, '[data-testid=ipod-list]')).w).toBeGreaterThan(300); await expect(page.locator('.ipod-lcd img')).toHaveCount(0);
  await open(page, 'classic6');
  expect((await at(page, '[data-testid=ipod-list]')).w).toBe(160); expect(await at(page, '[data-testid=ipod-pane]')).toEqual({ x: 160, y: 0, w: 160, h: 240 });
  await openRow(page, 'Music', 'Albums');
  expect((await at(page, '[data-testid=ipod-row].sel')).h).toBe(43); await expect(page.getByTestId('ipod-row')).toHaveCount(5);
  await toRow(page, (await page.locator('.lcd-two .lcd-label').nth(3).textContent())!.trim()); const li = await at(page, '[data-testid=ipod-row].sel'); expect(li.y + li.h).toBeLessThanOrEqual(240);
});

test('the small screens: 176x132 for the first nanos, 138x110 for the minis, whole rows to the last pixel', async ({ page }) => {
  for (const [model, w, h, head, row, n] of [['nano1', 176, 132, 18, 19, 6], ['mini2', 138, 110, 20, 18, 5]] as const) {   // (a list longer than the screen ends where its scroll bar begins)
    await open(page, model); await openRow(page, 'Music', 'Songs');
    expect(await page.locator('.lcd-in').evaluate((e: HTMLElement) => [e.offsetWidth, e.offsetHeight])).toEqual([w, h]);
    expect(await at(page, '[data-testid=ipod-row].sel')).toEqual({ x: 0, y: head, w: w - 8, h: row }); expect(await page.getByTestId('ipod-row').count()).toBe(n); expect(head + n * row).toBe(h);
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await expect(page.getByTestId('ipod-np')).toBeVisible({ timeout: 20_000 }); await page.keyboard.press('Space');
    await expect(page.getByTestId('ipod-time')).toBeVisible({ timeout: 10_000 }); const t = await at(page, '[data-testid=ipod-time] > :last-child'); expect(t.y + t.h).toBeLessThanOrEqual(h); expect(t.y).toBeGreaterThan((await at(page, '.lnp-album')).y + 8);
  }
});

test('the upright nanos: a menu with covers under it, the cover as wide as the screen while playing', async ({ page }) => {
  for (const [model, h, rows, top] of [['nano4', 320, 7, 20], ['nano5', 376, 8, 80]] as const) {
    await open(page, model); expect(await page.getByTestId('ipod-row').count()).toBe(rows);
    const strip = await at(page, '[data-testid=ipod-pane]'); expect(strip.w).toBe(240); expect(strip.y + strip.h).toBe(h); expect(strip.h).toBeGreaterThanOrEqual(80);
    await openRow(page, 'Music', 'Songs'); await expect(page.getByTestId('ipod-pane')).toHaveCount(0);
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await expect(page.getByTestId('ipod-np')).toBeVisible({ timeout: 20_000 }); await page.keyboard.press('Space');
    expect(await at(page, '.tnp-art')).toEqual({ x: 0, y: top, w: 240, h: 240 });
    await expect(page.getByTestId('ipod-time')).toBeVisible({ timeout: 10_000 }); const [a, bar, b] = [await at(page, '.tnp-hud em:first-child'), await at(page, '.tnp-hud .lnp-bar'), await at(page, '.tnp-hud em:last-child')];
    expect(a.x + a.w).toBeLessThanOrEqual(bar.x); expect(bar.x + bar.w).toBeLessThanOrEqual(b.x); expect(b.x + b.w).toBeLessThanOrEqual(240);   // (the bar between its two times)
  }
});

test('the middle button held: a small menu from 2007 on, straight to On-The-Go before it', async ({ page }) => {
  const hold = async () => { const b = (await page.getByTestId('ipod-center').boundingBox())!; await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(900); await page.mouse.up(); };
  await open(page, 'classic6'); await openRow(page, 'Music', 'Songs'); const song = await down(page);
  await hold(); await expect(page.getByTestId('ipod-held')).toBeVisible(); await expect(page.getByTestId('ipod-held-row')).toHaveText(['Browse Album', 'Browse Artist', 'Add to On-The-Go', 'Cancel']);
  await page.keyboard.press('Escape'); await expect(page.getByTestId('ipod-held')).toHaveCount(0); await expect(page.getByTestId('ipod-title')).toHaveText('Songs');   // MENU only puts it away
  await hold(); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await expect(page.getByTestId('ipod-held')).toHaveCount(0);
  await open(page, 'ipod4'); await openRow(page, 'Music', 'Songs'); await down(page); const other = await down(page);
  await hold(); await expect(page.getByTestId('ipod-held')).toHaveCount(0); await expect(page.getByTestId('ipod-np')).toHaveCount(0);
  await page.keyboard.press('Escape'); await openRow(page, 'Playlists', 'On-The-Go'); await expect(page.locator('[data-testid=ipod-row] .lcd-label')).toHaveText(['Shuffle', song, other]);
});

for (const model of ['ipod4', 'video5', 'classic6', 'nano4']) {
  test(`${model}: the words are plain text: no fade, no shadow, no layer over them, and the wheel moves them`, async ({ page }) => {
    await open(page, model); await openRow(page, 'Shuffle Songs'); await expect(page.getByTestId('ipod-np')).toBeVisible({ timeout: 20_000 }); await page.waitForTimeout(1200); await page.keyboard.press('Space');
    const ly = await words(page);
    const look = await ly.evaluate((e) => [e, ...e.querySelectorAll('*')].map((x) => { const c = getComputedStyle(x); return [c.maskImage, c.filter, c.textShadow, c.opacity, c.borderRadius].join(' '); }));
    expect([...new Set(look)]).toEqual(['none none none 1 0px']);
    const first = await ly.locator('p').first().textContent(); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
    if (await page.locator('.lcd-scroll').count()) await expect(ly.locator('p').first()).not.toHaveText(first!);
  });
}

// What fresh eyes found (24 Dec): MENU held on a black-and-white one is its backlight, as theirs was; the row the wheel stands on is said to a screen reader;
// the model can be picked with the keyboard alone, and a closed panel takes no focus.
test('held MENU is the backlight on a black-and-white iPod, the chosen row is said, the panel works by keyboard', async ({ page }) => {
  await open(page, 'ipod4'); const lcd = page.getByTestId('ipod-lcd'), said = page.locator('[data-testid=ipod-keys] > .ipod-sr');
  const hold = async () => { const b = (await page.getByTestId('ipod-menu').boundingBox())!; await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(1100); await page.mouse.up(); };
  await openRow(page, 'Extras'); const lit = !/unlit/.test((await lcd.getAttribute('class'))!);
  await hold(); await (lit ? expect(lcd).toHaveClass(/unlit/) : expect(lcd).not.toHaveClass(/unlit/)); await expect(page.getByTestId('ipod-title')).toHaveText('Extras');
  await hold(); await (lit ? expect(lcd).not.toHaveClass(/unlit/) : expect(lcd).toHaveClass(/unlit/));
  await page.getByTestId('ipod-keys').focus(); await expect(said).toHaveText('Clock'); await page.keyboard.press('ArrowDown'); await expect(said).toHaveText(/^Sleep Timer/);
  await expect(page.locator('[data-testid=ipod-row][aria-selected=true]')).toHaveText('Sleep Timer');
  const panel = page.getByTestId('ipod-panel'), gear = page.getByTestId('ipod-gear');
  if (await panel.evaluate((e) => e.classList.contains('open'))) await gear.click();
  await expect(panel).toHaveJSProperty('inert', true); await gear.focus(); await page.keyboard.press('Enter'); await expect(panel).toHaveJSProperty('inert', false);
  await panel.locator('[data-model=ipod3]').focus(); await page.keyboard.press('Enter'); await expect(page.getByTestId('ipod')).toHaveAttribute('data-model', 'ipod3');
});

test('a long name on the tall nanos scrolls, as on the others', async ({ page }) => {
  await open(page, 'nano4'); await openRow(page, 'Music', 'Songs'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
  const name = page.getByTestId('ipod-np-title'); await expect(name).toBeVisible({ timeout: 20_000 }); await page.keyboard.press('Space');
  await name.evaluate((e) => { e.textContent = 'A Remarkably Long Song Title That Never Fits On An iPod Screen'; });
  await expect(name).toHaveAttribute('data-mq', /.*/, { timeout: 5_000 });
});
