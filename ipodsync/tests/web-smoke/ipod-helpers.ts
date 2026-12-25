import { expect, Page } from '@playwright/test';

/** The highlight of a wheel iPod's list on the row that starts with this name (from the top of the list; the lists differ per model). */
export async function toRow(page: Page, name: string) {
  const at = async () => ((await page.locator('[data-testid=ipod-row].sel .lcd-label').textContent()) ?? '').trim();
  const step = async (key: string) => { const was = await at(); await page.keyboard.press(key); for (let i = 0; i < 6 && (await at()) === was; i++) await page.waitForTimeout(50); return (await at()) !== was; };
  if ((await at()).startsWith(name)) return;
  while (await step('ArrowUp')) { if ((await at()).startsWith(name)) return; }
  while (await step('ArrowDown')) { if ((await at()).startsWith(name)) return; }
  throw new Error(`no row "${name}" in this list`);
}
export async function openRow(page: Page, ...names: string[]) {
  for (const n of names) { await toRow(page, n); await page.keyboard.press('Enter'); await page.waitForTimeout(350);
    // the new list has slid in: on a busy computer it was still 13 px on its way when it was measured (25 Dec)
    await page.waitForFunction(() => !document.getAnimations().some((a) => /^lcd-(in|back)$/.test((a as CSSAnimation).animationName ?? '')), undefined, { timeout: 10_000 }); }
}
/** One row down, waited for: on a busy computer the row read right after the key was still the one before (23 Dec). Gives the row's name. */
export async function down(page: Page) {
  const row = page.locator('[data-testid=ipod-row].sel .lcd-label'), was = await row.textContent(); await page.keyboard.press('ArrowDown'); await expect(row).not.toHaveText(was!); return (await row.textContent())!.trim();
}
