import { test, expect } from '@playwright/test';

// No half a line at the top of the lyrics (owner, 16 Dec: "…"): a line cut by the top of
// the panel can't be seen at all, wherever the words are scrolled to.
for (const [name, w, h] of [['PC', 1440, 900], ['tablet', 900, 1100], ['phone', 390, 844]] as const) {
  test(`no half line at the top of the lyrics (${name})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    // slowed: a test song lasts three seconds, and on a busy machine the next one, which may have no words, was there before Pause was pressed (26 Dec)
    await page.addInitScript(() => { const play = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.playbackRate = this.defaultPlaybackRate = 0.1; return play.call(this); }; });
    await page.goto('/login');
    await page.locator('#jf-form summary').click();
    await page.locator('#user').fill('tester');
    await page.locator('#password').fill('pw');
    await page.locator('#jf-form button[type="submit"]').click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'));
    await page.waitForTimeout(1500);
    await page.goto('/artist/Brass%20Monkeys');
    await page.getByRole('link', { name: /Brass Album/ }).first().click();
    await page.locator('.tracks .track-main').first().click();
    await page.locator('.player [aria-label="Open Now Playing"]').first().click();
    // (paused: a test song lasts three seconds, and on a busy machine the next one began before this one's words were in, over and over: 24 Dec)
    await page.locator('.ls').getByRole('button', { name: 'Pause', exact: true }).first().click();
    await page.locator('[role=tab][aria-label="Lyrics"]:visible, [role=tab]:has-text("Lyrics"):visible, button[aria-label="Lyrics"]:visible').first().click();
    await expect(page.locator('.ls-lyrics li').first()).toBeVisible({ timeout: 15_000 });
    const seen = await page.evaluate(async () => {
      const p = document.querySelector('.ls-panel') as HTMLElement, ul = document.querySelector('.ls-lyrics') as HTMLElement, out: string[] = [];
      ul.style.paddingBottom = '2000px';   // so every line can be brought to the top
      for (let y = 0; y < 700; y += 13) {
        // read only where the test put the panel: the song goes on, and the page's own glide to the next line moved it in the very frame that was read; the fade
        // follows the scrolling a frame later, so a line on its way out was measured where it no longer was (24 Dec)
        for (let i = 0, at = -1; i < 60 && p.scrollTop !== at; i++) { (p as any)._glide = {}; p.scrollTop = y; at = p.scrollTop; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); if (p.scrollTop !== at) at = -1; }
        const top = p.getBoundingClientRect().top;
        for (const li of ul.querySelectorAll('li')) {
          const b = li.getBoundingClientRect(), o = +getComputedStyle(li).opacity;
          if (b.top < top - 2 && b.bottom > top + 2 && o > 0.05) out.push(`${li.textContent?.trim()} ${o}`);
        }
      }
      return out;
    });
    expect(seen).toEqual([]);
  });
}
