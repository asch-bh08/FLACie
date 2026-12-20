import { test, expect, Page } from '@playwright/test';

// The motion check (owner, 20 Dec, 3f7: "…";
// 3i2: "…"). Every button on the main pages, at a phone's size and a PC's,
// is pressed in turn; anything that pops up over the page (a menu, a sheet, a pop-up, a panel, a full-screen view) must arrive with an
// animation, and that animation must use one of the shared lengths. Fails, naming the button and the pop-up, when something just appears.
// Run: npx playwright test 3f7-motion-check --reporter=line --retries=0. The report lists every pop-up seen with its animation lengths.

// the shared lengths (ms) a pop-up may open with: the kit's quick, normal and slow steps (design-k-motion.css, motion.js), and 0 for none
const SHARED_MS = [120, 140, 160, 180, 200, 220, 240, 260, 280, 300, 320, 360, 380, 400, 420, 450, 480, 500];
const SKIP = /delete|remove|sign out|log ?out|reset|erase|forget|disconnect|revoke|clear (all|history|cache|everything|data)|empty|wipe|shut ?down|restart|stop server|uninstall|leave jam|end jam|cancel all|ban|block|unlink|deny|make admin|copy favourites|rebuild|rescan|scan library|upload|choose file|install|download app|open in|send|^import|start download|download all|hi-res download|get it|retry all|apply update|update now|update server/i;
const PAGES = ['/', '/library', '/playlists', '/songs', '/albums', '/search?q=harbour', '/devices', '/settings', '/account', '/jam', '/radio'];

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1200);
}

// in the page from its first script: notes every element that pops up over the page, and two frames later whether it (or the box it sits in)
// is animating, with the lengths of its animations
const WATCH = () => {
  const w = window as any; w.__pops = [];
  const isPop = (el: Element) => {
    if (!(el instanceof HTMLElement) || el.classList.contains('m-ghost') || el.classList.contains('m-pill')) return false;
    const cs = getComputedStyle(el), r = el.getBoundingClientRect();
    if (r.width * r.height < 3000 || cs.display === 'none' || cs.visibility === 'hidden') return false;
    const role = el.getAttribute('role') || '';
    return (cs.position === 'fixed' || cs.position === 'absolute') && (/dialog|menu|listbox/.test(role) || (Number(cs.zIndex) || 0) >= 20);
  };
  const look = (el: HTMLElement) => requestAnimationFrame(() => requestAnimationFrame(() => {
    let anims = el.getAnimations({ subtree: false });
    for (let p = el.parentElement; !anims.length && p; p = p.parentElement) anims = p.getAnimations();
    const all = el.getAnimations({ subtree: true });
    w.__pops.push({ what: (el.getAttribute('aria-label') || el.className.toString() || el.tagName).replace(/\s+/g, ' ').slice(0, 60), role: el.getAttribute('role'),
      animated: anims.length > 0 || all.length > 0, ms: [...new Set([...anims, ...all].map((a) => Number((a.effect as any)?.getTiming().duration) || 0))] });
  }));
  new MutationObserver((ms) => {
    for (const m of ms) for (const n of Array.from(m.addedNodes)) {
      if (!(n instanceof HTMLElement)) continue;
      const hit = [n, ...Array.from(n.querySelectorAll('*'))].find(isPop) as HTMLElement | undefined;
      if (hit) look(hit);
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
};

async function buttonNames(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const seen = new Set<string>(); const out: string[] = [];
    for (const b of Array.from(document.querySelectorAll('button, [role="button"], [role="menuitem"], [role="tab"]')) as HTMLElement[]) {
      const r = b.getBoundingClientRect(); const cs = getComputedStyle(b);
      if (r.width < 4 || r.height < 4 || cs.visibility === 'hidden' || cs.display === 'none' || (b as HTMLButtonElement).disabled) continue;
      if (b.closest('[aria-hidden="true"], [inert]')) continue;
      const name = (b.getAttribute('aria-label') || b.textContent || b.getAttribute('title') || '').replace(/\s+/g, ' ').trim().slice(0, 60);
      if (!name || seen.has(name)) continue;
      seen.add(name); out.push(name);
    }
    return out;
  });
}

for (const [w, h, size] of [[390, 844, 'phone'], [1440, 900, 'PC']] as const) {
  test.describe(`motion check (${size})`, () => {
    for (const route of PAGES) {
      test(`${route} at ${size}: every pop-up opens with a shared animation`, async ({ page }) => {
        test.setTimeout(300_000);
        await page.setViewportSize({ width: w, height: h });
        await page.addInitScript(WATCH);
        await signIn(page);
        await page.goto(route); await page.waitForLoadState('load'); await page.waitForTimeout(1500);
        const names = await buttonNames(page);
        const problems: string[] = [], seen: string[] = [];
        for (const name of names) {
          if (SKIP.test(name)) continue;
          await page.evaluate(() => { (window as any).__pops = []; });
          const handle = await page.evaluateHandle((n) => {
            for (const b of Array.from(document.querySelectorAll('button, [role="button"], [role="menuitem"], [role="tab"]')) as HTMLElement[]) {
              const r = b.getBoundingClientRect(); if (r.width < 4 || r.height < 4) continue;
              const name = (b.getAttribute('aria-label') || b.textContent || b.getAttribute('title') || '').replace(/\s+/g, ' ').trim().slice(0, 60);
              if (name === n) return b;
            }
            return null;
          }, name);
          const el = handle.asElement(); if (!el) continue;
          try { await el.click({ timeout: 2500 }); } catch { continue; }
          await page.waitForTimeout(450);
          const pops = await page.evaluate(() => (window as any).__pops as { what: string; role: string | null; animated: boolean; ms: number[] }[]);
          for (const p of pops) {
            if (/scrim|toast|snack|tooltip/i.test(p.what)) continue;   // the dimmed backdrop and passing messages are not pop-ups
            seen.push(`"${name}" -> ${p.what} [${p.ms.join('/') || 'none'} ms]`);
            if (!p.animated) problems.push(`"${name}" opens ${p.what} with no animation`);
            else if (p.ms.some((ms) => ms > 0 && !SHARED_MS.includes(Math.round(ms)))) problems.push(`"${name}" opens ${p.what} with an odd length: ${p.ms.join('/')} ms`);
          }
          await page.keyboard.press('Escape').catch(() => { }); await page.waitForTimeout(200);
          const scrim = page.locator('button.scrim').filter({ visible: true });
          if (await scrim.count()) await scrim.last().click({ force: true }).catch(() => { });
          const modal = page.locator('[role="dialog"][aria-modal="true"]').filter({ visible: true });
          if (await modal.count()) { await page.keyboard.press('Escape'); await page.waitForTimeout(900); }
          if (new URL(page.url()).pathname !== new URL(route, page.url()).pathname) { await page.goto(route); await page.waitForTimeout(800); }
          await page.evaluate(() => { document.querySelectorAll('audio').forEach((a) => (a as HTMLAudioElement).pause()); }).catch(() => { });
        }
        console.log(`[motion] ${route} ${size}: ${seen.length} pop-ups seen\n  ${seen.join('\n  ')}`);
        expect(problems, 'pop-ups without the shared motion on ' + route).toEqual([]);
      });
    }
  });
}
