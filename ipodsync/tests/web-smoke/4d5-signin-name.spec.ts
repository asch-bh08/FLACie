import { test, expect } from '@playwright/test';

// The name on the sign-in screen (4d5, 23 Dec): Home's lettering, on every step, clear of everything else; the last sizes are a keyboard that is open and a phone on its side.
for (const [w, h, text] of [[320, 568, 1.3], [390, 844, 1], [390, 420, 1.3], [820, 1180, 1.3], [844, 390, 1], [1440, 900, 1]] as const)
  test(`the name is on every step of signing in and covers nothing (${w}x${h}, text ${text})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.route('**/auth/qc/start', r => r.fulfill({ json: { code: '482913', server: 'http://x', secret: 's' } }));
    await page.route('**/auth/qc/poll', r => r.fulfill({ json: { done: false } }));
    await page.goto('/login');
    // big text as a browser set to it shows it: every letter bigger, the boxes not
    if (text > 1) await page.locator('.si').evaluate((si, k) => { const all = [...si.querySelectorAll<HTMLElement>('*')], was = all.map((e) => parseFloat(getComputedStyle(e).fontSize)); all.forEach((e, i) => { e.style.fontSize = was[i] * k + 'px'; }); }, text);
    await page.waitForTimeout(600);   // (the sheet's rise)
    const name = page.locator('.si-name');
    const clear = async (step: string) => {
      await expect(name).toBeVisible(); await expect(name).toHaveText('FLACie');
      const bad = await page.evaluate(() => {
        const words = (e: Element) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); };
        const n = words(document.querySelector('.si-name')!), out: string[] = [], y = scrollY;
        if (n.left < 0 || n.right > innerWidth || n.top + y < 0) out.push(`the name is cut: ${n.left}, ${n.top}, ${n.right}`);
        for (const e of document.querySelectorAll('.si :is(h1, button, a, summary, label, .si-code, p:not(.si-name))')) {
          if (!e.checkVisibility({ visibilityProperty: true })) continue;   // (the password's fields while they are folded away)
          const r = e.matches('h1, p') ? words(e) : e.getBoundingClientRect(); if (!r.width || !r.height) continue;
          if (r.left < n.right && r.right > n.left && r.top < n.bottom && r.bottom > n.top) out.push('over ' + e.textContent!.trim().slice(0, 30));
          if (r.left < 0 || r.right > innerWidth || r.top + y < 0 || r.bottom + y > document.documentElement.scrollHeight + 1) out.push('off the page: ' + e.textContent!.trim().slice(0, 30));
        }
        return out;
      });
      expect(bad, step).toEqual([]);
    };
    expect(await name.evaluate((e) => getComputedStyle(e).fontFamily)).toContain('Instrument Serif');
    expect(await name.locator('i').evaluate((e) => getComputedStyle(e).fontStyle)).toBe('italic');
    await clear('start');
    if (h >= 568 || w >= 600) await expect(page.locator('#jf-form summary')).toBeInViewport({ ratio: 1 });
    await page.locator('#qc-start').click(); await expect(page.locator('#qc-code')).toHaveText('482 913'); await clear('code');
    await page.getByRole('button', { name: 'Use a password instead' }).click(); await expect(page.locator('#user')).toBeFocused(); await clear('password');
    await page.screenshot({ path: `test-results/signin-name-${w}x${h}.png` });
  });
