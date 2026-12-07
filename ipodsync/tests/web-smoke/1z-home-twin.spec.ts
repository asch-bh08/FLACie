import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// Home's adaptive circle selector (owner, 6 Dec): with Quick picks AND playlists, a wide screen has two dials with the picked one's cover, name and
// songs between them; narrower, the name and songs only between; narrower, the two dials with the text below; then the one dial with its name and
// songs at its sides; narrowest, the one dial with the text below. The account gets four playlists through its shared profile first.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
const AUTH = { authorization: 'MediaBrowser Token="mock-token"', 'content-type': 'application/json' };

async function seed() {
  const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=120`, { headers: AUTH })).json()).Items as any[];
  const song = (i: number) => ({ p: `${MOCK}/Audio/${items[i].Id}/stream?static=true`, t: items[i].Name, a: items[i].Artists?.[0] ?? items[i].AlbumArtist });
  const pl = (id: string, n: string, from: number, k: number) => ({ id, n, m: Date.now(), jf: null, tracks: Array.from({ length: k }, (_, i) => song(from + i)) });
  const profile = { v: 2, updated: Date.now(), services: {}, favorites: [], playlists: [pl('tw1', 'Late Night Drive', 2, 8), pl('tw2', 'Gym Mix', 12, 6), pl('tw3', 'Sunday', 20, 5), pl('tw4', 'Throwbacks', 28, 7)], adminGuided: true, welcomed: true };
  const r = await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=u1&client=ipodplayer`, { method: 'POST', headers: AUTH, body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(profile) }, Client: 'ipodplayer' }) });
  expect(r.ok).toBeTruthy();
}

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
  if (new URL(page.url()).pathname === '/') await setupDone(page);
}

test('the selector adapts to the room: two dials, then one', async ({ page }) => {
  test.setTimeout(180_000);
  await seed();
  await page.setViewportSize({ width: 1920, height: 1080 });
  await signIn(page);
  const host = page.locator('.odial-host');
  await expect(host).toBeVisible({ timeout: 30_000 });
  await expect(host).toHaveClass(/has-twin/, { timeout: 30_000 });
  for (const [w, h, want] of [[1920, 1080, 'twin-art'], [1600, 900, 'twin-text'], [1366, 768, 'twin-below'], [1100, 800, 'solo-side'], [800, 900, 'solo'], [390, 844, 'solo']] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(900);
    await host.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(500);
    const state = await page.evaluate(() => {
      const vis = (s: string) => { const e = document.querySelector(s) as HTMLElement | null; return !!e && e.offsetParent !== null && e.getBoundingClientRect().width > 0; };
      const hostW = document.querySelector('.odial-host')!.getBoundingClientRect().width;
      return { hostW, twin: vis('.odial-twin'), solo: vis('.odial-host > .odial.solo'), art: vis('.odial-centre .ocap-art'), centre: vis('.odial-centre'),
        overflow: document.documentElement.scrollWidth > innerWidth + 1 };
    });
    await page.screenshot({ path: `C:/FLACie/docs/screens-b149/web-home-twin-${w}.png` });
    console.log('TWIN', w, JSON.stringify(state));
    if (w <= 800) console.log('BAND', w, await page.evaluate(() => { const out: string[] = []; for (let y = 560; y < innerHeight - 60; y += 30) { const e = document.elementFromPoint(innerWidth / 2, y) as HTMLElement; out.push(y + ':' + (e ? e.tagName + '.' + String(e.className).slice(0, 60) + ' < ' + String((e.parentElement as HTMLElement)?.className).slice(0, 40) : '-')); } return out.join(' | '); }));
    expect(state.overflow, `${w}: page scrolls sideways`).toBe(false);
    expect(state.twin || state.solo, `${w}: a selector shows`).toBe(true);
    expect(state.twin && state.solo, `${w}: only one set shows`).toBe(false);
  }
});
