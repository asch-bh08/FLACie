import { test, expect, Page } from '@playwright/test';

// A Jam keeps its devices on the same moment of the song (3h2): when it starts, after a pause and play again, and after one device falls behind by itself.
// Two real browsers in one Jam, the second on a slow line; what is measured is the sound each is playing, against the group's own clock (the mock's).
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;

async function signInAs(page: Page, user: string) {
  await page.goto('/login'); await page.locator('#jf-form summary').click();
  await page.locator('#user').fill(user); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForTimeout(1000);
}
/** How far this browser's sound is from where the group is now, in ms (null: no sound). */
async function off(page: Page): Promise<number | null> {
  const s = await page.evaluate(async () => { const p = await (window as any).flacie.placeNow(); return p[0] < 0 ? null : { pos: p[0] as number, at: Date.now() }; });
  if (!s) return null;
  const g = (await (await page.request.get(`${MOCK}/__jam`)).json()).groups[0], now = Date.now();
  return Math.round(s.pos - (g.at - (now - s.at)));
}
// where the test is when something fails: the seconds since it began, and the group's place in the song (120 s long) with whether it plays
let began = 0;
const now = async (page: Page) => { const g = (await (await page.request.get(`${MOCK}/__jam`)).json()).groups[0]; return `${Math.round((Date.now() - began) / 1000)} s in, the group ${g ? `at ${Math.round(g.at / 1000)} s, ${g.on ? 'playing' : 'paused'}` : 'gone'}`; };
const inLine = async (page: Page, who: string, timeout: number) => {
  let last: number | null = null;
  await expect(async () => { last = await off(page); expect(last, `${who} has sound (${last === null ? await now(page) : ''})`).not.toBeNull(); expect(Math.abs(last!), `${who} off by ${last} ms`).toBeLessThan(150); }).toPass({ timeout, intervals: [400] });
  return last!;
};

// The server keeps the start of a song it has read ahead, per account, for ten minutes; a 3 s test song is kept whole. An earlier spec on the same
// machine left Lab 1 that way, so the tester was given 3 s of it while the listener got 150 s: it ended, and there was nothing left to pause (red on
// GitHub, 23 Dec). Reading ahead again, with the long songs on, puts what is true now in its place.
async function readAhead(page: Page, ...ids: string[]) {
  for (const id of ids) await expect.poll(async () => (await page.request.get(`/stream?p=${encodeURIComponent(`${MOCK}/Audio/${id}/stream?static=true`)}&pre=1`)).status(), { message: `${id} read ahead`, timeout: 60_000 }).toBeLessThan(300);
}

// (a test that ran out of time has lost its own `request`: cleaned up here, so the retry and the specs after it start clean)
test.afterEach(async ({ request }) => { await request.get(`${MOCK}/__jam?on=0`); await request.get(`${MOCK}/__tunes?on=0`); });

test('two devices in a Jam stay on the same moment: at the start, after pause and play, and after a stall', async ({ browser, request }) => {
  test.setTimeout(300_000);   // (two sign-ins and a Jam on a busy machine: 200 s ran out on GitHub in the middle of a step, 23 Dec)
  began = Date.now();
  await request.get(`${MOCK}/__tunes?on=1`);   // songs of 45 s and more, not 3
  await request.get(`${MOCK}/__jam?on=1&lag=150`);
    const a = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    const b = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    // the second device's line to FLACie: 120 ms each way, like a phone out of the house
    let lost = false; const cut: (() => void)[] = [];
    await b.routeWebSocket(/_blazor/, (ws) => { if (lost) { void ws.close(); return; } cut.push(() => void ws.close()); const s = ws.connectToServer(); ws.onMessage((m) => { setTimeout(() => s.send(m), 120); }); s.onMessage((m) => { setTimeout(() => ws.send(m), 120); }); });
    for (const p of [a, b]) await p.addInitScript(() => { const op = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { (window as any).__sound = this; return op.call(this); };
      const keep = (window as any).__media = {} as any, set = navigator.mediaSession.setActionHandler.bind(navigator.mediaSession); navigator.mediaSession.setActionHandler = (k: any, f: any) => { keep[k] = f; set(k, f); }; });
    await signInAs(b, 'listener'); await signInAs(a, 'tester');
    await readAhead(a, 'h1', 'h2');
    await expect.poll(async () => { const j = await (await request.get(`${MOCK}/__jam`)).json(); return (j.sockets.tester ?? 0) > 0 && (j.sockets.listener ?? 0) > 0; }, { timeout: 90_000, intervals: [1000] }).toBe(true);
    // the tester plays the long song and starts a Jam with it; the listener joins
    await a.goto('/artist/Hires%20Lab'); await a.getByRole('link', { name: /Lab Album/ }).first().click();
    await a.locator('.tracks .track-main').first().click();
    await expect(a.locator('.player')).toBeVisible();
    await a.evaluate(() => (window as any).Blazor.navigateTo('/jam'));
    await a.getByRole('button', { name: /Start a Jam/ }).click();
    await expect(a.getByRole('list', { name: 'In the Jam' })).toContainText('tester', { timeout: 20_000 });
    await b.goto('/jam');
    await b.getByRole('button', { name: /Join/ }).first().click();
    await expect(b.getByRole('list', { name: 'In the Jam' })).toContainText('listener', { timeout: 20_000 });

    const said: string[] = [];
    said.push(`start: ${await inLine(a, 'tester', 25_000)} / ${await inLine(b, 'listener', 25_000)}`);

    for (let i = 0; i < 2; i++) {
      await a.locator('.player').getByRole('button', { name: 'Pause' }).first().click();
      await expect.poll(() => off(b), { timeout: 10_000 }).toBeNull();
      await a.waitForTimeout(900);
      await a.locator('.player').getByRole('button', { name: 'Play', exact: true }).first().click();
      await a.waitForTimeout(3_000);   // (a second on it looks where it is, and puts itself right)
      said.push(`pause ${i + 1}: ${await inLine(a, 'tester', 6_000)} / ${await inLine(b, 'listener', 6_000)}`);
    }

    // the listener falls 1.5 s behind by itself, as a stall does: back in line without anyone pressing anything
    await b.evaluate(() => { (window as any).__sound.currentTime -= 1.5; });
    expect(Math.abs((await off(b)) ?? 9999)).toBeGreaterThan(1000);
    said.push(`stall: listener ${await inLine(b, 'listener', 20_000)}`);

    // the listener's line to Jellyfin breaks and the tester pauses meanwhile: nobody told the listener, yet once the line is back it is paused too, and in line after Play
    await request.get(`${MOCK}/__jam?drop=listener&hold=2500`);
    await a.waitForTimeout(500);
    await a.locator('.player').getByRole('button', { name: 'Pause' }).first().click();
    await a.waitForTimeout(1000);
    expect(await b.evaluate(() => (window as any).__sound.paused), 'the pause was not heard').toBe(false);
    await expect.poll(() => b.evaluate(() => (window as any).__sound.paused), { timeout: 25_000 }).toBe(true);
    await a.waitForTimeout(1500);
    await a.locator('.player').getByRole('button', { name: 'Play', exact: true }).first().click();
    await a.waitForTimeout(3_000);
    said.push(`line back: ${await inLine(a, 'tester', 10_000)} / ${await inLine(b, 'listener', 10_000)}`);

    // the listener's lock screen (24 Dec): its pause and play are the group's, so both stop and both go on in line
    await b.evaluate(() => (window as any).__media.pause());
    await expect.poll(() => off(a), { timeout: 10_000 }).toBeNull(); await expect.poll(() => off(b), { timeout: 10_000 }).toBeNull();
    await b.evaluate(() => (window as any).__media.play()); await a.waitForTimeout(3_000);
    said.push(`lock screen: ${await inLine(a, 'tester', 10_000)} / ${await inLine(b, 'listener', 10_000)}`);

    // the listener's own line to FLACie breaks (its Wi-Fi) and the tester pauses meanwhile: once the page is back it is paused too (24 Dec)
    // (offline as well: with only its live line cut the page went on by plain requests, and heard the pause)
    await b.context().setOffline(true); lost = true; for (const c of cut.splice(0)) c();
    await a.waitForTimeout(1500);
    await a.locator('.player').getByRole('button', { name: 'Pause' }).first().click(); await expect.poll(() => off(a), { timeout: 10_000 }).toBeNull();
    expect(await b.evaluate(() => (window as any).__sound.paused), 'the pause was not heard without a line').toBe(false);
    lost = false; await b.context().setOffline(false);
    await expect.poll(() => b.evaluate(() => (window as any).__sound.paused), { timeout: 45_000 }).toBe(true);
    await a.waitForTimeout(1500); await a.locator('.player').getByRole('button', { name: 'Play', exact: true }).first().click(); await a.waitForTimeout(3_000);
    said.push(`Wi-Fi back: ${await inLine(a, 'tester', 10_000)} / ${await inLine(b, 'listener', 10_000)}`);

    // the listener reloads the page: still in the Jam, the same song in line again, and its Pause is the group's
    await b.reload(); await b.waitForLoadState('load');
    said.push(`reload: listener ${await inLine(b, 'listener', 30_000)}`);
    await b.locator('.player').getByRole('button', { name: 'Pause' }).first().click();
    await expect.poll(() => off(a), { timeout: 10_000 }).toBeNull();
    console.log(`off by (ms), ${said.join('; ')}; ${await now(a)}`);
    test.info().annotations.push({ type: 'off', description: said.join('; ') });
    (await import('node:fs')).mkdirSync('test-results', { recursive: true }); (await import('node:fs')).writeFileSync('test-results/jam-in-line.txt', said.join('\n'));
});
