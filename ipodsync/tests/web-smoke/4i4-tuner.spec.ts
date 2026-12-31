import { test, expect, type Page } from '@playwright/test';
import { setupDone } from './setup-done';

// The Radio page and what plays there (4i4; the dial itself is 4w1-radio-dial.spec.ts, Home's half circle 4v0-radio-home.spec.ts). The stations are mock-jellyfin.mjs's.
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
/** Up next from the page with the cover: a tab on a PC, the line over the buttons on a phone (there once the first-run tip is gone). */
async function upNext(page: Page) {
  const ok = page.locator('.ls-tip:visible button'); await page.waitForTimeout(500); if (await ok.count()) await ok.click();
  await page.locator('.ls-stage > .ls-peek:visible').or(page.getByRole('tab', { name: 'Up next' })).first().click();
}
/** The names on the dial once the lists are in (they come one after the other). */
async function names(page: Page) {
  let was = ''; await expect.poll(async () => { const n = (await page.locator('.tuner-name').allTextContents()).join('|'), same = n === was; was = n; return same && n.split('|').length > 2; }, { timeout: 20_000, intervals: [700] }).toBe(true);
  return was.split('|');
}
const now = (page: Page) => page.locator('.tuner-now');

// 4s2 (27 Dec): the dial stands at the top of Up next, on every size, and the cover's page has none
test('the dial is in Up next and not on the page with the cover', async ({ page }) => {
  await open(page, 390, 844); await page.goto('/radio'); await names(page);
  await page.locator('.tuner-stop').filter({ hasText: 'Lab FM London' }).first().click(); await expect(now(page)).toContainText('ON AIR', { timeout: 15_000 });
  await page.locator('.player .bar-song').click(); await expect(page.locator('.ls-cover')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('np-tuner')).toBeHidden();
  await upNext(page); const dial = page.getByTestId('np-tuner'); await expect(dial).toBeVisible({ timeout: 10_000 });
  const bad: string[] = [];
  for (const [w, h] of [[390, 844], [344, 882], [820, 1180], [320, 568], [1440, 900]] as const) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(700); const b = await dial.boundingBox();
    await page.screenshot({ path: test.info().outputPath(`dial-${w}x${h}.png`) });
    if (!b || b.x < 0 || b.x + b.width > w + 1 || b.width < 240 || b.height < 90) bad.push(`${w}x${h}: ${JSON.stringify(b)}`);
  }
  expect(bad).toEqual([]);
});

// 4s9 (27 Dec): ON AIR is the quality's label, with the red circle where Jellyfin's mark stands, and no line of its own under the cover
test('Now Playing on a station: ON AIR in the label row, a red circle beside it, whole on every size', async ({ page }) => {
  await open(page, 390, 844); await names(page);
  await page.locator('.tuner-stop').filter({ hasText: 'Lab FM London' }).first().click(); await expect(now(page)).toContainText('ON AIR', { timeout: 15_000 });
  await page.locator('.player .bar-song').click(); const tag = page.locator('.np-onair-chips .np-air'), dot = tag.locator('i');
  await expect(tag).toContainText(/^on air/i, { timeout: 15_000 }); await expect(page.locator('.np-live-time')).toHaveCount(0); await expect(page.locator('.ls-cover')).not.toContainText(/live|on air/i);   // said once: nothing on the cover
  expect(await tag.evaluate((e) => getComputedStyle(e).backgroundColor), 'always red (4t3)').toBe('rgb(229, 72, 77)'); await expect(page.locator('.np-live-top')).toContainText('Lab FM London'); await expect(page.locator('.ls-names .np-live-line')).toHaveCount(0);
  for (const [w, h] of [[320, 568], [390, 844], [820, 1180], [1440, 900]]) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(600); await page.screenshot({ path: test.info().outputPath(`air-${w}.png`) });
    await expect(dot).toBeVisible(); const a = (await tag.boundingBox())!, top = (await page.locator('.np-live-top').boundingBox())!; expect(a.x + a.width, `${w}`).toBeLessThanOrEqual(w); expect(top.x).toBeGreaterThanOrEqual(0); expect(top.x + top.width).toBeLessThanOrEqual(w);
    // a PC: in the top buttons' row; a phone or a tablet upright: the view switch is there (4u9), so the name has the whole line under it and is never squeezed
    const close = (await page.getByRole('button', { name: 'Close Now Playing' }).boundingBox())!, view = (await page.getByTestId('np-view').boundingBox())!, mid = top.y + top.height / 2, cover = (await page.locator('.np .ls-cover').boundingBox())!;
    if (w === 1440) { expect(mid, `${w}: in the buttons' row`).toBeGreaterThan(close.y); expect(mid).toBeLessThan(close.y + close.height); expect(top.x).toBeGreaterThanOrEqual(close.x + close.width); expect(top.x + top.width).toBeLessThanOrEqual(view.x + 1); }
    else { expect(top.y, `${w}: under the buttons`).toBeGreaterThanOrEqual(close.y + close.height - 1); expect(top.y + top.height, `${w}: over the cover`).toBeLessThanOrEqual(cover.y + 1); expect(await page.locator('.np-live-top').evaluate((e) => e.scrollWidth - e.clientWidth), `${w}: whole`).toBeLessThanOrEqual(1); }
    const slide = page.locator('.np-live-mq .mq-in'); await expect(slide).toHaveCount(0);
  }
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

// 25 Dec: over a station's adverts one of your own songs plays; the page and Home's strip forgot the station then, and Stop and Save went away
test('a song over the adverts: Radio and Home still say the station', async ({ page }) => {
  test.setTimeout(180_000);   // (the station's own minutes: 45 seconds of adverts in every 90)
  await open(page, 390, 844); await names(page);
  await page.locator('.tuner-stop').filter({ hasText: 'Lab Break UK' }).first().click();
  await expect(now(page)).toContainText(/AD BREAK|MUSIC’S BACK/, { timeout: 100_000 });
  await expect(now(page).locator('b')).toHaveText('Lab Break UK'); await expect(page.locator('.tuner-stop.on .tuner-name')).toHaveText('Lab Break UK');
  await expect(now(page).getByRole('button', { name: /your stations$/ })).toBeVisible(); await expect(now(page).getByRole('button', { name: 'Stop' })).toBeVisible();
  await page.screenshot({ path: 'test-results/shots/4i4-break-radio.png' });
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Home' }).click(); await setupDone(page);
  await page.locator('.home-tri').getByRole('tab', { name: 'Radio' }).click();
  await expect(page.locator('.htri-radio .htri-sel-text .htri-title')).toHaveText('Lab Break UK', { timeout: 20_000 });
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
  for (const [w, h] of [[320, 568], [360, 740], [768, 1024], [820, 1180], [844, 390], [884, 1104], [1024, 768], [1920, 1080]]) {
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

test('the player bar says ON AIR on every page, whole on the smallest phone', async ({ page }) => {
  await open(page, 390, 844); const dial = await names(page);
  await page.locator('.tuner-stop').nth(1).click(); await expect(now(page)).toContainText('ON AIR', { timeout: 15_000 });
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Library' }).click(); await expect(page.locator('.dab')).toHaveCount(0); const bar = page.locator('.player .bar-live'); await expect(bar).toContainText('ON AIR', { timeout: 20_000 }); await expect(page.locator('.player')).toContainText(dial[1]);
  for (const w of [320, 390]) { await page.setViewportSize({ width: w, height: 640 }); await page.waitForTimeout(250); const b = (await bar.boundingBox())!; expect(b.x >= 0 && b.x + b.width <= w && b.height < 24, `${w}: ${JSON.stringify(b)}`).toBe(true); }
  // on a wide window the line stood through "ON AIR", and Shuffle and Repeat looked usable though a station picks the order (4l0, 26 Dec)
  await page.setViewportSize({ width: 1440, height: 900 }); const word = page.locator('.player .bar-live-l'), line = page.locator('.player .bar-live-seek input'); await expect(line).toBeVisible();
  const [a, l] = [(await word.evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().right; })), (await line.boundingBox())!.x]; expect(l, `the line begins at ${l}, the word ends at ${a}`).toBeGreaterThanOrEqual(a);
  for (const n of [/^Shuffle/, /^Repeat/]) await expect(page.locator('.player .bar-controls').getByRole('button', { name: n })).toBeDisabled();
});

test.describe('the station list is away', () => {
  test.use({ locale: 'fr-FR', timezoneId: 'Europe/Paris' });   // (a country no other test asks for: a list that came once is kept a day)
  test.afterEach(async ({ request }) => { await request.get(`${MOCK}/__radio/down?on=0`); });
  test('the dial says so, Try again brings the stations, and Mixes work meanwhile', async ({ page, request }) => {
    await request.get(`${MOCK}/__radio/down?on=1`);
    await page.setViewportSize({ width: 390, height: 844 }); await page.goto('/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw'); await page.locator('#jf-form button[type="submit"]').click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.goto('/radio');
    // (stations played or saved before still stand on the dial then, as they should; with none the dial itself says it: the same button)
    const none = page.locator('.radio-none').filter({ hasText: "didn't answer" }), again = page.getByRole('button', { name: 'Try again' }).first(); await expect(none).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('.tuner-empty', { hasText: 'Finding' })).toHaveCount(0); await expect(page.locator('.tuner-stop, .tuner-empty').first()).toBeVisible();
    await page.getByRole('tab', { name: 'Mixes' }).click(); await expect(page.locator('.tuner-stop').first()).toBeVisible({ timeout: 15_000 });
    await page.getByRole('tab', { name: 'DAB radio' }).click();
    // still away: asked again and refused again, and only then is the list back (it came back while that second question was on its way, and there was nothing left to press)
    const refused = async () => (await (await request.get(`${MOCK}/__radio/down?on=1`)).json()).refused as number; const first = await refused(); await again.click(); await expect.poll(refused).toBeGreaterThan(first);
    let was = -1; await expect.poll(async () => { const n = await refused(), same = n === was; was = n; return same; }, { intervals: [600] }).toBe(true); await expect(none).toBeVisible({ timeout: 15_000 });
    await request.get(`${MOCK}/__radio/down?on=0`); await again.click(); await expect(none).toHaveCount(0, { timeout: 15_000 });
    await expect(page.locator('.tuner-stop').filter({ hasText: 'Lab Paris Jazz' })).toBeAttached({ timeout: 15_000 });
  });
});

test.describe('very long names', () => {
  test.use({ locale: 'nl-NL', timezoneId: 'Europe/Amsterdam' });
  test('stay inside the dial, Home and the bar, and the dial is there within a moment', async ({ page }) => {
    await open(page, 320, 568); const t0 = Date.now(); await page.goto('/radio'); await expect(page.locator('.tuner-stop').first()).toBeVisible(); console.log('dial after', Date.now() - t0, 'ms');
    await names(page); await page.locator('.tuner-stop').filter({ hasText: 'Oberammergau' }).first().click(); await expect(now(page)).toContainText('ON AIR', { timeout: 15_000 });
    const out = (css: string) => page.evaluate((q) => { const o: string[] = []; if (document.documentElement.scrollWidth > innerWidth + 1) o.push('the page is wider than the screen');
      for (const b of document.querySelectorAll<HTMLElement>(q)) { const m = b.getBoundingClientRect(); if (!m.width) continue; if (m.left < -1 || m.right > innerWidth + 1) o.push(`${b.className} leaves the screen`);
        const keys = [...b.querySelectorAll('button, a')].map((x) => x.getBoundingClientRect()).filter((r) => r.width > 2); for (const r of keys) if (r.right > m.right + 1 || r.width < 40) o.push(`a button in ${b.className} is pushed out or squeezed (${Math.round(r.width)})`); } return o; }, css);
    for (const [w, h] of [[320, 568], [390, 844], [1440, 900]]) { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(300); await expect.poll(() => out('.tuner-now, .player'), { message: `Radio ${w} (asked again: the bar moves a little for its own swipe tip)` }).toEqual([]); await page.screenshot({ path: `test-results/4i4-long-${w}.png` }); }
    await page.goto('/'); await setupDone(page); await page.locator('.home-tri').getByRole('tab', { name: 'Radio' }).click(); await expect(page.locator('.htri-radio .htri-sel-text .htri-title')).toContainText('Oberammergau', { timeout: 20_000 });
    for (const [w, h] of [[320, 568], [390, 844], [1440, 900]]) { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(600); await expect.poll(() => out('.htri-radio .htri-list-bar, .player'), { message: `Home ${w}` }).toEqual([]); await page.screenshot({ path: `test-results/4i4-long-home-${w}.png` }); }
  });
});

// 25 Dec: the dial waited for the connection, the browser's time zone and the list, 200 to 500 ms on a phone; seen once, it is in the first answer
test('the dial is in the page from its first answer', async ({ page }) => {
  await open(page, 390, 844); const dial = await names(page); await page.waitForTimeout(500);
  const html = await (await page.request.get('/radio')).text(); expect(html).toContain('class="dab '); expect(html).not.toContain('Finding stations');
  for (const n of dial.slice(0, 3)) expect(html).toContain(n);
  await page.goto('/radio'); await expect(page.locator('html')).toHaveAttribute('data-live', '', { timeout: 20_000 }); expect(await names(page), 'and nothing on it moves when the page is live').toEqual(dial);
});

