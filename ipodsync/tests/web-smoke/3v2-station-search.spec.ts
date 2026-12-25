import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';
import { setupDone } from './setup-done';

// 3v2 (22 Dec), controls no test pressed: a station's Save, its Play and its other stations; "Did you mean" and a filter's x; Home's New picks.
test.use({ actionTimeout: 10_000 });

test('a station: each of its stations is saved by itself, and Play plays every song of it', async ({ page }) => {
  await signIn(page);
  await page.goto('/radio/station/teststation');
  const head = page.locator('.radio-station-head h1'), others = page.locator('.radio-others button');
  await expect(head).toBeVisible({ timeout: 30_000 });
  // 4l0: one catalog. This mix is partly in the library; nothing on the page says which part, and a song that is not in it plays like any other
  await page.getByTestId('station-more').click(); await page.getByTestId('station-more').click(); const one = page.locator('.radio-one'); await expect(one.locator('.tracks .track')).toHaveCount(12);
  await expect(one).not.toContainText(/in (my|your) library|stream|songs (I|you) have|Jellyfin/i); await expect(one.locator('.badge.cloud, .badge.jellyfin, .track-tag.cloud')).toHaveCount(0);
  // (a file that did come in just now may say so; a song that never was downloaded may not)
  await expect(one.locator('.tracks .track[data-song^="/api/stream"]').first()).toBeVisible(); await expect(one.locator('.tracks .track[data-song^="/api/stream"] .dl-tag')).toHaveCount(0);
  const far = one.locator('.tracks .track[data-song^="/api/stream"] .track-main').first(), name = (await far.locator('.track-title').textContent())!.trim(); await far.click();
  await expect(page.locator('.player .bar-text b')).toHaveText(name, { timeout: 20_000 });
  await one.locator('.radio-play').click();
  await expect(page.locator('.player button[aria-label^="Pause"]').first()).toBeVisible();
  await page.getByRole('button', { name: 'Save as playlist' }).click();
  const saved = page.locator('.radio-actions a', { hasText: 'Saved' });
  await expect(saved).toHaveAttribute('href', /\/playlist\/.+/);
  await expect(others).toHaveCount(2);
  const first = await saved.getAttribute('href');
  await others.nth(1).click();
  await page.getByRole('button', { name: 'Save as playlist' }).click();   // the other station is not saved yet
  await expect(saved).toHaveAttribute('href', /\/playlist\/.+/);
  expect(await saved.getAttribute('href')).not.toBe(first);
  await others.nth(0).click();
  await expect(saved).toHaveAttribute('href', first!);
  await saved.click();
  await expect(page.locator('.tracks .track').first()).toBeVisible();
});

// 4l0 (25 Dec): the mix page on every size, and a mix there is not, with a name far too long for one line
test('a mix fits every size, and one that cannot be made says so', async ({ page }) => {
  await signIn(page);
  const inside = () => page.evaluate(() => ({
    wide: document.documentElement.scrollWidth - innerWidth,
    out: [...document.querySelectorAll('.radio-one h1, .radio-one h2, .radio-one p, .radio-one button, .radio-one a, .radio-one .track-title')].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.left < -1 || b.right > innerWidth + 1); }).map((e) => e.textContent!.trim()),
    cut: [...document.querySelectorAll('.radio-one h1, .radio-one p, .radio-actions .k-btn span')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map((e) => e.textContent!.trim()),
  }));
  const sizes = [[320, 568], [390, 844], [820, 1180], [1280, 720], [1920, 1080]] as const;
  await page.goto('/radio/station/teststation'); await expect(page.locator('.radio-one .tracks .track')).toHaveCount(3, { timeout: 30_000 });
  for (const [width, height] of sizes) { await page.setViewportSize({ width, height }); await expect.poll(inside, { message: `${width}` }).toEqual({ wide: expect.any(Number), out: [], cut: [] }); expect((await inside()).wide, `${width}`).toBeLessThanOrEqual(1); }
  const long = 'zzqx' + 'averyveryverylongwordwithoutaspace'.repeat(3);
  await page.goto('/radio/station/' + long); await expect(page.locator('.radio-one')).toContainText('No mix for', { timeout: 30_000 });
  await expect(page.getByRole('link', { name: 'Back to Radio' })).toBeVisible();
  for (const [width, height] of sizes) { await page.setViewportSize({ width, height }); await expect.poll(async () => (await inside()).wide, { message: `${width} long` }).toBeLessThanOrEqual(1); expect((await inside()).out, `${width} long`).toEqual([]); }
});

// 1f5 (24 Dec): the page drew forty rows and then only said how many more there were. Three first, then Show more, as every list inside a page
test('a station: three songs, then Show more, and a press on a row plays the whole mix', async ({ page }) => {
  for (const [w, h] of [[1440, 900], [320, 700]] as const) {
    await page.setViewportSize({ width: w, height: h });
    if (w === 1440) await signIn(page);
    await page.goto('/radio/station/teststation');
    const rows = page.locator('.radio-one .tracks .track'), more = page.getByTestId('station-more');
    await expect(rows).toHaveCount(3, { timeout: 30_000 });
    await expect(more).toHaveText('Show more');
    await expect(async () => { if (await rows.count() === 3) await more.click(); await expect(rows).toHaveCount(6, { timeout: 2_000 }); }).toPass({ timeout: 20_000 });
    await expect(more).toHaveText('Show even more');
    await more.click(); await expect(rows).toHaveCount(12);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    // another of this search's stations starts short again
    await page.locator('.radio-others button').nth(1).click(); await expect(rows).toHaveCount(3);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('.radio-one .tracks .track-main').first().click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  const tab = page.getByRole('tab', { name: 'Up next' });
  if ((await tab.getAttribute('aria-selected')) !== 'true') await tab.click();
  await expect.poll(() => page.locator('.upnext li').count(), { timeout: 15_000 }).toBeGreaterThan(5);   // more than the three rows shown
});

test('Did you mean, and a filter taken off by its x', async ({ page }) => {
  await signIn(page);
  await page.goto('/songs'); await page.locator('html[data-live]').waitFor({ state: 'attached' });   // (typed into the ready-drawn copy of the page, it was gone once the page came alive: 24 Dec)
  const box = page.locator('main input[type="search"], main .x-bar input').first();
  await box.fill('harbuor');
  const did = page.locator('.x-did');
  await expect(did).toBeVisible();
  const word = (await did.locator('b').innerText()).trim();
  await did.click();
  await expect(box).toHaveValue(word);
  await expect(did).toHaveCount(0);
  await expect(page.locator('.track').first()).toContainText(new RegExp(word, 'i'));
  // the filters: one taken off by its own x, the other stays
  await box.fill('');
  await page.locator('[aria-controls="x-panel"], .x-filters').first().click();
  const quick = page.locator('.x-quick .x-qchip');
  await quick.first().click();
  const chips = page.locator('.x-chip[aria-label^="Remove filter"]');
  await expect(chips).toHaveCount(1);
  await page.locator('.x-quick[aria-label="Decade"] .x-qchip').first().click();
  await expect(chips).toHaveCount(2);
  const left = await chips.nth(1).getAttribute('aria-label');
  await chips.first().click();
  await expect(chips).toHaveCount(1);
  await expect(chips.first()).toHaveAttribute('aria-label', left!);
});

test('Home: New picks brings other ones', async ({ page }) => {
  await signIn(page);
  await setupDone(page);
  await page.goto('/');
  const b = page.getByRole('button', { name: 'New picks' });
  // (the first copy of the page is replaced as it goes live: tried again until the button stays)
  await expect(() => b.scrollIntoViewIfNeeded({ timeout: 2_000 })).toPass({ timeout: 20_000 });
  const now = () => page.locator('.htri-tiles').innerText();
  const before = await now();
  await b.click();
  await expect.poll(now).not.toBe(before);
});
