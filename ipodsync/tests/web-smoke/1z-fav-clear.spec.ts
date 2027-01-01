import { test, expect, Page } from '@playwright/test';

// Favourites: Clear all asks first, takes them all away, and Undo brings them back. The page with songs in it also fits the smallest phone, big text and a wide window (4u4).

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

test('Clear all liked songs, then Undo', async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page);
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await expect(page.locator('.tracks .track')).toHaveCount(8, { timeout: 20_000 });
  for (const n of [5, 6]) {
    const row = page.locator('.tracks .track').nth(n - 1);
    const heart = row.getByRole('button', { name: 'Add to liked songs' });
    if (await heart.count()) await heart.click();
    await expect(heart).toHaveCount(0);   // the server has it: leaving the page right after the press lost the second one (23 Dec)
  }
  await page.goto('/favorites');
  const titles = () => page.locator('.tracks .track-title').allInnerTexts().then((a) => a.map((x) => x.trim()));
  await expect.poll(titles, { timeout: 20_000 }).toEqual(expect.arrayContaining(['Lab 5', 'Lab 6']));
  for (const [w, h, text] of [[320, 568, 100], [360, 740, 200], [1920, 1080, 100], [2560, 1440, 100]]) {
    await page.setViewportSize({ width: w, height: h }); await page.mouse.move(2, 2);
    await page.evaluate((text) => { document.documentElement.style.fontSize = text === 100 ? '' : text + '%'; }, text);
    await page.waitForTimeout(900);
    const wrong = await page.evaluate(() => {
      const out = [...document.querySelectorAll<HTMLElement>('.tracks .track, main button')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.left < -0.5 || r.right > innerWidth + 0.5); }).map((e) => `${e.className} "${e.textContent!.trim().slice(0, 30)}" pokes out`);
      for (const t of document.querySelectorAll<HTMLElement>('.tracks .track-title')) if (t.getBoundingClientRect().width < 24) out.push(`title ${t.textContent!.trim()} is squeezed away`);
      if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`the page is ${document.documentElement.scrollWidth} wide`);
      const menu = document.querySelector('.rail')?.getBoundingClientRect(), art = document.querySelector('header.fold-head > :is(.pl-mosaic, .pl-cover)')?.getBoundingClientRect();
      if (menu && art && menu.width > 0 && menu.width < innerWidth / 2 /* (on a phone the menu is the bar at the foot) */ && art.left < menu.right - 0.5) out.push(`the cover lies over the menu by ${Math.round(menu.right - art.left)}px`);
      return out;
    });
    expect.soft(wrong, `liked songs at ${w}x${h}, text ${text}%`).toEqual([]);
    await page.screenshot({ path: test.info().outputPath(`4u4-liked-${w}-${text}.png`) });
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = ''; }); await page.setViewportSize({ width: 1280, height: 720 });
  const before = (await titles()).length;
  // (a quiet "Clear all…" first, then the real "Clear all" to confirm: owner, 30 Nov)
  // in the page's More card since 14 Dec (queue 1j7): it asks first, a second tap on the same words clears
  await page.getByRole('group', { name: 'Page buttons' }).getByRole('button', { name: 'More' }).click();
  const card = page.getByRole('menu', { name: 'More' });
  await card.getByRole('menuitem', { name: 'Clear all liked songs' }).click();
  await expect(card.getByRole('alert')).toHaveText('Clear all liked songs?');
  await card.getByRole('menuitem', { name: 'Clear all liked songs' }).click();
  await expect.poll(titles).toEqual([]);
  await expect(page.locator('.toast')).toContainText(`Cleared ${before} liked songs`);
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  await expect.poll(async () => (await titles()).length).toBe(before);
});
