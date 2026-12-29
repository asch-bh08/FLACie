import { test, expect, Page } from '@playwright/test';

// Owner, 10 Dec (Chrome at about 2000x1018, "…"): the bottom dock of Now Playing sat half below the window, the Sound options button
// poked out of the volume pill, and the first lyric line ran under the Up next / Lyrics / Visualisers / Info tabs. At every PC size: the whole dock
// is inside the window, the pill holds its speaker, slider and Sound button, and the lyrics start below the tabs (a line scrolled up under them
// fades out instead). A picture of each size is kept in test-results/tidy for a look.

const sizes: [number, number][] = [[2000, 1018], [1920, 1080], [1920, 937], [1600, 900], [1440, 820], [1366, 768], [1280, 650]];

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
}

for (const [w, h] of sizes) {
  test(`Now Playing is tidy at ${w}x${h}: dock in the window, volume pill holds its buttons, lyrics below the tabs`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await page.goto('/artist/Brass%20Monkeys');
    await page.getByRole('link', { name: /Brass Album/ }).first().click();
    await page.locator('.tracks .track-main').first().click();
    await page.locator('.player [aria-label="Open Now Playing"]').first().click();
    await expect(page.locator('.ls-names h2')).toBeVisible();
    await page.waitForTimeout(900);
    const problems: string[] = [];

    // 1. every control in the dock and the transport inside the window
    const off = await page.evaluate(() => {
      const vh = window.innerHeight, vw = document.documentElement.clientWidth;
      const out: string[] = [];
      for (const e of document.querySelectorAll('.ls-dock button, .ls-dock input, .ls-transport button')) {
        const el = e as HTMLElement; const b = el.getBoundingClientRect();
        if (b.width < 1 || b.height < 1 || getComputedStyle(el).visibility === 'hidden') continue;
        if (b.bottom > vh + 0.5 || b.right > vw + 0.5 || b.top < -0.5) out.push(`${el.getAttribute('aria-label') || el.className} at ${Math.round(b.top)}..${Math.round(b.bottom)} of ${vh}`);
      }
      return out;
    });
    problems.push(...off.map((o) => 'off the window: ' + o));

    // 2. the volume pill holds its own buttons
    const pill = await page.evaluate(() => {
      const p = document.querySelector('.ls-volpill') as HTMLElement | null;
      if (!p || p.getBoundingClientRect().width < 1) return [];
      const pb = p.getBoundingClientRect(); const out: string[] = [];
      for (const e of p.querySelectorAll('button, input')) {
        const b = (e as HTMLElement).getBoundingClientRect();
        if (b.width < 1 || getComputedStyle(e).opacity === '0') continue;   // (the upright slider stands above it, unseen until the pointer is on it: 4w8)
        if (b.left < pb.left - 0.5 || b.right > pb.right + 0.5 || b.top < pb.top - 0.5 || b.bottom > pb.bottom + 0.5)
          out.push(`${e.getAttribute('aria-label') || e.tagName} ${Math.round(b.left)}..${Math.round(b.right)} outside the pill ${Math.round(pb.left)}..${Math.round(pb.right)}`);
      }
      return out;
    });
    problems.push(...pill.map((o) => 'volume pill: ' + o));
    await page.screenshot({ path: `test-results/tidy/np-${w}x${h}.png` });

    // 3. the lyrics start below the tabs
    const tab = page.locator('[role=tab]:has-text("Lyrics"):visible').first();
    if (await tab.count()) {
      await tab.click();
      const first = page.locator('.ls-lyrics li').first();
      await expect(first).toBeVisible({ timeout: 10_000 });
      await page.waitForTimeout(600);
      // the lyrics' box starts below the tabs; a line scrolled up to its top edge is faded right out there (the box's top 30px is clear), never half cut
      const lyr = await page.evaluate(() => {
        const tabs = document.querySelector('[role=tablist]')!.getBoundingClientRect(), p = document.querySelector('.ls-panel') as HTMLElement;
        const m = getComputedStyle(p).maskImage || (getComputedStyle(p) as any).webkitMaskImage || '';
        const clear = /^linear-gradient\(rgba\(0, 0, 0, 0\), rgba\(0, 0, 0, 0\) (\d+)px/.exec(m);
        return { gap: p.getBoundingClientRect().top - tabs.bottom, clear: clear ? +clear[1] : 0, m };
      });
      if (lyr.gap < 0) problems.push(`lyrics: the box starts ${Math.round(-lyr.gap)}px under the tabs`);
      if (lyr.clear < 30) problems.push(`lyrics: no clear band at the top of the box (mask ${lyr.m})`);
      await page.screenshot({ path: `test-results/tidy/np-${w}x${h}-lyrics.png` });
    }
    expect(problems, problems.join('\n')).toEqual([]);
  });
}
