import { test, expect, Page } from '@playwright/test';

// Queue item 3, link search (owner): a recognised link shows only its target, with a cover, laid out like a normal search; the URL itself is
// never text-searched (it showed junk rows); any address is treated as a link, never as words.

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

test('an address FLACie does not know is not searched as words', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  await page.goto('/search?q=' + encodeURIComponent('https://example.org/harbour/song-3'));
  const box = page.getByRole('region', { name: 'Music link' });
  await expect(box).toBeVisible({ timeout: 20_000 });
  await expect(box).toContainText("couldn't read that link");
  await page.waitForTimeout(2500);
  await expect(page.getByTestId('mixed-songs')).toHaveCount(0);
  await expect(page.locator('.sr-best')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Songs', exact: true })).toHaveCount(0);
});

// owner, 13 Dec (1d2): "add thew sogn them what a nroaml sogn would liook like from the sogn": a song link is a normal search for that song (its
// name and artist), with the linked song as the Top result and its cover; the link's own text is never searched (no rows naming the address)
test('a song link is a normal search for that song: the Top result with its cover, and no rows from the address', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  await page.goto('/search?q=' + encodeURIComponent('https://soundcloud.com/someproducer/dreamer-remix?si=abc'));
  const hero = page.getByRole('region', { name: 'Top result' }).first();
  await expect(hero).toBeVisible({ timeout: 20_000 });
  await expect(hero).toContainText('Dreamer Remix');
  await expect(hero.getByRole('button', { name: /^Open Dreamer Remix/ }).first()).toBeVisible();
  await page.waitForTimeout(2500);
  await expect(page.locator('main')).not.toContainText('soundcloud.com');
  await expect(page.locator('main')).not.toContainText("couldn't read that link");
});

test('a link pasted with words round it is read as the link, not searched as words', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  await page.goto('/search?q=' + encodeURIComponent('Dreamer by someproducer https://soundcloud.com/someproducer/dreamer-remix?si=abc'));
  const hero = page.getByRole('region', { name: 'Top result' }).first();
  await expect(hero).toBeVisible({ timeout: 20_000 });
  await expect(hero).toContainText('Dreamer Remix');
  await page.waitForTimeout(2000);
  await expect(page.locator('main')).not.toContainText('soundcloud.com');
});
