import { test, expect, Page } from '@playwright/test';

// Item 10 (owner, 30 Nov): "the keyboard focus ring (Tab / Shift+Tab) is welcome but clipped on the right edge (the side menu's Settings showed
// it): every button's focus ring must be drawn whole, inside its container". Each button and link on the main pages is focused from the keyboard's
// side (focus-visible), and its ring (outline width + offset round the box) must lie inside every box above it that clips (overflow not visible).
test.setTimeout(600_000);

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForTimeout(1500);
}

const pages = ['/', '/search', '/library', '/settings', '/devices', '/songs'];

test('every focus ring is drawn whole', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const cut = new Set<string>();
  for (const url of pages) {
    await page.goto(url); await page.waitForTimeout(1200);
    // the keyboard was used: :focus-visible applies to what .focus() reaches next
    await page.keyboard.press('Tab');
    const found: string[] = await page.evaluate(() => {
      const out: string[] = [];
      const els = [...document.querySelectorAll('#main-rail a, main.content button, main.content a[href]')].filter((e) => {
        const r = e.getBoundingClientRect(); return r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < innerHeight && getComputedStyle(e).visibility !== 'hidden';
      }).slice(0, 120) as HTMLElement[];
      for (const e of els) {
        e.focus({ preventScroll: true });
        const s = getComputedStyle(e);
        if (s.outlineStyle === 'none' || parseFloat(s.outlineWidth) === 0) continue;   // drawn some other way (a fill, a shadow inside)
        const grow = parseFloat(s.outlineWidth) + parseFloat(s.outlineOffset || '0');
        const r = e.getBoundingClientRect();
        const ring = { l: r.left - grow, t: r.top - grow, r: r.right + grow, b: r.bottom + grow };
        for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
          const ps = getComputedStyle(p);
          if (ps.overflowX === 'visible' && ps.overflowY === 'visible') continue;
          const pr = p.getBoundingClientRect();
          // a scroller cuts only what is beyond its own box (a row scrolled half out of sight is not a ring problem)
          if (r.left < pr.left || r.right > pr.right || r.top < pr.top || r.bottom > pr.bottom) break;
          if (ring.l < pr.left - 0.5 || ring.r > pr.right + 0.5 || (ps.overflowY !== 'visible' && (ring.t < pr.top - 0.5 || ring.b > pr.bottom + 0.5))) {
            const name = (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 30);
            out.push(`${name} (${e.className.toString().split(' ')[0] || e.tagName.toLowerCase()}) cut by ${p.className.toString().split(' ')[0] || p.tagName.toLowerCase()}`);
            break;
          }
        }
      }
      (document.activeElement as HTMLElement)?.blur();
      return out;
    });
    for (const f of found) cut.add(`${url}: ${f}`);
  }
  console.log([...cut].join('\n'));
  expect([...cut]).toEqual([]);
});
