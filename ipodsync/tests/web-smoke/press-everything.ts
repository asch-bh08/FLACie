import * as fs from 'node:fs';
import * as path from 'node:path';
import { test, expect, Page } from '@playwright/test';

// Presses every button on a page in turn (1zz-press-everything, 9z-press-more) and times each: what it must not do is written at the top of the first.

const IGNORED_CONSOLE = [/WebSocket/i, /\/socket/, /Failed to load resource/, /status of (401|404|429)/, /ERR_/, /favicon/, /unload is not allowed/,
  /NotAllowedError/, /play\(\) request was interrupted/, /AbortError/, /The element has no supported sources/, /speechSynthesis|SpeechRecognition/i];
// never pressed: they change or lose something for good, end the session, or leave the app
const SKIP = /delete|remove|sign out|log ?out|reset|erase|forget|disconnect|revoke|clear (all|history|cache|everything|data)|empty|wipe|shut ?down|restart|stop server|uninstall|leave jam|end jam|cancel all|ban|block|unlink|deny|make admin|copy favourites|favourites copied|rebuild|rescan|scan library|upload|choose file|install|download app|open in|share|send|import|^import|start download|download all|hi-res download|get it|retry all|apply update|update now|update server/i;

export async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1200);
}

function watch(page: Page) {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push('page error: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !IGNORED_CONSOLE.some((r) => r.test(m.text()))) problems.push('console: ' + m.text().slice(0, 200)); });
  page.on('response', (r) => { if (r.status() >= 500) problems.push(`server ${r.status()}: ${r.url().replace(/^https?:\/\/[^/]+/, '')}`); });
  return problems;
}

/** The names of the visible, enabled buttons on the page now (each once), in page order. */
async function buttonNames(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const seen = new Set<string>(); const out: string[] = [];
    for (const b of Array.from(document.querySelectorAll('button, [role="button"], [role="menuitem"], [role="tab"], [role="switch"], input[type="checkbox"], input[type="radio"]')) as HTMLElement[]) {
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

const blazorBroke = (page: Page) => page.evaluate(() => { const e = document.getElementById('blazor-error-ui'); return !!e && getComputedStyle(e).display !== 'none' || !!(window as any).__pageBroke; });

type Press = { name: string; ms: number | null; went: boolean };
/** Notes, for each press, how long until the page first changed (anything drawn, ticked or said). Set again after a page load. */
const timeThem = (page: Page) => page.evaluate(() => {
  const w = window as any; if (w.__press) return; w.__press = { t0: 0, first: null };
  addEventListener('click', () => { w.__press = { t0: performance.now(), first: null }; }, { capture: true });
  new MutationObserver(() => { const p = w.__press; if (p.t0 && p.first === null) p.first = Math.round(performance.now() - p.t0); })
    .observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
});

/** [route] is opened and every button on it pressed; what went wrong is in the answer's problems. */
export async function pressEverything(page: Page, route: string, size: string) {
  const problems = watch(page);
  await page.goto(route); await page.waitForLoadState('load'); await page.waitForTimeout(1500);
  await timeThem(page);
  const names = await buttonNames(page), times: Press[] = [];
  const pressed: string[] = [], skipped: string[] = [], missed: string[] = [];
  for (const name of names) {
    if (SKIP.test(name)) { skipped.push(name); continue; }
    const before = problems.length;
    // found again by its name (the page redraws as buttons are pressed) and pressed as a person's tap would: Playwright's own click, so a
    // button under a pop-up is not pressed through it
    const handle = await page.evaluateHandle((n) => {
      for (const b of Array.from(document.querySelectorAll('button, [role="button"], [role="menuitem"], [role="tab"], [role="switch"], input[type="checkbox"], input[type="radio"]')) as HTMLElement[]) {
        const r = b.getBoundingClientRect(); if (r.width < 4 || r.height < 4) continue;
        const name = (b.getAttribute('aria-label') || b.textContent || b.getAttribute('title') || '').replace(/\s+/g, ' ').trim().slice(0, 60);
        if (name === n) return b;
      }
      return null;
    }, name);
    const el = handle.asElement();
    if (!el) continue;
    try { await el.click({ timeout: 2500 }); } catch (e) { missed.push(name + ': ' + String((e as Error).message).split(String.fromCharCode(10)).find((l) => /intercepts|not visible|outside|detached|not stable/.test(l))?.trim().slice(0, 120)); continue; }   // covered, moved or gone since
    pressed.push(name);
    await page.waitForTimeout(350);
    times.push({ name, ms: await page.evaluate(() => (window as any).__press?.first ?? null).catch(() => null), went: new URL(page.url()).pathname !== new URL(route, page.url()).pathname });
    if (await blazorBroke(page)) problems.push(`the Blazor error banner after pressing "${name}"`);
    if (problems.length > before) problems[problems.length - 1] += ` (after "${name}")`;
    await page.keyboard.press('Escape').catch(() => { });
    await page.waitForTimeout(150);
    // a full-screen view (Now Playing) closes with Escape after its animation: waited for, and Escape again once if it is still there
    const modal = page.locator('[role="dialog"][aria-modal="true"]').filter({ visible: true });
    if (await modal.count()) { await expect(modal).toHaveCount(0, { timeout: 2500 }).catch(async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(1200); }); }
    if (await modal.count()) problems.push(`"${name}" opened a full-screen view Escape does not close`);
    // whatever opened closes with Escape (a pop-up left open covered the rest of the page)
    const scrims = page.locator('button.scrim').filter({ visible: true });
    await expect(scrims).toHaveCount(0, { timeout: 2000 }).catch(() => { });   // Blazor closes it on its round trip: a busy PC takes a moment
    if (await scrims.count()) { problems.push(`"${name}" opened something Escape does not close`); await page.locator('button.scrim').filter({ visible: true }).last().click({ force: true }).catch(() => { }); }
    // the press took us elsewhere (a link-like button), or a full-screen view stayed: back to the page under test
    const here = new URL(page.url()); const want = new URL(route, page.url());
    if (here.pathname !== want.pathname) { await page.goto(route); await page.waitForTimeout(800); await timeThem(page); }
    // something that plays: paused again so the next presses aren't fighting the player
    await page.evaluate(() => { try { (window as any).flacie?.pause?.(); } catch { } document.querySelectorAll('audio').forEach((a) => (a as HTMLAudioElement).pause()); }).catch(() => { });
  }
  test.info().annotations.push({ type: 'pressed', description: `${pressed.length} of ${names.length} buttons (${skipped.length} left alone: ${skipped.join(', ').slice(0, 300)})` });
  // how fast each answered: the time from the tap to the first thing that changed on the page
  const said = times.filter((t) => t.ms !== null).map((t) => t.ms!).sort((a, b) => a - b), at = (q: number) => said[Math.min(said.length - 1, Math.floor(said.length * q))] ?? 0;
  const silent = times.filter((t) => t.ms === null && !t.went).map((t) => t.name);
  fs.mkdirSync('test-results/press', { recursive: true });
  fs.writeFileSync(`test-results/press/${(route + '-' + size).replace(/[^a-z0-9]+/gi, '_')}.json`, JSON.stringify({ route, size, median: at(.5), p95: at(.95), silent, skipped, missed, times }));
  console.log(`[press] ${route} ${size}: answered in ${at(.5)} ms (median), ${at(.95)} ms (95 %); nothing seen to change: ${silent.slice(0, 8).join(' | ')}`);
  console.log(`[press] ${route} ${size}: ${pressed.length}/${names.length} pressed; left alone: ${skipped.join(' | ').slice(0, 200)}; not reachable: ${missed.slice(0, 6).join(' | ')}`);
  return { pressed, problems };
}

/** The pages of 1zz-press-everything (three more of that name share them, so no file holds a lane for long): every other page is the first half. */
export const PRESS_PAGES = ['/', '/explore', '/songs', '/albums', '/artists', '/genres', '/charts', '/favorites', '/library', '/playlists', '/search?q=harbour',
  '/devices', '/settings', '/account', '/dashboard', '/downloads', '/jam', '/headphones', '/artist/Aurora%20Vale', '/genre/Rock', '/retro'];
export function pressHalf(half: 'first' | 'second', size: 'phone' | 'PC', spec: string) {
  const [w, h] = size === 'phone' ? [390, 844] : [1440, 900];
  pressPages(PRESS_PAGES.filter((_, i) => i % 2 === (half === 'first' ? 0 : 1)), w, h, size, spec);
}

/** One test for each page at one size. PRESS_ONLY=/radio,/import presses only those (for a quick look at one page). */
export function pressPages(pages: string[], w: number, h: number, size: string, spec: string) {
  test.describe(`press everything (${size}) ${path.basename(spec)}`, () => {   // (the spec's name: these tests are written here, so a list of times could not tell whose they are)
    const only = process.env.PRESS_ONLY?.split(',');
    for (const route of pages.filter((p) => !only || only.includes(p))) {
      test(`${route} at ${size}: every button can be pressed without an error`, async ({ page }) => {
        test.setTimeout(240_000);
        await page.setViewportSize({ width: w, height: h });
        await signIn(page);
        const { pressed, problems } = await pressEverything(page, route, size);
        expect(pressed.length, 'buttons pressed on ' + route).toBeGreaterThan(0);
        expect(problems, 'errors while pressing every button on ' + route).toEqual([]);
      });
    }
  });
}
