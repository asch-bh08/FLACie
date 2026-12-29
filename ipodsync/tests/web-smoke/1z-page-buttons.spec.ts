import { test, expect, type Page } from '@playwright/test';

// Tidy page buttons (owner, 14 Dec, queue 1j7: "…"): album, playlist, artist and
// favourites all carry the same one row: Play, Shuffle, Radio, More, icons with their word on pointing at them since 3j9 (no Download: owner, 15 Dec, 1p1), in the same places on every page.
// Everything else moved into More, a small card that drops down under the button.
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

/** The first link on a list page whose address starts with [prefix]. */
async function firstLink(page: Page, list: string, prefix: string) {
  await page.goto(list);
  const a = page.locator(`main a[href^="${prefix}"]`).first();
  await expect(a).toBeVisible({ timeout: 20_000 });
  return (await a.getAttribute('href'))!;
}

/** A new playlist made with the Playlists page's own form; its address. */
async function newPlaylist(page: Page, name: string) {
  await page.goto('/playlists');
  const box = page.getByLabel('New playlist name');
  await expect(box).toBeVisible({ timeout: 20_000 });
  await box.pressSequentially(name, { delay: 20 });
  await expect(page.getByRole('button', { name: 'Create' })).toBeEnabled();
  await page.getByRole('button', { name: 'Create' }).click();
  // Create may open the new playlist straight away, or leave it on the list
  const a = page.locator('main a[href^="/playlist/"]', { hasText: name }).first();
  await expect.poll(async () => /\/playlist\/[^/]+$/.test(new URL(page.url()).pathname) || await a.isVisible(), { timeout: 20_000 }).toBe(true);
  const here = new URL(page.url()).pathname;
  return /\/playlist\/[^/]+$/.test(here) ? here : (await a.getAttribute('href'))!;
}

// Share joined the row before More (owner, 18 Dec, 2e4: "…")
// Radio moved into More with what it does (owner, 21 Dec, 3m2: "…")
// Play left the row for the cover (4e9, 23 Dec: 4e9-cover-is-play.spec.ts)
const WORDS = ['Shuffle', 'Share', 'More'];

for (const [w, h] of [[390, 844], [320, 700], [1440, 900]] as const) {
  test(`every page has the same one row and a small More card (${w}x${h})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    const pages: [string, string, string[]][] = [
      ['album', await firstLink(page, '/albums', '/album/'), ['Add to playlist', 'Go to ']],
      ['artist', await firstLink(page, '/artists', '/artist/'), ['Play next']],
      ['playlist', await newPlaylist(page, `Buttons ${w}`), ['Edit', 'Rename', 'Delete playlist']],
      ['favourites', '/favorites', ['Play next']],
    ];
    for (const [name, url, menu] of pages) {
      await page.goto(url);
      const row = page.getByRole('group', { name: 'Page buttons' });
      await expect(row, name).toBeVisible({ timeout: 20_000 });
      // the same ones, in the same order; Liked songs has no Radio or Share (owner, 21 Dec, 3l5: the mockup)
      const words = name === 'favourites' ? WORDS.filter((x) => x !== 'Share') : WORDS;
      await expect(page.locator('.page-c .pb-play'), `${name} Play on the cover`).toHaveAccessibleName(/^Play ./);
      const buttons = row.locator(':scope > button, :scope > .pb-more > button');
      await expect(buttons, name).toHaveCount(words.length);
      for (let i = 0; i < words.length; i++) {
        await expect(buttons.nth(i), `${name} ${words[i]}`).toHaveAccessibleName(new RegExp(`^${words[i]}`));
        await expect(buttons.nth(i), `${name} ${words[i]} on pointing at it`).toHaveAttribute('title', words[i]);   // icons only since 3j9
      }
      // one line, nothing cut off: once the buttons have arrived (they come in one after another)
      const boxes = () => buttons.evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.top + r.height / 2, r.right]; }));
      await expect.poll(async () => { const t = (await boxes()).map((b) => b[0]); return Math.max(...t) - Math.min(...t); }, { message: `${name} one line`, timeout: 5_000 }).toBeLessThan(12);
      expect(Math.max(...(await boxes()).map((b) => b[1])), `${name} fits`).toBeLessThanOrEqual(w);
      // Share is in the row once, and no longer in More
      await expect(row.getByRole('button', { name: 'Share', exact: true }), name).toHaveCount(name === 'favourites' ? 0 : 1);
      // More drops a small card with the page's other choices; a second tap closes it
      await row.getByRole('button', { name: 'More' }).click();
      const card = page.getByRole('menu', { name: 'More' });
      await expect(card, name).toBeVisible();
      for (const item of menu) await expect(card.getByRole('menuitem', { name: new RegExp('^' + item) }).first(), `${name} menu ${item}`).toBeVisible();
      await expect(card.getByRole('menuitem', { name: 'Share', exact: true }), `${name} no Share in More`).toHaveCount(0);
      const cb = await card.boundingBox();
      expect(cb!.x, `${name} card on screen`).toBeGreaterThanOrEqual(0);
      expect(cb!.x + cb!.width, `${name} card on screen`).toBeLessThanOrEqual(w + 1);
      // it opens from its button, never from somewhere else on the page (29 Dec: it flew in from off the left edge)
      const far = async () => { const c = (await card.boundingBox({ timeout: 5_000 }))!, b = (await row.getByRole('button', { name: 'More' }).boundingBox())!; return Math.max(c.x - (b.x + b.width), b.x - (c.x + c.width)); };
      expect(await far(), `${name} card beside its button`).toBeLessThanOrEqual(24);
      await row.getByRole('button', { name: 'More' }).click();
      await expect(card, name).toBeHidden();
    }
  });
}
