import { test, expect, Page } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 3q8 (22 Dec): an iPhone held sideways, what opens over a page: the menu, the account menu, a song's menu, the Sound and More pop-ups, and the full-window pages.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
const E = { top: 0, bottom: 21, left: 59, right: 59 };

/** What can be tapped now (its middle is really it) with its middle in the notch's or the corners' room. */
const covered = (page: Page) => page.evaluate((e) => [...document.querySelectorAll('button, a[href], input, [role="slider"], [role="menuitem"]')].flatMap((el) => {
  const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  if (r.width < 2 || r.height < 2 || x < 0 || y < 0 || x > innerWidth || y > innerHeight || (x >= e.left && x <= innerWidth - e.right)) return [];
  // (a tile at the end of a row that slides sideways comes out from there with a push)
  for (let p = el.parentElement; p; p = p.parentElement) if (p.scrollWidth > p.clientWidth + 8 && /auto|scroll/.test(getComputedStyle(p).overflowX)) return [];
  const hit = document.elementFromPoint(x, y); if (!hit || !(el.contains(hit) || hit.contains(el))) return [];
  return [`${el.getAttribute('aria-label') || el.textContent?.trim().slice(0, 30) || el.className} at ${Math.round(x)},${Math.round(y)}`];
}), E);

test.use({ actionTimeout: 6000 });
test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 852, height: 393 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride' as any, { insets: E } as any);
  await signIn(page);
});

test('the other pages', async ({ page }) => {
  const wrong: string[] = [];
  // the strip of what plays on another device (the mock's phone): shown while this one does not play
  await page.request.get(`${MOCK}/__sessions?on=1`);
  try {
    await page.goto('/songs');
    await expect(page.locator('.remote-now')).toBeVisible({ timeout: 15_000 });
    for (const b of await covered(page)) wrong.push(`Listening on: ${b}`);
    expect((await page.locator('.remote-now .rn-text').boundingBox())!.x).toBeGreaterThanOrEqual(E.left);
  } finally { await page.request.get(`${MOCK}/__sessions?on=0`); }
  for (const p of ['/radio', '/jam', '/together', '/devices', '/account', '/import', '/downloads', '/favorites']) {
    await page.goto(p); await page.waitForTimeout(600);
    for (const b of await covered(page)) wrong.push(`${p}: ${b}`);
  }
  expect(wrong.join('\n')).toBe('');
});

test('menus and pop-ups', async ({ page }) => {
  const wrong: string[] = [];
  const look = async (name: string) => { await page.waitForTimeout(600); for (const b of await covered(page)) wrong.push(`${name}: ${b}`); };
  await page.goto('/songs');
  await page.locator('.top-burger').click(); await look('menu');
  await page.goto('/songs'); await page.locator('.top-account button').first().click(); await look('account');
  await page.goto('/songs'); await page.locator('.track button[aria-label^="More for"]').first().click(); await look('song menu');
  await page.goto('/songs'); await expect(page.locator('html')).toHaveAttribute('data-live', ''); await page.evaluate(() => (window as any).flacie.djHold.ask()); await expect(page.locator('.djh-card')).toBeVisible(); await look('DJ helper');
  await page.goto('/songs'); await page.locator('.track button.track-main').first().click(); await page.locator('.player .bar-song').click();
  await expect(page.locator('.ls')).toBeVisible(); await page.waitForTimeout(700);
  await page.locator('.ls-dock .ls-volpill .snd-speaker').click(); await expect(page.locator('.ls-volpill-pop')).toBeVisible(); await look('Sound');
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  await page.locator('.ls-dock .ls-more-btn').click(); await look('More');
  expect(wrong.join('\n')).toBe('');
});
