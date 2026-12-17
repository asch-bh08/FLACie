import { test, expect } from '@playwright/test';
import fs from 'node:fs';

// The project hub (owner, 16 Dec, queue 1r7): who is working, the plan, the asks and what the owner has to check. GitHub is never reached from here.
const sample = { read: new Date().toISOString(), now: [{ who: 'Account A', doing: 'Item 7', area: 'web', since: '14:22' }], log: [{ sha: 'abcdef12', said: 'A <b>change</b>', when: new Date().toISOString() }],
  work: [{ no: 1, title: 'Radio', state: 'done', note: 'DONE', size: 3 }, { no: 2, title: 'Motion', state: 'part', note: 'left: drags', size: 5 }, { no: 3, title: 'Hub', state: 'todo', note: '', size: 2 }],
  queue: [{ id: '1r7', state: 'open', when: '16 Dec', words: 'make centre hub', meaning: 'one page for every account' }, { id: '1u7', state: 'done', when: '16 Dec', words: 'A', meaning: 'spring' }, { id: '1p8', state: 'check', when: '15 Dec', words: 'save it', meaning: 'reopens on your tab' }],
  checks: [{ id: 'signin', where: 'do', title: 'Sign in', look: 'Say signed in' }, { id: '1u7', where: 'web', title: 'Pull the chip', look: 'It bounces' }] };
const real = process.env.HUB_JSON ? JSON.parse(fs.readFileSync(process.env.HUB_JSON, 'utf8')) : null;

test('the hub shows the plan, the asks and what to check, and remembers the answers', async ({ page }) => {
  await page.route('**/api/hub', (r) => r.fulfill({ json: real ?? sample }));
  for (const w of [1280, 390, 320]) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.goto('/hub.html');
    await expect(page.locator('#work details').first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/hub-${w}.png`, fullPage: w > 1000 });
  }
  if (real) return;
  await expect(page.locator('#sum')).toContainText('1 of 3 plan items done, 1 begun, 1 to do. 1 ask open, 1 built for you to check.');
  await expect(page.locator('#queue details')).toHaveCount(1);
  await page.getByRole('button', { name: 'To check', exact: true }).click();
  await expect(page.locator('#queue details')).toHaveCount(1);
  await expect(page.locator('#queue')).toContainText('1p8');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.locator('#queue')).toContainText('1u7');
  await page.locator('[data-id="1u7"]').check();
  await page.locator('[data-say="signin"]').fill('later');
  await page.reload();
  await expect(page.locator('[data-id="1u7"]')).toBeChecked();
  await expect(page.locator('[data-say="signin"]')).toHaveValue('later');
  expect(await page.locator('#log b').count()).toBe(0);   // notes are text, never markup
});

test('signed out, it asks you to sign in', async ({ page }) => {
  await page.goto('/hub.html');
  await expect(page.locator('#read')).toContainText('Sign in to FLACie');
});
