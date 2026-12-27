import { test, expect, Page } from '@playwright/test';

// 4l1, part 3 (27 Dec): the first 32 KB of the songs in sight and up next are kept by the server once the list is at rest, so a tapped one begins without
// waiting for the music server. (Pages asked for ahead: 4l1-page-ahead.spec.ts. Back shows the page as it was: 4l1-kept-pages.spec.ts.)
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
// (two people hardly any other test signs in as: the starts are kept per person for ten minutes, and those of a test before this one are not asked for again)
async function signIn(page: Page, name: string) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill(name);
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}
const open = async (page: Page, to: string) => { await page.goto(to); await page.locator('html[data-live]').waitFor({ state: 'attached' }); };

test('songs in sight have their first bytes at once, whole and in order, and nothing is sent ahead to the page', async ({ page, request }) => {
  await signIn(page, 'sharer');
  try {
    await request.get(`${MOCK}/__tunes?on=1`);
    await request.post(`${MOCK}/__reset`);
    const starts = page.waitForResponse((r) => /\/stream\/starts\?/.test(r.url()) && new URL(r.url()).searchParams.getAll('p').length > 2);
    await open(page, '/songs'); await page.locator('.track[data-song]').first().waitFor();
    const r = await starts; expect(r.status()).toBe(204);
    const asked = new URL(r.url()).searchParams.getAll('p'); expect(asked.length).toBeGreaterThan(2); expect(asked.length).toBeLessThanOrEqual(16);
    type Ask = { id: string; range: string }; const small = async () => ((await (await request.get(`${MOCK}/__streamlog`)).json()) as Ask[]).filter((x) => x.range === 'bytes=0-32767');
    await expect.poll(async () => { const a = (await small()).length; await page.waitForTimeout(400); return a > 1 && a === (await small()).length; }, { timeout: 15_000 }).toBe(true);
    const ids = (await small()).map((x) => x.id); expect(new Set(ids).size).toBe(ids.length);   // each once
    const song = asked.find((p) => ids.slice(1).some((id) => p.includes(`/Audio/${id}/`)))!; expect(song).toBeTruthy();
    // the music server now takes 1.5 s to begin: the first bytes do not wait for it, and what comes is the song, byte for byte
    await request.get(`${MOCK}/__stream?first=1500`);
    const got = await page.evaluate(async (p) => {
      const t0 = performance.now(), r = await fetch('/stream?p=' + encodeURIComponent(p)), rd = r.body!.getReader(); let first = 0, n = 0; const all: Uint8Array[] = [];
      for (;;) { const { done, value } = await rd.read(); if (done) break; first ||= performance.now() - t0; all.push(value!); n += value!.length; }
      const whole = new Uint8Array(n); let at = 0; for (const x of all) { whole.set(x, at); at += x.length; }
      const hash = async (b: Uint8Array) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b as any))].join();
      const again = new Uint8Array(await (await fetch('/stream?wave=1&p=' + encodeURIComponent(p))).arrayBuffer());   // (straight from the music server)
      return { first, n, said: +(r.headers.get('content-length') || 0), same: await hash(whole) === await hash(again) };
    }, song);
    console.log(`first bytes after ${Math.round(got.first)} ms, the music server took 1500`);
    expect(got.first).toBeLessThan(1000); expect(got.n).toBeGreaterThan(32768); expect(got.n).toBe(got.said); expect(got.same).toBe(true);
  } finally { await request.get(`${MOCK}/__stream`); await request.get(`${MOCK}/__tunes`); }
});

test('the songs up next have their first bytes too, also those not on the screen', async ({ page, request }) => {
  await signIn(page, 'guest');
  await open(page, '/songs'); await page.locator('.track[data-song]').first().waitFor(); await page.waitForTimeout(500);
  await request.post(`${MOCK}/__reset`);
  // no song of the list is in sight any more: what is asked for now is only what is up next
  await page.locator('.track .track-main').nth(1).click(); await expect.poll(() => page.evaluate(() => (window as any).__flaciePlayingAt || 0), { timeout: 15_000 }).toBeGreaterThan(0);
  await open(page, '/settings');
  await page.evaluate(() => fetch('/stream/starts'));
  const starts = async () => new Set(((await (await request.get(`${MOCK}/__streamlog`)).json()) as { id: string; range: string }[]).filter((x) => /^bytes=0-\d+$/.test(x.range)).map((x) => x.id)).size;
  await expect.poll(starts, { timeout: 15_000 }).toBeGreaterThan(1);
});
