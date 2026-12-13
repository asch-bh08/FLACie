import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// Home's top by the room it has (since 12 Dec, owner: three even columns, "make it even with the selected in the middle and either side even
// size"): a PC has the dial, the pick and the grid side by side; a tablet the dial and the pick with the grid under them; a phone all three stacked.
// (was: the adaptive two dials of 6 Dec.) The account gets four playlists through its shared profile first.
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

test('Home\'s top adapts to the room: three columns, then two, then one', async ({ page }) => {
  test.setTimeout(180_000);
  await seed();
  await page.setViewportSize({ width: 1920, height: 1080 });
  await signIn(page);
  const tri = page.locator('.home-tri');
  await expect(tri).toBeVisible({ timeout: 30_000 });
  for (const [w, h, want] of [[1920, 1080, 3], [1600, 900, 3], [1366, 768, 3], [1100, 800, 2], [800, 900, 2], [390, 844, 1]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(900);
    await tri.evaluate((e) => e.scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(500);
    const state = await page.evaluate(() => {
      const cols = [...document.querySelectorAll('.home-tri > .htri-col')].map((c) => c.getBoundingClientRect());
      // columns side by side on the first row: how many share the first one's top
      const across = cols.filter((r) => Math.abs(r.top - cols[0].top) < 2).length;
      return { across, dials: [...document.querySelectorAll('.odial')].filter((d) => (d as HTMLElement).offsetParent !== null).length,
        overflow: document.documentElement.scrollWidth > innerWidth + 1 };
    });
    await page.screenshot({ path: `C:/FLACie/docs/screens-b149/web-home-twin-${w}.png` });
    console.log('TRI', w, JSON.stringify(state));
    expect(state.overflow, `${w}: page scrolls sideways`).toBe(false);
    expect(state.dials, `${w}: one dial`).toBe(1);
    expect(state.across, `${w}: columns across`).toBe(want);
  }
});
