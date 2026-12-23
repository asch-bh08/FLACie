import { test, expect, type Page } from '@playwright/test';

// 3u6: dragging the mouse over album art never starts the browser's own drag (its picture of a link is a white card) and never selects in the
// browser's own colours. 3u7: the squares of the page buttons are the phone's: the page's ink at 12 %, no cover tint, no gradient, no rim.
test.use({ locale: 'en-GB', viewport: { width: 1440, height: 900 } });

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
}
async function openFirst(page: Page, list: string, link: string) {
  await page.goto(list);
  const a = page.locator(`main a[href^="${link}"]`).first();
  await expect(a).toBeVisible({ timeout: 20_000 });
  await page.goto((await a.getAttribute('href'))!);
}

for (const p of ['/', '/albums', '/artists', '/artist/Hires%20Lab'])
  test(`dragging across a cover starts no browser drag: ${p}`, async ({ page }) => {
    await signIn(page);
    // hears it last: what is not prevented by now is a drag the browser goes on with (noted, then stopped, so the test's own mouse is not held by it)
    await page.addInitScript(() => {
      (window as any).drags = [];
      window.addEventListener('dragstart', (e) => { if (e.defaultPrevented) return; (window as any).drags.push((e.target as Element).outerHTML?.slice(0, 120) ?? 'text'); e.preventDefault(); });
    });
    await page.goto(p);
    // the first-run guide pushes Home's covers down, and can come in late: put away whenever it shows
    const done = page.locator('.admin-guide').getByRole('button', { name: 'Done' });
    const spots = () => page.evaluate(() => [...document.querySelectorAll('main .cover, main img')].map((e) => ({ e, r: e.getBoundingClientRect() }))
      .filter(({ e, r }) => r.width > 30 && r.top > 80 && r.bottom < 780 && r.left >= 0 && r.right < innerWidth && e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('.cover, img') ?? null))
      .map(({ r }) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 })));
    await expect.poll(async () => { if (await done.isVisible()) await done.click({ timeout: 2000 }).catch(() => {}); return (await spots()).length; }, { timeout: 30_000 }).toBeGreaterThan(0);
    await page.waitForTimeout(500);
    const b = (await spots())[0];
    await page.mouse.move(b.x, b.y); await page.mouse.down();
    await page.mouse.move(b.x + 15, b.y + 10, { steps: 4 }); await page.mouse.move(b.x + 60, b.y + 40, { steps: 4 });
    const seen = await page.evaluate(() => ({ drags: (window as any).drags, picked: String(getSelection()) }));
    await page.mouse.up();
    expect(seen).toEqual({ drags: [], picked: '' });
  });

for (const [list, link] of [['/albums', '/album/'], ['/artists', '/artist/']] as const)
  test(`page buttons each sit in a small faint box, no rim or picture (4a6): ${link}`, async ({ page }) => {
    await signIn(page);
    await openFirst(page, list, link);
    const sq = page.locator('.page-buttons .pb-sq');
    await expect(sq.first()).toBeVisible({ timeout: 20_000 });
    const looks = await sq.evaluateAll((els) => els.map((e) => {
      const c = getComputedStyle(e), probe = document.createElement('i'); 
      // (on the covers across the top of a wide window the box is darker, so its icon reads on any cover: 4a5)
      probe.style.background = e.closest('.banded') ? 'color-mix(in srgb, var(--bg) 42%, color-mix(in srgb, var(--ink) 14%, transparent))' : 'color-mix(in srgb, var(--ink) 8%, transparent)'; e.parentElement!.append(probe);
      const want = getComputedStyle(probe).backgroundColor; probe.remove();
      return { faint: c.backgroundColor === want, image: c.backgroundImage, rim: c.borderTopWidth };
    }));
    expect(looks.length).toBeGreaterThan(1);
    for (const l of looks) expect(l).toEqual({ faint: true, image: 'none', rim: '0px' });
  });
