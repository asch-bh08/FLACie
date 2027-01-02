import { test, expect, type Page } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 5b7 and 5d2 (1 Jan), on a slow line: Home's kept copy stands at once and the live page takes over later. Its dial turned a moment and then jumped to its end, and the side
// menu lay dark under Home's cover until the server answered. And the account's panel, opened for the first time in a browser, began as a small box by its button.
const slow = async (page: Page) => {
  const line = { lag: 0 };
  await page.routeWebSocket(/_blazor/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((m) => { if (line.lag) setTimeout(() => server.send(m), line.lag); else server.send(m); });
    server.onMessage((m) => { if (line.lag) setTimeout(() => ws.send(m), line.lag); else ws.send(m); });
  });
  await page.setViewportSize({ width: 1900, height: 950 }); await signIn(page); return line;
};
// (four playlists, or this small library has no dial)
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`, AUTH = { authorization: 'MediaBrowser Token="mock-token"', 'content-type': 'application/json' };
const seed = async () => {
  const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=40`, { headers: AUTH })).json()).Items as { Id: string; Name: string; AlbumArtist: string }[];
  const playlists = ['One', 'Two', 'Three', 'Four'].map((n, k) => ({ id: `ha${k}`, n, m: Date.now(), jf: null, tracks: items.slice(k * 5, k * 5 + 5).map((i) => ({ p: `${MOCK}/Audio/${i.Id}/stream?static=true`, t: i.Name, a: i.AlbumArtist })) }));
  const profile = { v: 2, updated: Date.now(), services: {}, favorites: [], playlists, adminGuided: true, welcomed: true };
  expect((await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=u1&client=ipodplayer`, { method: 'POST', headers: AUTH, body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(profile) }, Client: 'ipodplayer' }) })).ok).toBeTruthy();
};
const live = (page: Page) => page.locator('html[data-live]').waitFor({ state: 'attached' });

test('Home comes back as Home from the first picture, and its dial turns on to the end', async ({ page }) => {
  test.setTimeout(90_000); await seed(); const line = await slow(page);
  await page.goto('/'); await live(page); await expect(page.locator('.htri-spin').first()).toBeVisible(); await page.waitForTimeout(1500);
  await page.locator('a[href="/library"]:visible').first().click(); await expect(page).toHaveURL(/\/library$/); await page.waitForTimeout(1500);
  await expect(page.locator('.app')).not.toHaveClass(/at-home/); line.lag = 120;
  await page.evaluate(() => { const w = window as any; w.__r = []; const look = () => {
    const copy = !!document.querySelector('main.kept-page'), d = [...document.querySelectorAll('.htri-spin')].find((e) => !!e.closest('main.kept-page') === copy), a = d?.getAnimations().find((x) => /mv-dial/.test((x as CSSAnimation).animationName));
    const through = copy ? [...document.querySelectorAll('main.content:not(.kept-page) .odial-item')].filter((e) => getComputedStyle(e).visibility === 'visible').length : 0;
    w.__r.push({ t: performance.now(), copy, through, home: !!d, mark: document.querySelector('.app')!.classList.contains('at-home'), at: a ? Number(a.currentTime) : null }); requestAnimationFrame(look); }; look(); });
  await page.locator('a[href="/"]:visible').first().click(); await page.waitForTimeout(3500);
  const r: { t: number; copy: boolean; through: number; home: boolean; mark: boolean; at: number | null }[] = await page.evaluate(() => (window as any).__r);
  const kept = r.filter((x) => x.copy && x.home), to = r.findIndex((x, i) => i > 0 && r[i - 1].copy && r[i - 1].home && !x.copy);
  expect(kept.length, 'the kept copy of Home stood there').toBeGreaterThan(3); expect(kept.filter((x) => !x.mark), 'with the side menu above its cover').toHaveLength(0); expect(to, 'and the live page took over').toBeGreaterThan(0);
  expect(Math.max(...r.map((x) => x.through)), 'the live dial waits unseen: its covers showed through, every one double').toBe(0);
  const a = r[to - 1], b = r[to]; console.log(JSON.stringify({ a, b }));
  if (a.at !== null && a.at < 1100) { expect(b.at, 'the live dial is still turning').not.toBeNull(); expect(Math.abs(b.at! - a.at - (b.t - a.t)), 'from where the copy had come to').toBeLessThan(80); }
  await expect(page.locator('.app')).toHaveClass(/at-home/);
});

test('The account panel stands where it will be from its very first opening', async ({ page }) => {
  const line = await slow(page); await page.goto('/songs'); await live(page); await page.evaluate(() => localStorage.removeItem('flacie.menus')); await page.reload(); await live(page); line.lag = 250;
  await page.locator('.avatar-btn').click(); const soon = page.locator('.menu-soon'); await expect(soon).toBeAttached();
  const box = (sel: string) => page.evaluate((s) => { const e = document.querySelector<HTMLElement>(s)!, c = getComputedStyle(e); return { w: Math.round(e.offsetWidth), h: Math.round(e.offsetHeight), colour: c.backgroundColor, left: Math.round(e.offsetLeft), top: Math.round(e.offsetTop) }; }, sel);
  const first = await box('.menu-soon'); const panel = '.account-menu:not(.m-ghost)'; await expect(page.locator(panel)).toBeVisible();
  expect(first).toEqual(await box(panel));
});
