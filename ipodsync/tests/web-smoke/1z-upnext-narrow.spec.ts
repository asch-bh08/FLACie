import { test, expect } from '@playwright/test';
// owner's screenshot, 13 Nov: in the narrow Up next panel (sides swapped) the titles were squeezed to "...Baby One..." by the hidden edit buttons
test('Up next titles keep their width; the edit buttons sit over the row on hover', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1100, height: 900 });
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  const ws = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 20_000 });
  await page.goto('/artist/Hires%20Lab'); await ws; await page.waitForTimeout(600);
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  const row = page.locator('.upnext li.q-item:not(.q-played)').first();
  await expect(row).toBeVisible();
  const text = row.locator('.q-row > span').first();
  // (its width in the layout: the row itself grows a hair under the pointer)
  const width = () => text.evaluate((e) => (e as HTMLElement).offsetWidth);
  const before = await width();
  const rowW = (await row.boundingBox())!.width;
  expect(before).toBeGreaterThan(rowW * 0.55);   // the title's part of the row is most of it, with the buttons hidden
  await row.hover(); await page.waitForTimeout(300);
  expect(await width()).toBe(before);   // hovering does not squeeze it
  await expect(row.getByRole('button', { name: /Remove .* from the queue/ })).toBeVisible();
  await page.screenshot({ path: 'test-results/upnext-hover.png' });
});

// 4v8 (28 Dec): on a phone the time and the four buttons left a name some 40 px, so it broke into four lines
test.describe('on a phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 900 } });
  test('the name keeps its room beside the four buttons, and the time is still said', async ({ page }) => {
    test.setTimeout(90_000);
    // the stand-in's songs end after 3 s: this one goes on
    await page.addInitScript(() => { const op = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.loop = true; return op.call(this); }; });
    await page.goto('/login');
    await page.locator('#jf-form summary').click();
    await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
    await page.locator('#jf-form button[type="submit"]').click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'));
    const ws = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 20_000 });
    await page.goto('/artist/Hires%20Lab'); await ws; await page.waitForTimeout(600);
    await page.getByRole('link', { name: /Lab Album/ }).first().click();
    await page.locator('.tracks .track-main').first().click();
    await page.getByRole('button', { name: 'Open Now Playing' }).click(); 
    // (the tip about swiping stands in the place of the Up next line until it is read)
    await page.getByRole('button', { name: 'OK', exact: true }).click(); await page.locator('.ls-peek.ls-phone').click();
    const row = page.locator('.upnext li.q-item:not(.q-played)').first();
    await row.scrollIntoViewIfNeeded(); await expect(row).toBeVisible();
    await expect(row.locator('.q-edit button')).toHaveCount(4);
    for (const w of [360, 320, 412]) {
      await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(300);
      const a = await row.evaluate((li) => { const r = (s: string) => li.querySelector(s)!.getBoundingClientRect(); const small = li.querySelector('small')!;
        return { name: r('.q-row > span').width, lines: Math.round(small.getBoundingClientRect().height / parseFloat(getComputedStyle(small).lineHeight || '18')), said: small.innerText, over: r('.q-edit').right - innerWidth, page: document.documentElement.scrollWidth - innerWidth }; });
      console.log(w, JSON.stringify(a));
      expect(a.name).toBeGreaterThan(w * .19); expect(a.lines).toBeLessThanOrEqual(2); expect(a.said).toMatch(/\d:\d\d/); expect(a.over).toBeLessThanOrEqual(0); expect(a.page).toBeLessThanOrEqual(1);
      await page.screenshot({ path: `test-results/upnext-${w}.png` });
    }
  });
});
