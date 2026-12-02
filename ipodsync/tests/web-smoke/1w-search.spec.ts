import { test, expect, Page } from '@playwright/test';
// (named 1w- so it runs before 2-login, whose wrong-password tests lock this address out of signing in)

// ONE APP 1b: Search on the kit: the search field is the kit pill (48 tall, r24; 44 when the window is short), the page title is the kit Title,
// the section headings are kit Sections and the kind filters kit small buttons (one on at a time).

const STATE = 'test-results/search-state.json';
test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.context().storageState({ path: STATE });
  await page.close();
});

async function open(page: Page, url: string) {
  const state = JSON.parse(require('fs').readFileSync(STATE, 'utf8'));
  await page.context().addCookies(state.cookies);
  const ws = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 20_000 }).catch(() => null);
  await page.goto(url); await ws; await page.waitForTimeout(1200);
}

// the Search page's own box is big and round, centred under the top bar, and the top bar has none there (owner, 2 Dec)
for (const [w, h, tall] of [[1366, 900, 60], [390, 640, 52]]) {
  test(`search at ${w}x${h}: the page's own box ${tall} tall, kit title and sections, filters as small buttons`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await open(page, '/search?q=aurora');
    await expect(page.locator('.topbar form.top-search')).toHaveCount(0);
    const field = await page.locator('main form.page-search').evaluate((e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(), m = e.parentElement!.getBoundingClientRect();
      return { h: r.height, r: s.borderTopLeftRadius, off: Math.abs((r.left + r.right) / 2 - (m.left + m.right) / 2) }; });
    expect(field.h).toBeCloseTo(tall, 0);
    expect(field.r).toBe(`${tall / 2}px`);
    expect(field.off).toBeLessThan(2);
    await expect(page.locator('h2.section.k-section').first()).toBeVisible();
    const size = await page.locator('h2.section.k-section').first().evaluate((e) => getComputedStyle(e).fontSize);
    // the section role from design/tokens.json (--k-type-section), not a number typed here (30 Nov: one type hierarchy)
    expect(size).toBe(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--k-type-section').trim()));
    const kinds = page.getByTestId('kinds').locator('.k-btn-sm');
    expect(await kinds.count()).toBeGreaterThan(1);
    // one button shape: the filters are rounded rectangles like every other button, not full pills
    expect(await kinds.first().evaluate((e) => getComputedStyle(e).borderTopLeftRadius)).toBe('16px');
    await kinds.nth(1).click();
    await expect(page.getByTestId('kinds').locator('.k-btn-sm.on')).toHaveCount(1);
  });
}
