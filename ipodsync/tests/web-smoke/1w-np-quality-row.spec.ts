import { test, expect } from '@playwright/test';

// songs of 45 s: with the usual 3 s ones a busy PC measured while the next song had no quality yet (23 Dec)
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
test.beforeAll(async () => { await fetch(`${MOCK}/__tunes?on=1`); });
test.afterAll(async () => { await fetch(`${MOCK}/__tunes?on=0`); });

// 3t2 (21 Dec): on Now Playing the artist has a line of its own; the quality is one chip under it, words only (4j3, 24 Dec), and no source word
test('the artist has its own line, the quality its own chip under it', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await expect(page.locator('.ls-names h2')).toBeVisible();
  await expect(page.locator('.ls-chip-main')).toBeVisible({ timeout: 20_000 });
  const sizes = [[1440, 900], [1024, 768], [844, 390], [390, 844], [320, 568]];
  for (const [width, height] of sizes) {   // the pictures first, so a failure below still leaves them all
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(700);
    await page.screenshot({ path: `test-results/quality-row-${width}.jpg`, type: 'jpeg', quality: 80 });
  }
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(500);
    const at = `${width}x${height}`, chips = page.locator('.ls-chips .ls-chip:not(.ls-from):visible'), from = page.locator('.ls-chips .ls-from');
    // 23 Dec (4d2): where it plays from is Jellyfin's own mark beside the quality, on the same line and on the screen, never the word
    await expect(from, at).toBeVisible(); await expect(from, at).toHaveText(''); await expect(from, at).toHaveAccessibleName('Playing from Jellyfin');
    await expect(chips, at).toHaveCount(1);
    await expect(chips.locator('svg'), at).toHaveCount(0);
    const artist = (await page.locator('.ls-names .ls-artist').boundingBox())!, chip = (await chips.boundingBox())!, mark = (await from.boundingBox())!, heart = await page.locator('.ls-title .ls-heart').boundingBox();   // (on a PC the heart is in the bottom bar)
    expect(Math.abs(mark.y + mark.height / 2 - chip.y - chip.height / 2), `${at}: the mark is level with the quality`).toBeLessThanOrEqual(2);
    expect(Math.abs(mark.height - chip.height), `${at}: as tall as the quality`).toBeLessThanOrEqual(3);
    expect(mark.x + mark.width, `${at}: the mark is on the screen`).toBeLessThanOrEqual(width);
    expect(chip.y, `${at}: the chip is under the artist`).toBeGreaterThanOrEqual(artist.y + artist.height - 1);
    expect(chip.x + chip.width, `${at}: on the screen`).toBeLessThanOrEqual(width);
    if (heart && chip.y < heart.y + heart.height && heart.y < chip.y + chip.height) expect(chip.x + chip.width, `${at}: clear of the heart`).toBeLessThanOrEqual(heart.x + 1);
    expect(await chips.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), `${at}: whole`).toBe(true);
    // and still whole where letters are drawn a little wider (this computer's are the narrowest): 3 % more
    expect(await chips.evaluate((e) => { const f = parseFloat(getComputedStyle(e).fontSize); e.style.fontSize = `${f * 1.03}px`; const ok = e.scrollWidth <= e.clientWidth + 1; e.style.fontSize = ''; return ok; }), `${at}: whole with wider letters`).toBe(true);
  }
  // 4j3 (24 Dec): the mark wears the page's theme colour, and reads on its chip whatever that colour is
  const grounds = new Set<string>();
  for (const [accent, own, tone] of [['rgb(232, 119, 79)', false, 'rgb(36, 82, 90)'], ['rgb(20, 24, 90)', false, 'rgb(45, 50, 110)'], ['rgb(60, 0, 0)', false, 'rgb(96, 34, 34)'], ['rgb(250, 240, 200)', true, 'rgb(90, 84, 60)'], ['rgb(0, 0, 0)', false, 'rgb(50, 50, 56)']] as const) {
    const r = await page.locator('.ls-chips .ls-from').evaluate(async (e, [a, t]) => {
      let pl = e as HTMLElement; while (!pl.style.getPropertyValue('--np-accent')) pl = pl.parentElement!;
      for (let i = 0; i < 6; i++) { pl.style.setProperty('--np-accent', a); pl.style.setProperty('--tone', t); await new Promise((ok) => setTimeout(ok, 1200)); if (pl.style.getPropertyValue('--tone') === t) break; }   // (a song's own cover, read late on a busy machine, put its tone back in between, 26 Dec; a new colour glides in)
      const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!, px = (v: string) => { c.fillStyle = '#000'; c.fillRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); };
      const L = (v: number[]) => { const [x, y, z] = v.map((n) => n / 255).map((n) => (n <= .03928 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4)); return .2126 * x + .7152 * y + .0722 * z; };
      const q0 = e.parentElement!.querySelector('.fmt'); if (q0) { q0.classList.remove('hires', 'lossless');   /* beside a plain quality: beside Hi-Res and lossless the mark has their colours (4p4) */ for (let i = 0; i < 30; i++) { await new Promise((ok) => setTimeout(ok, 100)); if (i > 2 && px(getComputedStyle(q0).backgroundColor).join(',') === px(getComputedStyle(e).backgroundColor).join(',')) break; } }   // (its colour glides in: on a busy machine it had none yet after 400 ms, 28 Dec)
      const mark = px(getComputedStyle(e.querySelector('path')!).fill), chip = px(getComputedStyle(e).backgroundColor), p = L(mark), q = L(chip);
      return { label: q0 && px(getComputedStyle(q0).backgroundColor).join(','), ground: chip.join(','), mark, same: mark.every((n, i) => Math.abs(n - px(a)[i]) <= 3), contrast: (Math.max(p, q) + .05) / (Math.min(p, q) + .05) };
    }, [accent, tone] as const);
    grounds.add(r.ground); if (r.label) expect(r.label, 'the plain quality label stands on the same tone').toBe(r.ground); expect(r.ground, 'the page’s tone, as the quality beside it').toBe(tone.slice(4, -1).replaceAll(' ', ''));
    expect(r.contrast, `${accent}: ${r.mark}`).toBeGreaterThan(4.5); if (own) expect(r.same, `${accent} as it is: ${r.mark}`).toBe(true);
  }
  expect(grounds.size, 'its ground follows the colour as well (4k9, 25 Dec)').toBe(5);
});
