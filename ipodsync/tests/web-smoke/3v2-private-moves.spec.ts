import { test, expect, Page } from '@playwright/test';
import { signIn } from './sharp-helpers';
import { menuUp } from './menu-up';
import { playerOptions } from './player-options';

// 3v2 (22 Dec), more controls no test pressed: Private session, a playlist's Move up and Move down (a song in it twice too), Save the file, and the sleep timer's End of this album.
test.use({ actionTimeout: 10_000 });

const song = (page: Page, name: string) => page.locator('.tracks .track').filter({ hasText: name }).first();
async function lab(page: Page) {
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await expect(page.locator('.tracks .track')).toHaveCount(8, { timeout: 20_000 });
}
async function play(page: Page, name: string) {
  await song(page, name).locator('.track-main').click();
  await expect(page.locator('.player .bar-song')).toContainText(name);
  // it sounds: the bar names the song while its sound is still being fetched, and only a song that started counts as played (a page left in between: no play)
  await expect(page.locator('.player .time-restart')).toHaveText(/0:0[1-9]|0:[1-5]\d/);
}

test('a private session keeps what plays out of Recently played, on every page, until it is turned off', async ({ page }) => {
  await signIn(page);
  const toggle = page.getByRole('menuitemcheckbox', { name: /Private session/ }), avatar = page.locator('.avatar-btn');
  const set = async (on: boolean) => {
    await avatar.click();
    if ((await toggle.getAttribute('aria-checked')) !== String(on)) await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', String(on));
    await expect(toggle).toContainText(on ? 'stays out of your history' : 'shapes your mixes');
  };
  // another test may have played Lab 7 before this one: Lab 5 goes on top first, and must still be there after
  await lab(page); await play(page, 'Lab 5'); await page.goto('/recent');
  const top = page.locator('main .track-title').first(); await expect(top).toHaveText(/^\s*Lab 5\s*$/, { timeout: 15_000 });
  try {
    await set(true);
    await lab(page);
    await play(page, 'Lab 7');
    await page.locator('.player button[aria-label^="Pause"]').first().click();
    await page.goto('/recent');
    await expect(page.locator('main h1').first()).toBeVisible();
    await expect(top).toHaveText(/^\s*Lab 5\s*$/);
  } finally { await page.goto('/songs'); await set(false); }
  await lab(page);
  await play(page, 'Lab 6');
  await page.goto('/recent');
  await expect(page.locator('main .track-title').filter({ hasText: /^\s*Lab 6\s*$/ }).first()).toBeVisible();
});

test("a playlist's Move up and Move down, and Save the file", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page);
  await page.goto('/playlists');
  const name = 'Moves ' + Date.now().toString().slice(-6);
  // (typed until Create wakes up: a name typed into the page's ready-drawn copy is gone when the live page takes its place, 23 Dec)
  await expect(async () => {
    const box = page.getByRole('textbox', { name: 'New playlist name' }); await box.fill(''); await box.fill(name);
    await expect(page.getByRole('button', { name: 'Create' })).toBeEnabled({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page).toHaveURL(/\/playlist\//);
  const url = page.url();
  await lab(page);
  for (const s of ['Lab 1', 'Lab 2', 'Lab 3']) {
    await page.getByRole('button', { name: `More for ${s}` }).click();
    await menuUp(page);
    await page.getByRole('menuitem', { name: 'Add to playlist' }).click();
    await page.getByRole('menuitem', { name: `Add to ${name}` }).click();
    await expect(page.locator('.toast')).toContainText('Added');
  }
  await page.goto(url);
  const titles = () => page.locator('.pl-main > ol.tracks .track-title').allInnerTexts().then((a) => a.map((x) => x.trim()));
  const press = async (s: string, item: string) => { await page.getByRole('button', { name: `More for ${s}` }).click(); await page.getByRole('menuitem', { name: item, exact: true }).click(); };
  await expect.poll(titles).toEqual(['Lab 1', 'Lab 2', 'Lab 3']);
  await press('Lab 3', 'Move up');
  await expect.poll(titles).toEqual(['Lab 1', 'Lab 3', 'Lab 2']);
  await press('Lab 1', 'Move down');
  await expect.poll(titles).toEqual(['Lab 3', 'Lab 1', 'Lab 2']);
  await page.getByRole('button', { name: 'More for Lab 3' }).click();
  await expect(page.getByRole('menuitem', { name: 'Move up', exact: true })).toBeDisabled();   // the first row
  await menuUp(page);
  await page.getByRole('menuitem', { name: 'More for this song' }).click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'Save the file' }).click()]);
  expect(file.suggestedFilename()).toMatch(/Lab 3.*\.\w+$/);
  await page.reload();
  await expect.poll(titles).toEqual(['Lab 3', 'Lab 1', 'Lab 2']);   // kept
});

test('the sleep timer at the end of the album stops there, not a song sooner', async ({ page }) => {
  await signIn(page);
  await lab(page);
  // on to the seventh with Next: a press on it would leave the six before it to come first (4z9), and the album's end is after them
  await play(page, 'Lab 1');
  for (let i = 2; i <= 7; i++) { await page.locator('.player').getByRole('button', { name: 'Next', exact: true }).first().click(); await expect(page.locator('.player .bar-song')).toContainText(`Lab ${i}`, { timeout: 10_000 }); }
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await page.locator('.ls-more-btn:visible, .ls-dock-l button[aria-label="More options"]:visible').first().click();
  const menu = page.locator('.np-more .song-sheet:not(.m-ghost)');
  await playerOptions(page);
  await menu.getByRole('menuitem', { name: /^Sleep timer/ }).click();
  await menu.locator('.sub').filter({ hasText: 'End of this album' }).click();
  await expect(page.locator('.ls-title').first()).toContainText('Lab 8', { timeout: 15_000 });
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('audio')].every((a) => a.paused)), { timeout: 15_000 }).toBe(true);
  await page.waitForTimeout(1500);   // and nothing follows it
  await expect(page.locator('.ls-title').first()).toContainText('Lab 8');
});

test('a row\'s buttons can be pressed the moment the mouse is on them', async ({ page }) => {
  await signIn(page);
  await lab(page);
  const more = page.getByRole('button', { name: 'More for Lab 3' });
  await page.mouse.move(4, 4);
  await page.waitForTimeout(1200);   // the rows have come in
  const b = (await more.boundingBox())!;
  // the row's hover starts and is held at its very first moment: what is under the mouse there, in the middle and near the edge?
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  const under = await page.evaluate(([x, y]) => {
    document.getAnimations().forEach((a) => { if (/^mv-btn/.test((a as CSSAnimation).animationName ?? '')) { a.pause(); a.currentTime = 0; } });
    return [0, 14].map((d) => document.elementFromPoint(x - d, y)?.closest('button')?.getAttribute('aria-label') ?? `the row: ${document.elementFromPoint(x - d, y)?.tagName} at ${x - d}, ${y}`);
  }, [b.x + b.width / 2, b.y + b.height / 2]);
  expect(under).toEqual(['More for Lab 3', 'More for Lab 3']);
});
