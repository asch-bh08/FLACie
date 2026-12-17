import { test, expect, type Page } from '@playwright/test';

// Radio (owner, 12 Dec, queue 0s): themed stations (from the library here: the tests have no outside playlists) and real live stations from the
// directory's stand-in in mock-jellyfin.mjs, the device's country first, genre chips, a station playing through the server.
const MOCK = 'http://127.0.0.1:8196';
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
}

for (const [w, h] of [[1440, 900], [390, 844]] as const) {
  test(`live radio: near you first, genre filter, plays through the server (${w}x${h})`, async ({ page, request }) => {
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await page.goto('/radio');
    const live = page.getByRole('list', { name: 'Live stations' });
    await expect(live).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('.radio-country:not(.radio-area) .dd-val')).toHaveText('United Kingdom');
    const names = () => live.locator('.radio-row-name').allTextContents();
    expect((await names()).filter((n) => n !== 'Lab Ads UK' && n !== 'Lab Break UK' && n !== 'Lab Two Songs UK')).toEqual(['Lab FM London', 'Lab Jazz UK']); // those two: the ad-break tests' stations
    expect(await live.locator('.radio-row-sub').first().textContent()).toContain('United Kingdom');
    // a genre: the near ones first, then the same genre elsewhere (too few here)
    await page.getByRole('radio', { name: 'Jazz' }).click();
    await expect.poll(names, { timeout: 15_000 }).toEqual(['Lab Jazz UK', 'Lab Paris Jazz']);
    await live.getByRole('button', { name: 'Play Lab Paris Jazz' }).click();
    await expect(live.locator('.radio-row.on .radio-row-name')).toHaveText('Lab Paris Jazz', { timeout: 15_000 });
    await expect.poll(async () => (await (await request.get(`${MOCK}/__radio/plays`)).json()).includes('lab-fr-1'), { timeout: 15_000 }).toBe(true);
    // nothing wider than the screen on a phone
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await page.screenshot({ path: `C:/FLACie/docs/screens-b149/web-radio-${w}.png`, fullPage: false });
  });

  test(`a themed station: cover, Play, coming up (${w}x${h})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await page.goto('/radio');
    const tiles = page.getByTestId('radio-stations').locator('.radio-tile');
    await expect(tiles.first()).toBeVisible({ timeout: 20_000 });
    expect(await tiles.count()).toBeGreaterThanOrEqual(4);
    await tiles.first().click();
    await expect(page.locator('.radio-station-head h1')).toBeVisible({ timeout: 30_000 });
    const name = (await page.locator('.radio-station-head h1').textContent())!.trim();
    expect(name).toMatch(/ Radio$/);
    // (owner, 13 Dec: the same song rows as search: heart, +, ⋯; no "In your library" pill)
    expect(await page.locator('.radio-one .tracks .track').count()).toBeGreaterThan(0);
    await expect(page.locator('.radio-one .radio-badge')).toHaveCount(0);
    await expect(page.locator('.radio-one .tracks .track').first().getByRole('button', { name: /more|⋯/i }).first()).toBeVisible();
    await page.locator('.radio-play').click();
    await expect(page.locator('.radio-play')).toContainText('Playing', { timeout: 15_000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await page.screenshot({ path: `C:/FLACie/docs/screens-b149/web-radio-station-${w}.png`, fullPage: false });
  });
}

test('Radio is one tap from the menu', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/');
  await page.locator('.rail-extra').getByRole('link', { name: 'Radio' }).click();
  await expect(page).toHaveURL(/\/radio$/);
});

for (const [w, h] of [[1440, 900], [390, 844]] as const) {
  test(`Home has a Radio row that opens a station (${w}x${h})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await page.goto('/');
    const row = page.locator('section.radio-shelf');
    await expect(row.locator('.radio-tile').first()).toBeAttached({ timeout: 20_000 });
    await page.waitForTimeout(1500);   // (Home's rows settle)
    const tiles = row.locator('.radio-tile');
    expect(await tiles.count()).toBeGreaterThanOrEqual(1);
    await expect(row.getByRole('link', { name: 'See all' })).toHaveAttribute('href', '/radio');
    await tiles.first().click();
    await expect(page.locator('.radio-station-head h1')).toBeVisible({ timeout: 30_000 });
  });
}

// (owner, 13 Dec ~17:45: "why isnt the seach like big cards? and also the near me doenst work and look at the drop down on the country/ region")
test('live radio: search shows big cards, the app own drop-downs, Near me finds the area or says why', async ({ page, context }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/radio');
  await expect(page.getByRole('list', { name: 'Live stations' })).toBeVisible({ timeout: 20_000 });
  // the area list is the app's menu (readable), not the browser's grey one
  await expect(page.locator('.radio-filters select')).toHaveCount(0);
  await page.locator('.radio-area .dd-btn').click();
  const menu = page.getByRole('listbox', { name: 'Area' });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('option', { name: 'London' })).toBeVisible();
  await page.keyboard.press('Escape');
  // a search shows its stations as the same big cards as Popular stations
  await page.getByRole('searchbox', { name: 'Find a station' }).fill('lab');
  const found = page.locator('.radio-found .radio-pop-card');
  await expect(found.first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('list', { name: 'Live stations' })).toHaveCount(0);
  // the results come first under their own heading; local radio steps aside while searching (owner, 13 Dec: "show the search results hierarchy!")
  await expect(page.getByRole('heading', { name: 'Stations for “lab”' })).toBeVisible();
  await expect(page.locator('[aria-label^="Local stations"]')).toHaveCount(0);
  // Near me allowed and in Birmingham: West Midlands
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 52.48, longitude: -1.89 });
  await page.reload();
  await page.getByRole('button', { name: 'Near me' }).click();
  await expect(page.locator('.radio-area .dd-val')).toHaveText('West Midlands', { timeout: 15_000 });
  await expect(page.locator('.radio-near-note')).toHaveCount(0);
  // with no location allowed (Brave on a PC, or blocked) it says why instead of doing nothing
  await context.clearPermissions();
  await page.reload();
  await page.getByRole('button', { name: 'Near me' }).click();
  await expect(page.locator('.radio-near-note')).toContainText(/didn't share where you are/, { timeout: 15_000 });
});

// (owner, 13 Dec ~17:55: "why ugly up next for radio stations and no cover ... when no song title the 'on air now' should be 'kiss dance ...' and
// on air should be next to live radio small")
test('live Now Playing: the station big when no song is named, "On air" small, square station logos in Up next', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/radio');
  const live = page.getByRole('list', { name: 'Live stations' });
  await expect(live).toBeVisible({ timeout: 20_000 });
  await live.getByRole('button', { name: 'Play Lab FM London' }).click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  const h2 = page.locator('.ls-names h2');
  await expect(h2).toBeVisible({ timeout: 15_000 });
  await expect(h2).not.toHaveText('On air now');
  const line = page.locator('.np-live-line');
  // either the song on air (station small on the line) or the station itself big with "On air" small
  const big = (await h2.textContent())!.trim();
  if (big === 'Lab FM London') await expect(line).toContainText('On air');
  else await expect(line).toContainText('Lab FM London');
  const logos = page.locator('.upnext.radio-q .radio-q-logo');
  await expect(logos.first()).toBeVisible();
  for (const b of await logos.evaluateAll(els => els.slice(0, 4).map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })))
    expect(b).toEqual([52, 52]);
  // the LIVE tag stays a small tag, not a bar across the row
  const tag = await page.locator('.upnext.radio-q li.now .bar-live').boundingBox();
  expect(tag!.width).toBeLessThan(80);
});

// the Radio rework (queue 1c9, 13-14 Dec night): one box finds or makes a station; the page reads Popular, Mixes for you, Browse all, in that order
test('Radio rework: one search box, sections in order, a search offers a live station and a mix', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/radio');
  await expect(page.getByRole('list', { name: 'Live stations' })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.radio-page').getByRole('searchbox')).toHaveCount(1);
  const heads = (await page.locator('.radio-page h2').allTextContents()).map((x) => x.trim());
  const at = (h: string) => heads.findIndex((x) => x.startsWith(h));
  expect(at('Local radio')).toBeGreaterThanOrEqual(0);
  expect(at('Local radio')).toBeLessThan(at('Popular'));
  expect(at('Popular')).toBeLessThan(at('Mixes for you'));
  expect(at('Mixes for you')).toBeLessThan(at('Browse all'));
  await expect(page.locator('[aria-label="Popular stations"] .radio-pop-card').first()).toBeVisible();
  await page.locator('.radio-page').getByRole('searchbox').fill('lab');
  await expect(page.locator('.radio-found .radio-pop-card').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('radio-make-result').locator('.radio-tile')).toHaveAttribute('href', '/radio/station/lab');
  await expect(page.getByRole('heading', { name: 'Mixes for you' })).toHaveCount(0);
});

// (owner, 14 Dec: "the radio keeps cutting out": the stall guard tore down a station still filling up, and a reconnect queued then went ahead
// just after the sound had started)
test('live radio plays on without reconnecting', async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => {
    (window as any).__ev = [];
    const t0 = performance.now();
    const orig = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (!(this as any).__hooked) { (this as any).__hooked = 1;
        for (const ev of ['waiting', 'stalled', 'ended', 'error', 'emptied', 'loadstart', 'playing', 'pause', 'abort'])
          this.addEventListener(ev, () => (window as any).__ev.push(Math.round((performance.now() - t0) / 100) / 10 + 's ' + ev + ' ' + (this.src || '').replace(/^.*\/api\//, '')));
      }
      return orig.call(this);
    };
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/radio');
  const live = page.getByRole('list', { name: 'Live stations' });
  await expect(live).toBeVisible({ timeout: 20_000 });
  await live.getByRole('button', { name: 'Play Lab FM London' }).click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await page.waitForTimeout(80_000);
  const ev: string[] = await page.evaluate(() => (window as any).__ev);
  expect(ev.some(e => e.includes(' playing ')), ev.join('\n')).toBe(true);
  expect(ev.filter(e => e.includes(' loadstart ')), ev.join('\n')).toHaveLength(1);
});

// the heart on live radio opens a little menu: the song on air or the station (owner, 14 Dec: "in the fav button add a little menu for fav the
// radio station or the song playing"); the test station names no song, so only the station is offered
test('live radio: the heart favourites the station from a little menu', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/radio');
  const live = page.getByRole('list', { name: 'Live stations' });
  await expect(live).toBeVisible({ timeout: 20_000 });
  await live.getByRole('button', { name: 'Play Lab FM London' }).click();
  const heart = page.locator('.player .live-heart > button').first();
  await expect(heart).toBeVisible({ timeout: 15_000 });
  // one bar for everything (owner, 17 Dec, 1z4: "why as theres 2 nowpalying bars diiffernt?"): the line along the top too, full, and the name said once
  await expect(page.locator('.player .bar-progress')).toBeDisabled();
  await page.locator('.player').screenshot({ path: 'test-results/bar-radio.png' });
  expect((await page.locator('.player .bar-text').innerText()).split('Lab FM London').length - 1).toBe(1);
  await heart.click();
  const menu = page.getByRole('menu', { name: 'Favourite' });
  // it opens by the heart, and the page behind is not blacked out (owner, 17 Dec, 1x4: "ugly black border then black srceen")
  await page.waitForTimeout(600);
  await page.waitForTimeout(400); await page.screenshot({ path: 'test-results/shots/heart.png' });
  const [hb, mb] = [(await heart.boundingBox())!, (await menu.boundingBox())!];
  expect(hb.y - (mb.y + mb.height)).toBeGreaterThan(0); expect(hb.y - (mb.y + mb.height)).toBeLessThan(24); expect(Math.abs(mb.x + mb.width - hb.x - hb.width)).toBeLessThan(40);
  expect(await menu.evaluate((e) => getComputedStyle(e).boxShadow)).not.toMatch(/(1[0-9]{3}|[2-9][0-9]{2,3})(\.\d+)?px/);
  // the test server keeps favourites between runs: start from not saved
  const off = menu.getByRole('menuitem', { name: /Remove the station/ });
  await expect(menu.getByRole('menuitem').first()).toBeVisible();   // drawn first: asked too soon, a station kept from the last run looked not kept
  if (await off.isVisible()) { await off.click(); await expect(heart).not.toHaveClass(/(^|\s)on(\s|$)/); await heart.click(); }
  await expect(menu.getByRole('menuitem', { name: /Favourite this station/ })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: /this song/ })).toHaveCount(0);
  await menu.getByRole('menuitem', { name: /Favourite this station/ }).click();
  await expect(heart).toHaveClass(/(^|\s)on(\s|$)/);
  await page.goto('/radio');
  await expect(page.getByRole('region', { name: 'Your stations' })).toContainText('Lab FM London', { timeout: 20_000 });
});

// a station you've played comes back under Frequently played (owner, 14 Dec: "have a frequently played radios")
test('a played station shows under Frequently played', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/radio');
  const live = page.getByRole('list', { name: 'Live stations' });
  await expect(live).toBeVisible({ timeout: 20_000 });
  await live.getByRole('button', { name: 'Play Lab Jazz UK' }).click();
  await expect(page.locator('.player .live-heart > button').first()).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(3000);
  await page.goto('/radio');
  await expect(page.getByRole('region', { name: 'Frequently played' })).toContainText('Lab Jazz UK', { timeout: 20_000 });
});

// stations in Search, near you only (owner, 14 Dec: "include radios in search" / "dont add united states radio ... unless that country is filtered")
test.describe('radio in Search', () => {
  test.use({ timezoneId: 'Europe/London', locale: 'en-US' });
  test('a search shows matching stations near you', async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page);
    await page.goto('/search?q=Lab');
    const sec = page.getByRole('region', { name: 'Radio stations' });
    await expect(sec).toContainText('Lab FM London', { timeout: 20_000 });
    // right under the top result: the songs go on as they are scrolled, so a station under them could never be reached (owner, 16 Dec)
    await expect(page.locator('.sr-top-pair')).toBeVisible({ timeout: 20_000 });
    expect(await page.locator('.sr-section').evaluateAll((els) => {
      const at = els.findIndex((e) => e.classList.contains('sr-stations'));
      return els.slice(0, at).filter((e) => !e.closest('.sr-top-pair')).length;
    })).toBe(0);
    await page.screenshot({ path: 'test-results/search-stations.png' });
    await sec.getByRole('button', { name: 'Play Lab FM London' }).click();
    await expect(page.locator('.player .live-heart > button').first()).toBeVisible({ timeout: 15_000 });
  });
});

// a station starts with a few seconds banked, so the tunnel's uneven bursts don't make it drop in and out (owner, 14 Dec: "it also still drops in
// and out the audio")
test('live radio starts with a cushion of sound banked', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.addInitScript(() => {
    const w = window as any; w.__firstAhead = -1;
    // the moment the sound comes on (it banks silently first); the player's audio isn't in the page, so the mute switch itself is watched
    const d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'muted')!;
    Object.defineProperty(HTMLMediaElement.prototype, 'muted', {
      get() { return d.get!.call(this); },
      set(v) {
        const a = this as HTMLMediaElement;
        if (a.src.includes('/api/radio/live/')) w.__a = a;
        if (!v && d.get!.call(a) && w.__firstAhead < 0 && a.src.includes('/api/radio/live/')) { const b = a.buffered; w.__firstAhead = b.length ? b.end(b.length - 1) - a.currentTime : 0; }
        d.set!.call(a, v);
      },
    });
  });
  await page.goto('/radio');
  const live = page.getByRole('list', { name: 'Live stations' });
  await expect(live).toBeVisible({ timeout: 20_000 });
  await live.getByRole('button', { name: 'Play Lab FM London' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__firstAhead), { timeout: 50_000 }).toBeGreaterThanOrEqual(1);
  console.log('cushion at the sound coming on: ' + (await page.evaluate(() => (window as any).__firstAhead)).toFixed(2) + ' s');
  // and it is playing, shown as playing
  await expect.poll(() => page.evaluate(() => { const a = (window as any).__a as HTMLAudioElement; return !!a && !a.paused && !a.muted && a.playbackRate === 1; }), { timeout: 10_000 }).toBe(true);
});

// your stations lead Home's Radio row (owner, 14 Dec: "include that into the recommendations shown on the home screen")
test('a played station leads the Radio row on Home', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/radio');
  const live = page.getByRole('list', { name: 'Live stations' });
  await expect(live).toBeVisible({ timeout: 20_000 });
  await live.getByRole('button', { name: 'Play Lab Jazz UK' }).click();
  await page.waitForTimeout(3000);
  await page.goto('/');
  const row = page.locator('section.radio-shelf');
  await expect(row.locator('.radio-tile').first()).toBeAttached({ timeout: 20_000 });
  await page.waitForTimeout(1500);   // (Home's rows settle)
  // first in the row, before the made stations
  await expect(row.locator('.radio-row-tiles > *').first()).toHaveAttribute('aria-label', /^Play Lab /);
  await row.scrollIntoViewIfNeeded();
  await row.screenshot({ path: 'test-results/home-radio-row.png' });
});

// the phone's Frequently played comes from the server (owner, 14 Dec: "have a frequently played radios")
test('the server lists your most played stations for the phone', async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page);
  await page.goto('/radio');
  const live = page.getByRole('list', { name: 'Live stations' });
  await expect(live).toBeVisible({ timeout: 20_000 });
  await live.getByRole('button', { name: 'Play Lab Jazz UK' }).click();
  await page.waitForTimeout(3000);
  const r = await page.request.get('/api/radio/frequent');
  expect(r.status()).toBe(200);
  const list = await r.json();
  expect(list.map((x: any) => x.name)).toContain('Lab Jazz UK');
});

// an ad break (the station names no song for 20 s) is covered with one of the songs it played, from the library, the DJ saying so, and the station
// comes back after it (owner, 14 Dec: "in the ads can we just cut the stream and play a song ... announce the change with dj and then come back")
test('a radio ad break plays one of its songs from the library, then the station again', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/radio');
  const live = page.getByRole('list', { name: 'Live stations' });
  await expect(live).toBeVisible({ timeout: 20_000 });
  await live.getByRole('button', { name: 'Play Lab Ads UK' }).click();
  await expect(page.locator('.toast')).toContainText('Lab Ads UK is on an ad break', { timeout: 150_000 });
  // another of that artist's, never the very song the station has just played (owner, 17 Dec, 1x7: "played the same song back to back")
  const words = page.locator('.player .bar-text');
  await expect(words).not.toContainText('Lab Ads UK', { timeout: 15_000 });
  await expect(words).toContainText('Aurora Vale'); await expect(words.locator('b')).not.toHaveText('Velvet 1');
  await expect.poll(async () => (await page.request.get('/api/radio/frequent')).status()).toBe(200);
});

// the station is not come back to while its adverts are on, and then its next song is heard from its start (owner, 17 Dec, 1x7: "it also came back when the
// ad was still playing then played another sogn then came back to halfway through a real song")
test('after an ad break the next real song is heard from its start, and no adverts', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/radio');
  const live = page.getByRole('list', { name: 'Live stations' });
  await expect(live).toBeVisible({ timeout: 20_000 });
  await live.getByRole('button', { name: 'Play Lab Two Songs UK' }).click();
  await expect(page.locator('.toast')).toContainText('Lab Two Songs UK is on an ad break', { timeout: 60_000 });
  // every name the bar shows from here on (the test songs last 3 s, so several are needed: no two the same)
  // every screen says it is an ad break and which station (owner, 17 Dec, 1y0: "is this during an ad break? IDK make it more clear")
  await expect(page.locator('.player .bar-text .ad-break')).toHaveText('AD BREAK', { timeout: 15_000 });
  await page.locator('.player .bar-song').click();
  await expect(page.locator('.ls-cover .np-cover-break')).toContainText('Ad break'); await expect(page.locator('.ls-cover .np-cover-break')).toContainText('Lab Two Songs UK');
  await page.waitForTimeout(700); await page.screenshot({ path: 'test-results/shots/ad-break-PC.png' });
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(500); await page.screenshot({ path: 'test-results/shots/ad-break-390.png' });
  await page.setViewportSize({ width: 360, height: 780 }); await page.waitForTimeout(500); await page.screenshot({ path: 'test-results/shots/ad-break-360.png' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: 'Close Now Playing' }).click();
  await page.evaluate(() => { const seen: string[] = (window as any).seen = []; setInterval(() => { const t = (document.querySelector('.player .bar-text') as HTMLElement)?.innerText.replace(/\s+/g, ' '); if (t && seen.at(-1) !== t) seen.push(t); }, 100); });
  await expect(page.locator('.player .bar-text')).toContainText(/Velvet 2.*Lab Two Songs UK/s, { timeout: 90_000 });
  const at = await page.evaluate(() => (document.querySelector('audio') as HTMLAudioElement | null)?.currentTime ?? -1);
  const seen: string[] = await page.evaluate(() => (window as any).seen); console.log(at, JSON.stringify(seen));
  const own = seen.filter((t) => t.includes('AD BREAK')).map((t) => t.split(' AD BREAK')[0]).filter((t, i, l) => l[i - 1] !== t);
  expect(own.length).toBeGreaterThan(0); expect(new Set(own).size).toBe(own.length);
  expect(own.some((t) => /Velvet [129]\b/.test(t))).toBe(false);
  // back on the station once, at its song
  expect(seen.filter((t) => t.startsWith('Ad break'))).toEqual([]);
});

// tuning in during the adverts says "Ad break", in the bar and Now Playing, until the song is heard (owner, 16 Dec: "can we make it clear if i join
// when an ads on")
test('tuning in during adverts says Ad break, then the song when it is heard', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/radio');
  const live = page.getByRole('list', { name: 'Live stations' });
  await expect(live).toBeVisible({ timeout: 20_000 });
  await live.getByRole('button', { name: 'Play Lab Break UK' }).click();
  await expect(page.locator('.player .bar-text .ad-break')).toHaveText('AD BREAK', { timeout: 30_000 });
  await page.getByRole('button', { name: 'Open Now Playing' }).first().click();
  // and one of your own songs goes on over them, though nothing has been heard on the station yet (owner, 17 Dec, 1z7: "during ad break rn no auto dj song at all")
  await expect(page.locator('.ls-cover .np-cover-break')).toContainText('Ad break', { timeout: 30_000 });
  await page.screenshot({ path: 'test-results/radio-ad-covered.png' });
  await expect(page.locator('.np-live-song')).toHaveText('Velvet 2', { timeout: 90_000 });
  await page.screenshot({ path: 'test-results/radio-after-break.png' });
  // opened again while the song is on, it is the song from the very first picture, not the station first (owner, 17 Dec, 1x5)
  await page.getByRole('button', { name: 'Close Now Playing' }).click(); await expect(page.locator('.np')).toHaveCount(0);
  await page.evaluate(() => { (window as any).names = []; new MutationObserver(() => { const t = document.querySelector('.np-live-song')?.textContent; if (t && (window as any).names.at(-1) !== t) (window as any).names.push(t); }).observe(document.body, { childList: true, subtree: true, characterData: true }); });
  await page.getByRole('button', { name: 'Open Now Playing' }).first().click();
  await expect(page.locator('.np-live-song')).toBeVisible(); await page.waitForTimeout(1500);
  expect(await page.evaluate(() => (window as any).names)).toEqual(['Velvet 2']);
  // Info: the song on air, then the station (owner, 16 Dec)
  await page.getByRole('tab', { name: /^Info/ }).first().click();
  await expect(page.locator('.kv-sec h4')).toHaveText(['Song on air', 'Station']);
  await expect(page.locator('.kv-sec').first()).toContainText('Velvet 2');
  await page.screenshot({ path: 'test-results/radio-info.png' });
  for (const [w, h] of [[390, 844], [320, 693]]) { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(600); await page.screenshot({ path: `test-results/radio-info-${w}.png` }); }
});

// "I also cliekd back to radio on the ad break song and it took me back but i cant go back to that song ... theres no way of telling its on add break" (17 Dec, 2a3);
// and what is carried on with after a reload is the station, not the song over its adverts (2a8)
test('going back during the adverts says Ad break and gives the song back', async ({ page }) => {
  test.setTimeout(200_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  // (the stand-in's songs last three seconds: slowed right down, so the one over the adverts is still on to be gone back from)
  // (and a listener before this one may be a minute into the shared song: never past the end of its three seconds)
  await page.addInitScript(() => { const ct = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!; Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { configurable: true, get: ct.get, set(v) { ct.set!.call(this, /radio\/live|^blob:/.test(this.currentSrc) ? v : Math.min(v, 0.5)); } }); });
  await page.addInitScript(() => { const play = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { const slow = () => { const live = /radio\/live|^blob:/.test(this.currentSrc); this.playbackRate = live ? 1 : 0.0625; }; this.addEventListener('timeupdate', slow); this.addEventListener('playing', slow); return play.call(this); }; });
  await signIn(page);
  await page.goto('/radio');
  const live = page.getByRole('list', { name: 'Live stations' });
  await expect(live).toBeVisible({ timeout: 20_000 });
  await live.getByRole('button', { name: 'Play Lab Break UK' }).click();
  const badge = page.locator('.player .bar-text .ad-break');
  await expect(badge).toHaveText('AD BREAK', { timeout: 60_000 });
  const saved = await page.evaluate(() => Object.keys(localStorage).map(k => localStorage.getItem(k)!).find(v => v.startsWith('{"q"'))!);
  const q = JSON.parse(saved); expect(q.q[q.i]).toContain('/api/radio/live/');
  await page.locator('.player .bar-song').click();
  const notice = page.locator('.ls-cover .np-cover-break');
  await expect(notice).toContainText('Back'); await notice.click();
  await expect(notice).toContainText('Song', { timeout: 15_000 }); await expect(notice).toContainText('Ad break');
  await page.waitForTimeout(600); await page.screenshot({ path: 'test-results/shots/ad-break-back-PC.png' });
  await notice.click();
  await expect(notice).toContainText('Back', { timeout: 20_000 });
});

// Home shows the station's own logo, and the song on air with its cover, never a blank note (17 Dec, 2a2)
test('Home shows the station playing with its logo', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/radio');
  await page.getByRole('list', { name: 'Live stations' }).getByRole('button', { name: /^Play Lab FM/ }).first().click();
  await expect(page.locator('section.player')).toBeVisible({ timeout: 20_000 });
  await page.locator('a[href="/"]').first().click();
  // (a new account's Home has the cover behind the title, one with plays has the card beside the dial as well)
  await expect(page.locator(':is(.htri-sel.now, .home-hero-art.now) .cover-station').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(':is(.htri-sel.now .htri-sel-art, .home-hero-art.now) .cover-ph')).toHaveCount(0);
  await page.waitForTimeout(800); await page.screenshot({ path: 'test-results/shots/home-station.png' });
});

// "the web keeps like crashing the song still palys but i cant press anybutton onyl reladoing fixes it" (17 Dec, 2b0): a page whose connection an error ended comes back by itself
test('a page an error has ended puts itself back', async ({ page }) => {
  await signIn(page);
  await page.evaluate(() => { (window as any).old = 1; document.getElementById('blazor-error-ui')!.style.display = 'block'; });
  await expect.poll(() => page.evaluate(() => (window as any).old ?? 0).catch(() => 1), { timeout: 15_000 }).toBe(0);
  await expect(page.locator('#blazor-error-ui')).toBeHidden();
});
