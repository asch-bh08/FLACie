import { test, expect } from '@playwright/test';

// The playing song is obvious in a list (30 Nov), without a lit row (4u7, 28 Dec).
test('the playing song is lit in the list', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  const ws = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 20_000 });
  await page.goto('/artist/Hires%20Lab'); await ws; await page.waitForTimeout(800);
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').nth(1).click();
  await page.keyboard.press('Escape'); await page.waitForTimeout(800);
  const row = page.locator('.tracks .track.now');
  await expect(row).toHaveCount(1, { timeout: 10_000 });
  // 4u7 (28 Dec): four small bars where its number was, its name in the song's own colour, and behind it only a breath of that colour: no box, line or outline
  await expect(row.locator('.track-no .s-eq i')).toHaveCount(4); await expect(row.locator('.track-no')).toHaveText('');
  await expect(page.locator('.tracks .track:not(.now) .s-eq')).toHaveCount(0);
  const look = await row.evaluate((e) => { const s = getComputedStyle(e), p = document.createElement('i'); p.style.color = 'var(--song-accent, var(--accent))'; e.append(p); const own = getComputedStyle(p).color; p.remove();
    return { ground: s.backgroundColor, glow: s.backgroundImage, shadow: s.boxShadow, border: s.borderTopWidth, own, name: getComputedStyle(e.querySelector('.track-title')!).color, bars: getComputedStyle(e.querySelector('.s-eq')!).color }; });
  expect(look).toMatchObject({ ground: 'rgba(0, 0, 0, 0)', shadow: 'none', border: '0px' }); expect(look.glow).toContain('radial-gradient');
  expect([look.name, look.bars]).toEqual([look.own, look.own]);
  // Home's song rows are drawn the same: the bars before the name, that breath of colour, the one label at the right (they kept a lit row of their own, 28 Dec)
  const again = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 20_000 });
  await page.goto('/'); await again; await page.waitForTimeout(800);
  await page.locator('.mood-tile').first().click(); await page.locator('section.shelf .pick').first().click();   // (a mood's songs: the rows Home always has)
  const pick = page.locator('.pick.now').first();
  await expect(pick.locator('b .s-eq i')).toHaveCount(4, { timeout: 15_000 }); await expect(pick.locator('> .s-lb')).toBeVisible();
  const home = await pick.evaluate((e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(), l = e.querySelector('.s-lb')!.getBoundingClientRect(); return { ground: s.backgroundColor, glow: s.backgroundImage.includes('radial-gradient'), inside: l.right <= r.right + 1, row: getComputedStyle(e.querySelector('.s-lb')!).flexDirection }; });
  expect(home).toEqual({ ground: 'rgba(0, 0, 0, 0)', glow: true, inside: true, row: 'row' });
});
