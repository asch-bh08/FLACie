import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 3v2 (22 Dec), more controls no test pressed: a song menu's Go to artist and Go to album, and Now Playing's Lyrics early, Lyrics late and Reset.
test.use({ actionTimeout: 10_000 });

test("a song's menu goes to its artist and its album", async ({ page }) => {
  await signIn(page);
  for (const [word, path] of [['Go to artist', '/artist/'], ['Go to album', '/album/']]) {
    await page.goto('/songs');
    await page.locator('.track button[aria-label^="More for"]').first().click();
    const item = page.getByRole('menuitem', { name: word });
    const name = (await item.locator('small').innerText()).trim();
    await item.click();
    await page.waitForURL((u) => u.pathname.startsWith(path));
    await expect(page.locator('main')).toContainText(name);
    await expect(page.getByRole('menuitem', { name: word })).toHaveCount(0);   // the menu went with the page
  }
});

test('Lyrics early and late move the words, are kept for the song, and Reset puts them back', async ({ page }) => {
  await signIn(page);
  await page.goto('/songs');
  await page.locator('.track button.track-main').first().click();
  await page.locator('.player button[aria-label^="Pause"]').first().click();   // (3 s songs: hold it here)
  await page.locator('.player .bar-song').click();
  await page.getByRole('tab', { name: 'Lyrics' }).click();
  await page.locator('.ls [aria-label="More options"]:visible').last().click(); await page.getByRole('menuitem', { name: /Lyrics timing/ }).click();   // out of the way until asked for (3z5)
  const early = page.getByTestId('lyrics-early'), late = page.getByTestId('lyrics-late'), now = page.locator('.ls-sync-now');
  await early.click();
  await expect(now).toContainText('later');
  const once = await now.innerText();
  await early.click();
  await expect(now).not.toHaveText(once);
  await late.click();
  await expect(now).toHaveText(once);
  // kept: the panel shown again
  await page.getByRole('tab', { name: 'Up next' }).click();
  await page.getByRole('tab', { name: 'Lyrics' }).click();
  await expect(now).toHaveText(once);
  await page.locator('.ls-sync button', { hasText: 'Reset' }).click();
  await expect(page.locator('.ls-sync button', { hasText: 'Reset' })).toHaveCount(0);
});
