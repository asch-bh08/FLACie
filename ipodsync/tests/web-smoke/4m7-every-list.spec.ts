import { test, expect, Page } from '@playwright/test';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { ownServer } from './own-server';
import { setupDone } from './setup-done';

// 4m7: every playlist of the account is in the Library and on Home, and still is after FLACie was restarted and after an update (a new install folder, the
// same saved data). What each page promises: the Playlists page has every one (yours and the public ones, then those shared with you by name); the Library's
// "All N" counts them; Home's half circle holds YOUR OWN newest 40 (Home.razor PlaylistItems: others' playlists are not on Home), each reached by turning it.
const HOME_HOLDS = 40, OWN = 44, MADE = 'Made on this page';
const AUTH = { authorization: 'MediaBrowser Token="mock-token"', 'content-type': 'application/json' };
const names = Array.from({ length: OWN }, (_, i) => `List ${String(i + 1).padStart(2, '0')}`);   // newest first
const sorted = (l: string[]) => [...l].sort();

async function seed(mock: string) {
  const items = (await (await fetch(`${mock}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=${OWN}`, { headers: AUTH })).json()).Items as any[];
  const t = Date.now() - 100_000;
  const playlists = names.map((n, i) => ({ id: `ev${i}`, n, m: t - i * 1000, jf: null, tracks: [{ p: `${mock}/Audio/${items[i % items.length].Id}/stream?static=true`, t: items[i % items.length].Name, a: items[i % items.length].Artists?.[0] ?? '' }] }));
  const profile = { v: 2, updated: Date.now(), services: {}, favorites: [], adminGuided: true, welcomed: true, playlists };
  expect((await fetch(`${mock}/DisplayPreferences/ipodplayer?userId=u1&client=ipodplayer`, { method: 'POST', headers: AUTH, body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(profile) }, Client: 'ipodplayer' }) })).ok).toBeTruthy();
  for (const q of ['name=Open%20house&public=1', 'name=Sent%20to%20you']) expect((await fetch(`${mock}/__theirs?${q}`, { method: 'POST' })).ok).toBeTruthy();   // someone else's: one public, one shared by name
}

async function everywhere(page: Page, base: string, when: string, turn = false) {
  const mine = [MADE, ...names];   // newest first
  await page.goto(base + '/playlists');
  const grids = page.locator('.pl-grid');
  await expect.poll(async () => sorted(await grids.first().locator('.card-title').allTextContents()), { message: `${when}: the Playlists page`, timeout: 30_000 }).toEqual(sorted([...mine, 'Open house']));
  await expect.poll(() => grids.nth(1).locator('.card-title').allTextContents(), { message: `${when}: shared with you` }).toEqual(['Sent to you']);
  await page.goto(base + '/library');
  await expect(page.getByRole('link', { name: `All ${mine.length + 1}`, exact: true }), `${when}: the Library counts them all`).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('main a.lib-cover[title="Sent to you"]'), `${when}: the Library shows what was shared`).toBeVisible();
  await page.goto(base + '/');
  const ring = page.locator('.htri-dial .odial-item.pl');
  await expect.poll(() => ring.evaluateAll((els) => els.map((e) => (e as HTMLElement).title)), { message: `${when}: Home's half circle`, timeout: 30_000 }).toEqual(mine.slice(0, HOME_HOLDS));
  if (!turn) return;
  // turned by the arrow keys, a cover at a time: each of them comes to the middle and is named
  const stage = page.locator('.htri-dial .odial-stage'), title = page.locator('.htri-title');
  await expect(title).toHaveText(mine[0], { timeout: 20_000 });
  await stage.focus();
  for (const n of [...mine.slice(1, HOME_HOLDS), mine[0]]) { await stage.press('ArrowRight'); await expect(title, `${when}: turning the half circle`).toHaveText(n, { timeout: 8000 }); }
}

test('every playlist is in the Library and on Home, after a restart and after an update too', async ({ page }) => {
  test.setTimeout(240_000);
  const own = await ownServer(), update = fs.mkdtempSync(path.join(os.tmpdir(), 'flacie-update-'));
  try {
    await seed(own.mock);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(own.base + '/login'); await page.locator('#jf-form summary').click();
    await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
    await page.locator('#jf-form button[type="submit"]').click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForLoadState('load'); await setupDone(page);
    // one more, made through the page, so what FLACie saves itself is in it too
    await page.goto(own.base + '/playlists'); await page.locator('html[data-live]').waitFor({ state: 'attached' });
    await expect(page.locator('.pl-grid').first().locator('.card')).toHaveCount(OWN + 1, { timeout: 30_000 });
    await page.getByRole('textbox', { name: 'New playlist name' }).fill(MADE); await page.getByRole('button', { name: 'Create' }).click();
    await page.waitForURL(/\/playlist\//, { timeout: 15_000 });
    await expect.poll(async () => JSON.stringify(await (await fetch(`${own.mock}/DisplayPreferences/ipodplayer?userId=u1&client=ipodplayer`, { headers: AUTH })).json()), { message: 'saved' }).toContain(MADE);

    await everywhere(page, own.base, 'first', true);
    // (away from the page first: one that is open loads itself again once FLACie is back, and that ended the test's own way to the next page, 27 Dec)
    await page.goto('about:blank'); await own.restart();
    await everywhere(page, own.base, 'after a restart');
    // an update: the app's files in a new folder, only the saved data is the same
    fs.cpSync(own.app, update, { recursive: true, filter: (f) => !path.basename(f).startsWith('.data') });
    await page.goto('about:blank'); await own.restart(update);
    await everywhere(page, own.base, 'after an update');
  } finally { await own.stop(); fs.rmSync(update, { recursive: true, force: true }); }
});
