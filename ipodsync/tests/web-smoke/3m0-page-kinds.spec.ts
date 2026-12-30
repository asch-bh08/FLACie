import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// Owner, 21 Dec (3m0): albums, playlists, artists and Liked songs easy to tell apart: each says what it is with its icon; Liked songs has the
// heart for a cover and its title in the accent; an album's songs are numbered. The phone's: PageKindTest.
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
}

// 3n5 (21 Dec): no small words over a title. The kind is its icon, first in the line of facts under the title
test('each kind of page says what it is with its icon, under the title', async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const look = async (kind: string) => {
    await expect(page.locator('main h1:visible').first()).toBeVisible({ timeout: 20_000 });
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width > 1000 ? 900 : 844 });
      await page.waitForTimeout(600);
      await page.screenshot({ path: `test-results/kind-${kind.split(' ')[0].toLowerCase()}-${width}.jpg`, type: 'jpeg', quality: 80 });
    }
    const mark = page.locator('.kind-mark').first();
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: width > 1000 ? 900 : 844 });
      await page.waitForTimeout(300);
      await expect.soft(mark, `${kind} ${width}`).toHaveAttribute('aria-label', kind, { timeout: 3000 });
      await expect.soft(page.locator('main .eyebrow'), `${kind} ${width}`).toHaveCount(0, { timeout: 1000 });
      const m = await mark.boundingBox({ timeout: 1000 }).catch(() => null), h = await page.locator('main h1:visible').first().boundingBox();
      expect.soft(m?.y ?? 0, `${kind} ${width}: under the title`).toBeGreaterThanOrEqual(h!.y + h!.height - 4);
    }
    await page.setViewportSize({ width: 390, height: 844 });
  };
  await page.goto('/artist/Hires%20Lab');
  await look('Artist');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await expect(page.locator('.tracks .track-no').first()).toBeVisible();
  await look('Album');
  await page.goto('/favorites');
  await look('Liked songs');
  // nothing liked yet: the heart is the whole cover; else its songs' covers, as a playlist (4y7)
  if (await page.getByText('No liked songs yet.').isVisible()) await expect(page.locator('.liked-cover svg')).toBeVisible(); else await expect(page.locator('header.fold-head')).toBeVisible();
});

// Owner, 21 Dec (3m1): menus grow out of the button that opened them, like the profile letter's
test('the profile menu and a page\'s More grow from their button', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const av = page.locator('.account-btn, .avatar-btn, [aria-label^="Account"]').first();
  await av.click();
  const menu = page.locator('.account-menu').first();
  await expect(menu).toHaveAttribute('data-grown', '1');
  const o = await menu.evaluate((el) => el.style.transformOrigin);
  expect(o).toMatch(/px/);
  await page.keyboard.press('Escape');
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.pb-more > button').click();
  await expect(page.locator('.pb-menu')).toHaveAttribute('data-grown', '1');
});

// Owner, 21 Dec (3m4): the Library holds Radio (live vs made from your music, each saying which), Jams, Devices and Mixes
test('the Library holds Radio, Jams and Mixes, each saying what it is', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto('/library');
  await expect(page.getByTestId('lib-live-radio')).toContainText('Real stations on air now', { timeout: 20_000 });
  await expect(page.getByTestId('lib-made-radio')).toContainText('Not live');
  await expect(page.locator('.lib-tile', { hasText: 'Jams' })).toContainText('Listen at the same time');
  await expect(page.locator('.lib-tile', { hasText: 'Mixes' })).toBeVisible();
  await expect(page.getByTestId('lib-audio-test')).toHaveAttribute('href', '/headphones');   // (3h9: only the profile menu had these two)
  await expect(page.getByTestId('lib-retro')).toHaveAttribute('href', '/retro');
  const cut = await page.locator('.lib-more').evaluate((el) => [...el.querySelectorAll('b, small')].filter((e) => e.scrollWidth > e.clientWidth + 1 || getComputedStyle(e).textOverflow === 'ellipsis').map((e) => e.textContent));
  expect(cut).toEqual([]);
  // each opens Radio on its own kind (28 Dec: the real stations' tile opened the page of your own library's live stations)
  for (const [tile, name] of [['lib-made-radio', 'Mixes'], ['lib-live-radio', 'DAB radio']]) {
    await page.getByTestId(tile).click();
    await expect(page.locator('.radio-kinds [aria-selected="true"]')).toHaveText(name, { timeout: 15_000 });
    await page.goto('/library');
  }
});
