import { test, expect, type Page } from '@playwright/test';

// 4n1: faults seen while listening on a PC
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
test.beforeEach(async ({ request }) => { await request.get(`${MOCK}/__tunes?on=1`); });   // songs of 45 s
test.afterEach(async ({ request }) => { await request.get(`${MOCK}/__tunes?on=0`); });

async function songs(page: Page, w = 1440, h = 900) {
  await page.addInitScript(() => localStorage.setItem('flacie.playerTips', '3'));
  await page.setViewportSize({ width: w, height: h });
  await page.goto('/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw'); await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.goto('/songs');
  await page.locator('.track').first().locator('button.track-main').click(); await expect(page.locator('.player .bar-text')).toBeVisible();
}

const openPlayer = (page: Page) => page.getByRole('button', { name: 'Open Now Playing' }).click();

// A press opens the DJ's panel over the player; a right click (a held finger on a phone) goes to Settings → DJ. With the panel open already it stayed on top of
// that page, so the DJ button seemed to open Settings behind it.
for (const [w, h] of [[1440, 900], [390, 844]] as const)
  test(`the DJ button opens its panel or Settings, never one behind the other, at ${w}`, async ({ page }) => {
    await songs(page, w, h); await openPlayer(page);
    const dj = page.locator('.np .ls-dj:visible').first(), panel = page.locator('.dj-pop');
    await dj.click(); await expect(panel).toBeVisible();
    await page.waitForTimeout(1_000);   // (time for a page to change, if one would)
    expect(new URL(page.url()).pathname).toBe('/songs'); await expect(page.locator('.np')).toBeVisible();
    await dj.click({ button: 'right' });
    await page.waitForURL(/\/settings#dj$/); await expect(page.locator('.np')).toHaveCount(0);
    await expect(panel).toHaveCount(0);
  });

// The test covers are grey and the app's own colours are teal and orange, so any frame with a colour in it is not the song's.
for (const [name, wait] of [['read before', 0], ['still on its way', 2_500]] as const)
  test(`Now Playing is in its song's colours from its first moment, with the cover ${name}`, async ({ page }) => {
    if (wait) await page.route('**/art/**', async (r) => { await new Promise((x) => setTimeout(x, wait)); await r.continue().catch(() => {}); });
    await songs(page);
    if (!wait) await expect(page.locator('section.player')).toHaveAttribute('data-accent', 'cover', { timeout: 10_000 });
    await page.evaluate(() => {
      const seen: string[] = (window as any).__seen = []; let from = 0;
      const look = () => {
        const np = document.querySelector('.np.ls');
        if (np) {
          from ||= performance.now();
          const play = np.querySelector('.ls-play'), st = getComputedStyle(np);
          seen.push([st.getPropertyValue('--ground'), st.getPropertyValue('--np-accent'), st.backgroundColor, play ? getComputedStyle(play).backgroundColor : ''].join('|'));
        }
        if (!from || performance.now() - from < 2_000) requestAnimationFrame(look); else (window as any).__done = true;
      };
      look();
    });
    await openPlayer(page); await page.waitForFunction(() => (window as any).__done);
    const seen = await page.evaluate(() => (window as any).__seen as string[]);
    expect(seen.length).toBeGreaterThan(3);
    const coloured = seen.filter((f) => f.split('|').some((c) => { const n = (/rgba?\(([^)]+)\)/.exec(c)?.[1] ?? '').split(',').slice(0, 3).map(Number); return n.length === 3 && Math.max(...n) - Math.min(...n) > 25; }));
    expect(coloured.slice(0, 3)).toEqual([]);
    await expect(page.locator('.np')).toHaveAttribute('data-accent', 'cover', { timeout: 10_000 });
  });

for (const w of [1366, 1920])
  test(`Settings' sections stand one under another, at ${w}`, async ({ page }) => {
    await songs(page, w, 1000); await page.goto('/settings');
    await expect(page.locator('.sp > .panel.set').nth(5)).toBeVisible({ timeout: 20_000 });
    const at = await page.locator('.sp > .panel.set').evaluateAll((els) => (els as HTMLElement[]).filter((e) => e.offsetHeight > 0).map((e) => ({ left: e.offsetLeft, top: e.offsetTop, bottom: e.offsetTop + e.offsetHeight })));   // (where they are laid out: they slide in as they come into view)
    await page.screenshot({ path: `test-results/shots/settings-${w}.png`, fullPage: true });
    expect(at.length).toBeGreaterThan(5);
    expect(new Set(at.map((r) => r.left)).size).toBe(1);
    for (let i = 1; i < at.length; i++) expect(at[i].top).toBeGreaterThanOrEqual(at[i - 1].bottom);
  });

test('what was said about liking a song goes with that song', async ({ page }) => {
  await songs(page); await openPlayer(page);
  await expect(page.locator('.np .ls-names h2')).toBeVisible(); await page.waitForTimeout(1_000);
  // in the page itself, since the message only lasts 2.5 s
  const r = await page.evaluate(async () => {
    const until = async (is: () => unknown) => { const t0 = performance.now(); while (!is()) { if (performance.now() - t0 > 10_000) throw new Error('waited 10 s'); await new Promise((r) => setTimeout(r, 15)); } };
    const shown = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)].find((e) => e.getClientRects().length > 0)!;
    const title = () => document.querySelector('.np .ls-names h2')!.textContent, says = () => [...document.querySelectorAll('.says')].some((e) => /liked songs/.test(e.textContent ?? ''));
    const first = title();
    shown('.np button[aria-label$="liked songs"]').click(); await until(says); const t0 = performance.now();
    shown('.np button[aria-label^="Next"]').click(); await until(() => title() !== first);
    await new Promise((r) => setTimeout(r, 400));
    return { still: says(), after: performance.now() - t0 };
  });
  expect(r.still, `said still, ${Math.round(r.after)} ms after the press`).toBe(false);
});
