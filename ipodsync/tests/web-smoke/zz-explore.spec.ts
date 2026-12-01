import { test, expect, Page } from '@playwright/test';

const OUT = 'C:/Users/ashle/AppData/Local/Temp/claude/f58f20f74c2db0a7/56b6fdf1-d8d6-4e69-85bb-8eb047fc4269/scratchpad/';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForTimeout(1500);
}

test('explore', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const name = 'Rim ' + Date.now().toString().slice(-6);
  await page.goto('/playlists');
  await page.waitForTimeout(1500);
  await page.getByRole('textbox', { name: 'New playlist name' }).fill(name);
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page).toHaveURL(/\/playlist\//, { timeout: 15_000 });
  await page.goto('/search?q=' + encodeURIComponent('heads will roll'));
  const top = page.getByRole('region', { name: 'Top result' });
  await expect(top.locator('.sr-hero-title')).toHaveText('Heads Will Roll', { timeout: 45_000 });
  await top.getByRole('button', { name: 'More for Heads Will Roll' }).click();
  await page.getByRole('menuitem', { name: 'Add to playlist' }).click();
  await page.getByRole('menuitem', { name: `Add to ${name}` }).click();
  await page.goto('/search?q=' + encodeURIComponent('heads will roll'));
  await expect(top.locator('.sr-hero-title')).toHaveText('Heads Will Roll', { timeout: 45_000 });
  await page.waitForTimeout(2000);
  await page.mouse.move(5, 5);
  const box = (await top.boundingBox())!;
  const clip = { x: Math.max(0, box.x - 20), y: Math.max(0, box.y - 20), width: box.width + 40, height: box.height + 40 };
  await page.screenshot({ path: OUT + 'rim-1-plain.png', clip });
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(400);
  await page.screenshot({ path: OUT + 'rim-2-hover.png', clip });
  await page.mouse.move(5, 5);
  await top.locator('.sr-cover').focus();
  await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');
  await page.waitForTimeout(300);
  await page.screenshot({ path: OUT + 'rim-3-focus-cover.png', clip });
  const info = await page.evaluate(() => {
    const out: string[] = [];
    const hero = document.querySelector('.sr-hero.sr-best') as HTMLElement;
    const cs = getComputedStyle(hero);
    out.push(`hero border ${cs.borderTopWidth} ${cs.borderTopStyle} ${cs.borderTopColor} outline ${cs.outlineStyle} ${cs.outlineColor} shadow ${cs.boxShadow}`);
    const a = document.activeElement as HTMLElement;
    const fs = getComputedStyle(a);
    out.push(`focused ${a.className} outline ${fs.outlineStyle} ${fs.outlineWidth} ${fs.outlineOffset} ${fs.outlineColor} radius ${fs.borderRadius}`);
    for (let e: HTMLElement | null = a.parentElement; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.overflowX !== 'visible' || s.overflowY !== 'visible' || s.contain !== 'none' || s.clipPath !== 'none') out.push(`clipper ${e.tagName}.${e.className} ${s.overflowX}/${s.overflowY} contain=${s.contain} clip=${s.clipPath}`);
    }
    return out.join('\n');
  });
  console.log(info);
  // press Tab through the card, picture each
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Tab');
    await page.waitForTimeout(200);
    const d = await page.evaluate(() => { const a = document.activeElement as HTMLElement; const s = getComputedStyle(a); return `${a.tagName}.${a.className} ${s.outlineStyle} ${s.outlineOffset} ${s.outlineColor}`; });
    console.log('tab', i, d);
    await page.screenshot({ path: OUT + `rim-4-tab${i}.png`, clip });
  }
});
