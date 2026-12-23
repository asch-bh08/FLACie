import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 3r3 (22 Dec): a tab tapped while the signal is gone (the line still looks open) is answered with a word, and the page opens once the server is back.
test('a page that gets no answer says so, and opens when the answer comes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let held: (() => void)[] | null = null;
  await page.routeWebSocket(/_blazor/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((m) => { if (held) held.push(() => server.send(m)); else server.send(m); });
    server.onMessage((m) => { if (held) held.push(() => ws.send(m)); else ws.send(m); });
  });
  await signIn(page);
  await page.goto('/library');
  await page.waitForTimeout(1500);
  const notice = page.locator('#components-reconnect-modal');

  // a page that answers says nothing
  await page.locator('.rail a[href="/settings"]').first().click();
  await expect(page.locator('#set-find')).toBeVisible();
  await page.waitForTimeout(2800);
  await expect(notice).toBeHidden();

  held = [];
  await page.locator('.rail a[href="/search"]').first().click();
  await expect(notice).toContainText('Waiting for FLACie to answer', { timeout: 6000 });
  await expect(notice.locator('.rc-slow')).toBeVisible();
  const late: (() => void)[] = held; held = null; for (const f of late) f();
  await expect(notice).toBeHidden({ timeout: 10_000 });
  await expect(page.locator('.rail a[href="/search"]').first()).toHaveClass(/active/);
});
