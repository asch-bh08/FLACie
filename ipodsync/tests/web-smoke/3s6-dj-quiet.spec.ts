import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 3s6 (22 Dec): the DJ button is small, goes quiet when left alone or while the page scrolls, and a hold has its options.
for (const [width, height] of [[390, 844], [1280, 900]] as const) {
  test(`the DJ button goes quiet, wakes, and a hold has its options at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await signIn(page);
    await page.goto('/songs');
    const dj = page.getByTestId('dj-helper'), btn = page.locator('.djh-btn');
    await expect(btn).toBeVisible({ timeout: 20_000 });
    await page.mouse.move(5, 200);
    const seen = () => btn.evaluate((e) => +getComputedStyle(e).opacity);
    await expect.poll(seen, { timeout: 6_000 }).toBeLessThan(.4);
    expect((await btn.boundingBox())!.width).toBeLessThan(40);
    // touched: awake, at its full 48 px
    await btn.hover();
    await expect.poll(seen).toBe(1);
    await expect.poll(async () => Math.round((await btn.boundingBox())!.width)).toBeGreaterThanOrEqual(48);

    const hold = async () => { await btn.hover(); await page.waitForTimeout(400); await page.mouse.down(); await page.waitForTimeout(600); await page.mouse.up(); await expect(page.getByRole('menu', { name: 'Your DJ' })).toBeVisible(); };
    // a hold is not a press: the options are up, not the question box
    await hold();
    await expect(page.getByRole('textbox', { name: 'Ask the DJ how to do something' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu', { name: 'Your DJ' })).toHaveCount(0);

    // the other side, and it stays there
    await hold(); await page.getByRole('menuitem', { name: 'Move it to the other side' }).click();
    await expect.poll(async () => (await btn.boundingBox())!.x).toBeLessThan(width / 2);
    await page.reload(); await expect(btn).toBeVisible({ timeout: 20_000 });
    // (just after a reload the button is drawn a second time: no box for a moment)
    await expect.poll(async () => (await btn.boundingBox())?.x ?? width).toBeLessThan(width / 2);
    await page.waitForTimeout(1500);

    // hidden for the day, and Undo
    await hold(); await page.getByRole('menuitem', { name: 'Hide it for now' }).click();
    await expect(dj).toBeHidden();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(btn).toBeVisible();

    // off stays off, until Settings has it back
    await hold(); await page.getByRole('menuitem', { name: 'Turn it off' }).click();
    // (it is kept once the server has answered the press: leaving the page in the same instant took the choice along, 23 Dec)
    await expect(dj).toBeHidden();
    await page.goto('/settings');
    const sw = page.getByRole('switch', { name: /DJ button/ });
    await expect(sw).not.toBeChecked({ timeout: 20_000 });
    await expect(dj).toBeHidden();
    await sw.evaluate((e) => (e as HTMLElement).click());
    await expect(btn).toBeVisible();
  });
}
