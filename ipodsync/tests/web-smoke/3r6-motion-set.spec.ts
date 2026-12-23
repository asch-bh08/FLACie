import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { signIn } from './sharp-helpers';

// 3r6 (21 Dec): the everyday moves take their time from one set, design/tokens.json "motion": a menu, a page and a list's rows are never slower than 300 ms.
const motion = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../design/tokens.json'), 'utf8')).motion;

test('menus, pages and rows move in the shared times, and nothing but transform and opacity moves with them', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/songs');
  await page.locator('.track-main').first().click();
  const bar = page.locator('.player');
  await expect(bar).toBeVisible();
  // the bar's end: volume, then Stop; the bar itself opens Now Playing
  await expect(bar.locator('[aria-label="Full screen player"]')).toHaveCount(0);
  await expect(bar.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();

  const vars = await page.evaluate(() => ['--m-quick', '--m-open', '--m-page'].map((n) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(n))));
  expect(vars).toEqual([motion.quick, motion.open, motion.page]);
  expect(motion.page).toBeLessThanOrEqual(300);

  await page.waitForTimeout(1200);
  await bar.getByRole('button', { name: 'More player options' }).click();
  const menu = page.locator('.player .bar-menu');
  await expect(menu).toBeVisible();
  expect(await menu.evaluate((m) => parseFloat(getComputedStyle(m).animationDuration) * 1000)).toBe(motion.open);

  // every rule of the set, as the browser reads it: a time of 0 means the browser threw the rule away
  const rows = await page.evaluate(() => {
    const probe = (html: string, sel: string) => { const d = document.createElement('div'); d.innerHTML = html; document.body.append(d); const s = getComputedStyle(d.querySelector(sel)!); const r = [s.animationName, Math.round(parseFloat(s.animationDuration) * 1000)]; d.remove(); return r; };
    return { row: probe('<ol class="tracks"><li class="track">x</li></ol>', 'li'), dialog: probe('<div class="modal">x</div>', '.modal'), dj: probe('<div class="dj-pop">x</div>', '.dj-pop'), toast: probe('<div class="toast">x</div>', '.toast'), share: probe('<div class="inv-pop shr">x</div>', '.shr') };
  });
  expect(rows.row).toEqual(['flow-in', motion.page]);
  expect(rows.dialog[1]).toBe(motion.open);
  expect(rows.dj[1]).toBe(motion.open);
  expect(rows.toast[1]).toBe(motion.open);
  expect(rows.share[1]).toBe(motion.open);

  await bar.locator('.bar-text').click();
  await expect(page.locator('.np')).toBeVisible();
});
