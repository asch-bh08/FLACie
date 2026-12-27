import { test, expect, type Page } from '@playwright/test';
import { setupDone } from './setup-done';
import { menuUp } from './menu-up';

// The sweep (docs/audit-sweep-list-2026-12-19.md, section 1, rows S10-S16): features that only a screen shows, and that no test looked at on the
// screen before. Each test looks at the page itself (what is on it, where, and how it moves), not at the app's own flags.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
// (outside test-results, which each run empties)
const SHOTS = process.env.SWEEP_SHOTS || 'test-results/shots';
test.use({ locale: 'en-GB' });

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
  await page.evaluate(() => { localStorage.setItem('flacie.barSwipeHint', '1'); });
}
async function playSong(page: Page) {
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await expect(page.locator('.player')).toHaveCount(1, { timeout: 20_000 });
}
async function playStation(page: Page, name: string) {
  await page.goto('/radio');
  const live = page.getByRole('list', { name: 'DAB stations' });
  await expect(live).toBeVisible({ timeout: 20_000 });
  await live.getByRole('button', { name: `Play ${name}` }).click();
  await expect(page.locator('section.player')).toBeVisible({ timeout: 20_000 });
}

// S10 (queue 1t9): on live radio, More's Add to playlist puts in the SONG on air (the playlist is picked, or a new one named), never the station
test('S10: on live radio, Add to playlist puts in the song on air, not the station', async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await playStation(page, 'Lab Sync UK');
  // (the station names "Hires Lab - Lab 1" for minutes)
  await expect(page.locator('.player .bar-text b')).toHaveText('Lab 1', { timeout: 30_000 });
  await page.getByRole('button', { name: 'Open Now Playing' }).first().click();
  await expect(page.locator('.ls-names h2')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'More options' }).first().click();
  const menu = page.locator('.np-more .song-sheet:not(.m-ghost)');
  await expect(menu).toBeVisible();
  await menuUp(page);
  await menu.getByRole('menuitem', { name: 'Add to playlist' }).click();
  // the choice: a new playlist by name, or one of the account's own
  const name = 'Sweep S10 ' + Date.now().toString(36);
  await menu.getByRole('textbox', { name: 'New playlist name' }).fill(name);
  await page.waitForTimeout(400);
  await page.screenshot({ path: SHOTS + '/s10-radio-add-to-playlist.png' });
  await menu.getByRole('button', { name: 'Create' }).click();
  await page.getByRole('button', { name: 'Close Now Playing' }).click().catch(() => { });
  // (closed at the first press, though its menu went only a moment before: it stayed open)
  await expect(page.locator('.ls-names h2')).toHaveCount(0, { timeout: 5_000 });
  await page.waitForTimeout(300);
  await page.goto('/playlists');
  await page.getByText(name, { exact: true }).first().click();
  const rows = page.locator('.tracks').first().locator('.track');
  await expect(rows).toHaveCount(1, { timeout: 20_000 });
  await expect(rows.first()).toContainText('Lab 1');
  await expect(rows.first()).not.toContainText('Lab Sync UK');
  await page.screenshot({ path: SHOTS + '/s10-the-playlist.png' });
});

// S11 (queue 2a8): left during one of your songs over a station's adverts, Home's Carry on is the STATION again, and Play plays it
test('S11: left during the song over an ad break, Carry on on Home is the station', async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await playStation(page, 'Lab Break UK');
  await expect(page.locator('.player .bar-text .ad-break')).toContainText('Ad break', { timeout: 60_000 });
  // one of the library's songs is on over the adverts: the bar names it, not the station
  await expect(page.locator('.player .bar-text b')).not.toHaveText('Lab Break UK');
  const song = (await page.locator('.player .bar-text b').textContent())!.trim();
  await page.screenshot({ path: SHOTS + '/s11-ad-break-song.png' });
  // gone, and back later
  await page.goto('about:blank'); await page.waitForTimeout(800);
  await page.goto('/');
  const mid = page.locator('.htri-mid');
  await expect(page.locator('.htri-title')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.htri-title')).toContainText('Lab Break UK');
  await expect(page.locator('.htri-title')).not.toContainText(song);
  await mid.screenshot({ path: SHOTS + '/s11-carry-on-station.png' });
  await page.locator('.htri-acts > .primary:visible').click();
  // (its adverts can still be on, or on again: then a song of yours is over them at once, and the bar says Ad break: 27 Dec)
  await expect(page.locator('.player .bar-live, .player .bar-text .ad-break').first()).toBeVisible({ timeout: 20_000 });
});

// S12 (queue 1x5): Now Playing on the radio opens with the song's name already there: the station's name never shows first and then swaps
test('S12: radio Now Playing opens on the song, with no flash of the station', async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await playStation(page, 'Lab Sync UK');
  await expect(page.locator('.player .bar-text b')).toHaveText('Lab 1', { timeout: 30_000 });
  // every name the big title shows, and whether the song's own cover is over the station's, from the very first picture of Now Playing
  await page.evaluate(() => {
    const w = window as any; w.seen = [];
    const look = () => { const h = document.querySelector('.np .ls-names h2'); if (!h) return; const t = h.textContent!.trim(); const st = !!document.querySelector('.np .ls-cover .np-onair');
      const last = w.seen.at(-1); if (!last || last[0] !== t || last[1] !== st) w.seen.push([t, st]); };
    new MutationObserver(look).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  await page.getByRole('button', { name: 'Open Now Playing' }).first().click();
  await expect(page.locator('.np .ls-names h2')).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: SHOTS + '/s12-radio-np-open.png' });
  const seen: [string, boolean][] = await page.evaluate(() => (window as any).seen);
  // the song's name from the first picture, and the cover as it is then for good (the stand-in's songs have no pictures: the station's stays)
  expect(seen[0][0]).toBe('Lab 1');
  expect(seen.map(([t]) => t)).toEqual(['Lab 1']);
  expect(new Set(seen.map(([, st]) => st)).size).toBe(1);
});

// S13 (queue 1z4): on the radio the player bar is the same bar as for a song: the same height, a cover, the name on one line
for (const [w, h] of [[390, 844], [1440, 900]] as const) {
  test(`S13: the player bar on radio looks like the bar for a song (${w})`, async ({ page }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    // the cover grows in when it changes, and a station's comes a moment after its name: measured by its place in the page, not as drawn mid-way (51 of 52 px)
    const measure = () => page.evaluate(() => {
      const bar = document.querySelector('.player .bar')!.getBoundingClientRect();
      const el = document.querySelector<HTMLElement>('.player .bar-song .cover, .player .bar-song img, .player .bar-song [class*=cover]');
      const cover = el && { width: el.offsetWidth, height: el.offsetHeight };
      const b = document.querySelector('.player .bar-text b') as HTMLElement; const lh = parseFloat(getComputedStyle(b).lineHeight) || parseFloat(getComputedStyle(b).fontSize) * 1.3;
      const small = document.querySelector('.player .bar-text small') as HTMLElement; const slh = parseFloat(getComputedStyle(small).lineHeight) || parseFloat(getComputedStyle(small).fontSize) * 1.3;
      return { h: Math.round(bar.height), cw: Math.round(cover?.width ?? 0), ch: Math.round(cover?.height ?? 0), bLines: Math.round(b.getBoundingClientRect().height / lh), sLines: Math.round(small.getBoundingClientRect().height / slh),
        dots: /…|\.\.\./.test(b.textContent! + small.textContent!) };
    });
    await playSong(page);
    await page.waitForTimeout(1200);
    const song = await measure();
    await playStation(page, 'Lab Sync UK');
    await expect(page.locator('.player .bar-text b')).toHaveText('Lab 1', { timeout: 30_000 });
    await page.waitForTimeout(1200);
    const radio = await measure();
    await page.locator('.player').screenshot({ path: `${SHOTS}/s13-radio-bar-${w}.png` });
    console.log('S13', w, JSON.stringify({ song, radio }));
    expect(Math.abs(radio.h - song.h)).toBeLessThanOrEqual(2);
    expect(radio.cw).toBeGreaterThan(30); expect(radio.cw).toBe(song.cw); expect(radio.ch).toBe(song.ch);
    expect(radio.bLines).toBe(1); expect(radio.sLines).toBe(1);
    expect(radio.dots).toBe(false);
    await expect(page.locator('.player .bar-live').first()).toBeVisible();
  });
}

// S14 (queue 2c6): invite someone to a JAM (not only a live station): the tester starts a Jam, invites the listener from the Jam page; the listener's
// open page gets the notice, and Join puts them in the same Jam (both pages list both people). The mock's Jams are switched on for this test only.
test('S14: invite someone to a Jam: the list, Sent, their notice, Join, both in the Jam', async ({ browser, request }) => {
  test.setTimeout(240_000);
  await request.get(`${MOCK}/__jam?on=1`);
  try {
    const signInAs = async (page: Page, user: string) => {
      await page.goto('/login'); await page.locator('#jf-form summary').click();
      await page.locator('#user').fill(user); await page.locator('#password').fill('pw');
      await page.locator('#jf-form button[type="submit"]').click();
      await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForTimeout(1500);
    };
    const a = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    const b = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    await signInAs(b, 'listener'); await b.goto('/songs');
    await signInAs(a, 'tester');
    // both accounts' sockets to Jellyfin up (a socket refused earlier is tried again after a while)
    await expect.poll(async () => { const j = await (await request.get(`${MOCK}/__jam`)).json(); return (j.sockets.tester ?? 0) > 0 && (j.sockets.listener ?? 0) > 0; }, { timeout: 90_000, intervals: [2000] }).toBe(true);
    await a.goto('/jam');
    await a.getByRole('button', { name: /Start a Jam/ }).click();
    await expect(a.getByRole('list', { name: 'In the Jam' })).toContainText('tester', { timeout: 20_000 });
    await a.getByTestId('invite').click();
    const pop = a.getByRole('dialog', { name: /Invite to / });
    await expect(pop).toBeVisible();
    await expect(pop).toContainText("tester's Jam");
    await pop.getByRole('button', { name: 'Invite listener' }).click();
    await expect(pop.getByRole('button', { name: 'Invite sent to listener' })).toBeVisible();
    await a.waitForTimeout(500); await a.screenshot({ path: SHOTS + '/s14-jam-invite-sent.png' });
    const note = b.getByTestId('invite-notice');
    await expect(note).toBeVisible({ timeout: 10_000 });
    await expect(note).toContainText('tester invited you');
    await expect(note).toContainText('Jam');
    await b.waitForTimeout(700); await b.screenshot({ path: SHOTS + '/s14-jam-notice-390.png' });
    await note.getByRole('button', { name: 'Join' }).click();
    await expect(b).toHaveURL(/\/jam$/);
    await expect(b.getByRole('list', { name: 'In the Jam' })).toContainText('tester', { timeout: 20_000 });
    await expect(b.getByRole('list', { name: 'In the Jam' })).toContainText('listener');
    await expect(a.getByRole('list', { name: 'In the Jam' })).toContainText('listener', { timeout: 20_000 });
    await expect(note).toBeHidden();
    await b.waitForTimeout(1500); await b.screenshot({ path: SHOTS + '/s14-jam-joined-390.png' });
    await a.getByRole('button', { name: 'Leave the Jam' }).click(); await b.getByRole('button', { name: 'Leave the Jam' }).click().catch(() => { });
  } finally { await request.get(`${MOCK}/__jam?on=0`); }
});

// S15 (queue 2g6): Stop in the chip's hold menu is a FLACie button like Shuffle and Repeat: the same rounded square, not a circle or a plain word
for (const [w, h] of [[320, 700], [1440, 900]] as const) {
  test(`S15: Stop in the hold menu is the same rounded square as Shuffle and Repeat (${w})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await playSong(page);
    await page.locator('.player .bar-tuck-key').focus(); await page.keyboard.press('Enter');
    const chip = page.locator('.top-chip');
    await expect(chip).toBeVisible(); await page.waitForTimeout(800);
    const c = (await chip.boundingBox())!;
    await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2); await page.mouse.down(); await page.waitForTimeout(650); await page.mouse.up();
    const menu = page.getByRole('menu', { name: 'Song menu' });
    await expect(menu).toBeVisible(); await page.waitForTimeout(700);
    const look = async (n: string) => menu.getByRole('menuitem', { name: new RegExp('^' + n) }).evaluate((el) => {
      const r = el.getBoundingClientRect(), s = getComputedStyle(el);
      return { w: Math.round(r.width), h: Math.round(r.height), radius: parseFloat(s.borderTopLeftRadius), bg: s.backgroundColor, border: s.borderTopWidth + ' ' + s.borderTopStyle, icon: Math.round(((el.querySelector('svg, i') as Element | null)?.getBoundingClientRect().width) ?? 0) };
    });
    const [shuffle, repeat, stop] = [await look('Shuffle'), await look('Repeat'), await look('Stop')];
    console.log('S15', w, JSON.stringify({ shuffle, repeat, stop }));
    await menu.screenshot({ path: `${SHOTS}/s15-hold-menu-${w}.png` });
    for (const k of ['w', 'h', 'radius'] as const) { expect(Math.abs(stop[k] - shuffle[k])).toBeLessThanOrEqual(2); expect(Math.abs(repeat[k] - shuffle[k])).toBeLessThanOrEqual(2); }
    expect(stop.radius).toBeGreaterThan(4); expect(stop.radius).toBeLessThan(stop.h / 2 - 2);   // a rounded square, not a circle
    // its own glyph (the filled FLACie stop square), as big as theirs
    expect(stop.icon).toBeGreaterThanOrEqual(12); expect(Math.abs(stop.icon - shuffle.icon)).toBeLessThanOrEqual(6);
    expect(stop.border).toBe(shuffle.border);
    expect(stop.bg).not.toBe('rgba(0, 0, 0, 0)');
  });
}

// S16 (queue 1k5, "…"): the chip pulled down to the foot: the bar comes out under the finger in the middle and
// settles straight down, never from one side. Its place is read on every frame of the drag and of the settle after letting go.
for (const [name, w, h] of [['phone', 390, 844], ['PC', 1440, 900]] as const) {
  test(`S16: the bar comes out of the chip straight down under the finger (${name})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await page.evaluate(() => { localStorage.removeItem('flacie.dock'); });
    await playSong(page);
    await page.waitForTimeout(900);
    await page.locator('.player .bar-tuck-key').focus(); await page.keyboard.press('Enter');
    const chip = page.locator('.top-chip');
    await expect(chip).toBeVisible(); await page.waitForTimeout(800);
    // the bar's middle and top on every frame (once it can be seen)
    await page.evaluate(() => {
      const w = window as any; w.track = []; w.tracking = true;
      const step = () => { const p = document.querySelector('.player') as HTMLElement | null; const bar = p?.querySelector('.bar') as HTMLElement | null;
        if (p && bar) { const r = bar.getBoundingClientRect(), o = parseFloat(getComputedStyle(p).opacity); if (o > 0.25 && r.width > 40) w.track.push([performance.now(), r.left + r.width / 2, r.top, r.width, w.phase ?? 'drag']); }
        if (w.tracking) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
    const c = (await chip.boundingBox())!, x = c.x + c.width / 2, y = c.y + c.height / 2;
    await page.mouse.move(x, y); await page.mouse.down();
    for (let i = 1; i <= 24; i++) { await page.mouse.move(x + (w / 2 - x) * Math.min(1, i / 6), y + h * 0.6 * i / 24); await page.waitForTimeout(30); }
    await page.screenshot({ path: `${SHOTS}/s16-chip-pulled-${name}.png` });
    await page.evaluate(() => { (window as any).phase = 'settle'; });
    await page.mouse.up(); await page.waitForTimeout(1300);
    const track: [number, number, number, number, string][] = await page.evaluate(() => { (window as any).tracking = false; return (window as any).track; });
    await expect(page.locator('.player')).not.toHaveClass(/docked/);
    const end = (await page.locator('.player .bar').boundingBox())!, mid = end.x + end.width / 2;
    const off = track.map(([, cx, top, bw, ph]) => ({ ph, dx: Math.round(cx - mid), top: Math.round(top), bw: Math.round(bw) }));
    console.log('S16', name, 'final middle', Math.round(mid), JSON.stringify(off.filter((_, i) => i % 3 === 0)));
    expect(off.length).toBeGreaterThan(5);
    // in the middle the whole time: never more than a few points to one side of where it ends up
    const side = Math.max(...off.map((o) => Math.abs(o.dx)));
    expect(side).toBeLessThanOrEqual(12);
    // and after letting go it goes on down into its place: no jump back up (only the spring's small bounce at the end, under 24 points)
    const settle = off.filter((o) => o.ph === 'settle');
    for (let i = 1; i < settle.length; i++) expect(settle[i].top).toBeGreaterThanOrEqual(Math.max(...settle.slice(0, i).map((o) => o.top)) - 24);
    expect(settle.at(-1)!.top).toBeGreaterThan(settle[0].top);
  });
}
