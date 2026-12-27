import { test, expect, type Page } from '@playwright/test';

// Invites (owner, 17 Dec, 2c6: "…"): the tester joins a live station, opens
// Invite, invites "listener" one by one; the listener's open page gets the notice at once and Join puts them on the same station. The phone's side
// (/api/people, /api/invites, the open line /api/invites/wait) is checked with the listener's Jellyfin token, as the phone sends it.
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

test('invite someone to a live station: the list, Sent, their notice, Join', async ({ browser }) => {
  test.setTimeout(180_000);
  const a = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const b = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await signIn(b, 'listener'); await b.goto('/songs'); await b.waitForTimeout(1500);
  await signIn(a, 'tester');
  await a.goto('/stations');
  await a.locator('.st-tile').first().click({ timeout: 30_000 });
  await expect(a.getByTestId('station-strip')).toBeVisible({ timeout: 15_000 });
  const station = (await a.locator('.st-tile.on, .np .ls-title').first().getAttribute('data-station').catch(() => null));
  await a.getByTestId('invite').click();
  const pop = a.getByRole('dialog', { name: /Invite to / });
  await expect(pop).toBeVisible();
  await expect(pop).toContainText('listener');
  await expect(pop).not.toContainText('tester');                       // nobody invites themselves
  await a.waitForTimeout(500); await a.screenshot({ path: 'test-results/inv-list.png' });
  await pop.getByRole('button', { name: 'Invite listener' }).click();
  await expect(pop.getByRole('button', { name: 'Invite sent to listener' })).toBeVisible();
  await a.screenshot({ path: 'test-results/inv-sent.png' });

  // the listener's page, already open on Songs, hears of it at once
  const note = b.getByTestId('invite-notice');
  await expect(note).toBeVisible({ timeout: 10_000 });
  await expect(note).toContainText('tester invited you');
  await b.waitForTimeout(700); await b.screenshot({ path: 'test-results/inv-notice-390.png' });
  // nothing cut off at a phone's width
  const cut = await note.evaluate((n) => [...n.querySelectorAll('*')].some((e) => (e as HTMLElement).scrollWidth > (e as HTMLElement).clientWidth + 1 && getComputedStyle(e).overflow !== 'visible'));
  expect(cut).toBe(false);
  await note.getByRole('button', { name: 'Join' }).click();
  await expect(b.getByTestId('station-strip')).toBeVisible({ timeout: 15_000 });
  await expect(note).toBeHidden();
  await expect(a.getByTestId('station-strip')).toContainText('listener', { timeout: 20_000 });   // both on the one station
  void station;

  // the phone's side: the same people and the open line, with the listener's Jellyfin token
  const h = { 'Content-Type': 'application/json', 'X-Emby-Token': 'mock-token-listener' };
  const people = await (await b.request.get('/api/people', { headers: h })).json();
  const names = people.map((p: any) => p.name);
  // (another test may have signed someone else in on this server before: everyone but oneself, not only these two)
  expect(names).toContain('tester'); expect(names).not.toContain('listener');
  const waited = b.request.get('/api/invites/wait?seen=', { headers: h, timeout: 30_000 });
  const t0 = Date.now();
  const r = await a.request.post('/api/invites', { headers: { 'Content-Type': 'application/json', 'X-Emby-Token': 'mock-token' }, data: { to: (await (await a.request.get('/api/people', { headers: { 'X-Emby-Token': 'mock-token' } })).json()).find((p: any) => p.name === 'listener').id, kind: 'jam', what: 'g1', name: "tester's Jam" } });
  expect(r.status()).toBe(200);
  const got = await (await waited).json();
  expect(Date.now() - t0).toBeLessThan(5_000);
  expect(got.invites[0]).toMatchObject({ from: 'tester', kind: 'jam', name: "tester's Jam" });
  expect((await b.request.post(`/api/invites/${got.invites[0].id}/dismiss`, { headers: h })).status()).toBe(204);
});
