import { test, expect, Page } from '@playwright/test';

// The lyrics look (owner, 9 Dec, reference: Apple Music): screenshots for checking by eye, PC and phone, and the background visualiser running.
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
}

for (const [name, w, h] of [['PC', 1440, 900], ['phone', 390, 844]] as const) {
  test(`lyrics look (${name})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await page.goto('/artist/Brass%20Monkeys');
    await page.getByRole('link', { name: /Brass Album/ }).first().click();
    await page.locator('.tracks .track-main').first().click();
    await page.locator('.player [aria-label="Full screen player"], .player [aria-label="Open Now Playing"]').first().click();
    await page.locator('[role=tab]:has-text("Lyrics"):visible, button[aria-label="Lyrics"]:visible').first().click();
    await expect(page.locator('.ls-lyrics li.cur').first()).toBeVisible({ timeout: 10000 });
    // the test song has no cover: the reference's purple and blue stand in for its colours, so the visualiser can be judged by eye
    await page.evaluate(() => setInterval(() => { const el = document.querySelector('.ls') as HTMLElement | null; if (!el) return; el.style.setProperty('--np-accent', '#7b3fe4'); el.style.setProperty('--np-accent-2', '#2b4fd8'); el.style.setProperty('--tone', '#c04fd0'); }, 100));
    await page.waitForTimeout(2500);
    const font = await page.locator('.ls-lyrics li.cur').first().evaluate((li) => getComputedStyle(li).fontFamily);
    expect(font).toContain('Archivo');
    expect(await page.locator('.ls-lyrics li.cur').first().evaluate((li) => getComputedStyle(li).fontWeight)).toBe('800');
    const canvas = page.locator('canvas.ls-aura:visible').first();
    expect(await canvas.evaluate((c: HTMLCanvasElement) => c.width > 0 && c.height > 0)).toBe(true);
    // the visualiser really paints (not a blank canvas): some pixels with colour in them
    const lit = await canvas.evaluate((c: HTMLCanvasElement) => { const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 20) n++; return n / (d.length / 4); });
    expect(lit).toBeGreaterThan(0.2);
    await page.screenshot({ path: `test-results-look/lyrics-${name}.png` });
    // the Info page: the details first, the visualisers in their own section under them
    await page.locator('.ls-side :is([role=tab], button):text-is("Info"):visible, .ls-seg [role=tab]:has-text("Info"):visible').first().click();
    await expect(page.locator('.viz-sec .graph-box').first()).toBeAttached({ timeout: 10000 });
    const order = await page.evaluate(() => { const k = document.querySelector('.info .kv-sec:not(.viz-sec)'), v = document.querySelector('.info .viz-sec'); return !!k && !!v && !!(k.compareDocumentPosition(v) & Node.DOCUMENT_POSITION_FOLLOWING); });
    expect(order).toBe(true);
    await page.waitForTimeout(800);
    await page.screenshot({ path: `test-results-look/info-look-${name}.png`, fullPage: false });
    await page.locator('.info .viz-sec').evaluate((e) => (e.querySelector('canvas, .bars') ?? e).scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(800);
    await page.screenshot({ path: `test-results-look/info-viz-${name}.png` });
  });
}
