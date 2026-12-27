import { test, expect, type Page } from '@playwright/test';
import { playerOptions } from './player-options';

// Together (owner, 18 Dec, 2h0: "…"):
// an invite waits on Together under Library (a red dot on its tile) after "Not now"; put away it goes. On a live station, More has "Invite to ..."
// beside Share, which opens Together with the people list showing.
const wav = (() => { const n = 8000 * 360, h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + n, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(8000, 24); h.writeUInt32LE(8000, 28); h.writeUInt16LE(1, 32); h.writeUInt16LE(8, 34); h.write('data', 36); h.writeUInt32LE(n, 40); return Buffer.concat([h, Buffer.alloc(n, 128)]); })();
async function signIn(page: Page, user: string) {
  await page.route(/\/stream\?p=/, (route) => {
    const m = /bytes=(\d+)-(\d*)/.exec(route.request().headers()['range'] ?? ''); const from = m ? +m[1] : 0, to = m && m[2] ? Math.min(+m[2], wav.length - 1) : wav.length - 1;
    return route.fulfill({ status: m ? 206 : 200, body: wav.subarray(from, to + 1), headers: { 'content-type': 'audio/wav', 'accept-ranges': 'bytes', ...(m ? { 'content-range': `bytes ${from}-${to}/${wav.length}` } : {}) } });
  });
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill(user); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForTimeout(1500);
}


test('Together: invites wait there, a red dot on Library, and Invite in More', async ({ browser }) => {
  test.setTimeout(180_000);
  const a = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const b = await (await browser.newContext({ viewport: { width: 360, height: 780 } })).newPage();
  await signIn(b, 'listener'); await b.goto('/songs'); await b.waitForTimeout(1500);
  await signIn(a, 'tester');
  const to = (await (await a.request.get('/api/people', { headers: { 'X-Emby-Token': 'mock-token' } })).json())[0].id;
  const r = await a.request.post('/api/invites', { headers: { 'Content-Type': 'application/json', 'X-Emby-Token': 'mock-token' }, data: { to, kind: 'jam', what: 'g1', name: "tester's Jam" } });
  expect(r.status()).toBe(200);
  // the notice drops in; Not now puts it on Together instead of throwing it away
  const note = b.getByTestId('invite-notice');
  await expect(note).toBeVisible({ timeout: 10_000 });
  await note.getByRole('button', { name: 'Not now' }).click();
  await expect(note).toHaveCount(0);
  await b.goto('/library');
  const tile = b.locator('a.lib-tile[href="/together"]');
  await expect(tile).toContainText('1 invite waiting');
  await expect(tile.locator('.tg-dot')).toBeVisible();
  await tile.click();
  await expect(b).toHaveURL(/\/together$/);
  const card = b.getByTestId('together-invite');
  await expect(card).toContainText("tester's Jam");
  await expect(card).toContainText('tester · Jam');
  await b.waitForTimeout(1500); await b.screenshot({ path: 'test-results/2h0-together-360.png' });
  // the phone's side: the same list, with seen
  const h = { 'X-Emby-Token': 'mock-token-listener' };
  const got = await (await b.request.get('/api/invites', { headers: h })).json();
  expect(got.invites[0]).toMatchObject({ from: 'tester', kind: 'jam', name: "tester's Jam", seen: true });
  // put away: gone, and the empty line says where invites will be
  await card.getByRole('button', { name: "Put away the invite to tester's Jam" }).click();
  await expect(card).toHaveCount(0);
  await expect(b.locator('.lib-empty-line')).toContainText('it waits here');
  expect(await b.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  // on a live station, More has Invite beside Share: it opens Together with the people showing
  await a.goto('/stations');
  await a.locator('.st-tile').first().click({ timeout: 30_000 });
  await expect(a.getByTestId('station-strip')).toBeVisible({ timeout: 15_000 });
  const moreBtn = a.getByRole('button', { name: 'More options' }).filter({ visible: true }).first();
  if (!(await moreBtn.isVisible().catch(() => false))) await a.locator('button.bar-song[data-np]').click();
  await moreBtn.click();
  // (a station that names its song has the song's menu, the player's rows under Player options; one that names none has those rows at once)
  await playerOptions(a);
  const inv = a.getByRole('menuitem', { name: /^Invite to / });
  await expect(inv).toBeVisible();
  await inv.click();
  await expect(a).toHaveURL(/\/together\?invite=true/);
  await expect(a.getByRole('dialog', { name: /^Invite to / })).toContainText('listener');
});
