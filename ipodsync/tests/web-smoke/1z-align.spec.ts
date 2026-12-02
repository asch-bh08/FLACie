import { test, expect, Page } from '@playwright/test';
import fs from 'node:fs';

// The alignment gate (owner, 1 Dec, on a Now Playing cover 14 px left of centre and a short More slot: "silly things like this CANNOT HAPPEN AT
// ALL ANYWHERE"). Every page, Now Playing included, at phone and PC sizes; on each, every row and box on screen is checked for:
//  - equal shares: children that are told to share a row equally (flex 1 1 0, or grid columns of one size) come out the same width;
//  - centred: a group the layout centres (flex justify-content center, grid place/justify center) has the same room left and right;
//  - the side-margin trap: equal negative side margins on a box that is also given a width slide it sideways instead of widening it.
// Writes docs/audit/align-web.md, and fails on any problem (a deliberate exception goes in ALLOW with the reason).
test.setTimeout(900_000);

const ALLOW: RegExp[] = [
  // (none yet: add `/selector text/` with a comment saying why it is meant to be uneven)
];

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

const pages = ['/dashboard', '/car', '/', '/search', '/search?q=lab', '/library', '/library/playlists', '/songs', '/favourites', '/devices', '/settings', '/jam', '/import',
  '/headphone-test', '/artist/Hires%20Lab'];
const sizes: [string, number, number][] = [['phone 360x780', 360, 780], ['phone 390x844', 390, 844], ['phone 412x915', 412, 915],
  ['PC 1280x720', 1280, 720], ['PC 1440x900', 1440, 900]];

// the checks, run in the page: returns "selector: what is wrong" lines
function scan(): string[] {
  const out: string[] = [];
  const vis = (e: Element) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e);
    return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
  const name = (e: Element) => { const c = [...e.classList].filter((x) => !x.startsWith('b-')).slice(0, 2).join('.');
    const p = e.parentElement; const pc = p ? [...p.classList].slice(0, 1).join('.') : '';
    return (pc ? '.' + pc + ' > ' : '') + e.tagName.toLowerCase() + (c ? '.' + c : '') + (e.getAttribute('aria-label') ? `[${e.getAttribute('aria-label')!.slice(0, 24)}]` : ''); };
  // anything in a sideways scroller, a moving animation or a deliberately off-screen slide is not judged
  const moving = (e: Element) => { for (let p: Element | null = e; p; p = p.parentElement) { const s = getComputedStyle(p);
    if (s.overflowX === 'auto' || s.overflowX === 'scroll') return true; if (s.animationName !== 'none' && s.animationPlayState === 'running' && s.animationIterationCount === 'infinite') return true; } return false; };
  for (const p of document.querySelectorAll('body *')) {
    if (!vis(p) || p.closest('#kit-probe')) continue;
    const s = getComputedStyle(p); const pr = p.getBoundingClientRect();
    const kids = [...p.children].filter((k) => vis(k) && getComputedStyle(k).position !== 'absolute' && getComputedStyle(k).position !== 'fixed');
    if (!kids.length || moving(p)) continue;
    const cl = pr.left + parseFloat(s.paddingLeft) + parseFloat(s.borderLeftWidth), cr = pr.right - parseFloat(s.paddingRight) - parseFloat(s.borderRightWidth);
    const rs = kids.map((k) => k.getBoundingClientRect());
    const oneLine = rs.every((r) => Math.abs(r.top - rs[0].top) < 4);
    // equal shares (flex row)
    if (s.display.includes('flex') && !s.flexDirection.startsWith('column') && kids.length > 1 && oneLine) {
      const ks = kids.map((k) => getComputedStyle(k));
      const equal = ks.every((k) => +k.flexGrow > 0 && k.flexGrow === ks[0].flexGrow && parseFloat(k.flexBasis) === 0);
      const ws = rs.map((r) => Math.round(r.width));
      if (equal && Math.max(...ws) - Math.min(...ws) > 2) out.push(`${name(p)}: equal shares come out ${ws.join(' / ')} px wide`);
    }
    // equal shares (grid of same-size columns)
    if (s.display.includes('grid') && kids.length > 1 && oneLine) {
      const cols = s.gridTemplateColumns.split(' ').filter(Boolean);
      if (cols.length === kids.length && cols.length > 1 && cols.every((c) => Math.abs(parseFloat(c) - parseFloat(cols[0])) < 0.5)) {
        const ws = rs.map((r) => Math.round(r.width));
        const stretched = kids.every((k) => { const j = getComputedStyle(k).justifySelf; return j === 'auto' || j === 'stretch' || j === 'normal'; });
        if (stretched && Math.max(...ws) - Math.min(...ws) > 2) out.push(`${name(p)}: equal grid columns come out ${ws.join(' / ')} px wide`);
      }
    }
    // centred group (flex row, justify-content center, all on one line, fits)
    if (s.display.includes('flex') && !s.flexDirection.startsWith('column') && s.justifyContent === 'center' && oneLine) {
      // (loose text in the row counts too: a button's label is a text node beside its icon)
      const text = [...p.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
      let l = Math.min(...rs.map((r) => r.left)), r = Math.max(...rs.map((r) => r.right));
      if (text) { const g = document.createRange(); g.selectNodeContents(p); const b = g.getBoundingClientRect(); l = Math.min(l, b.left); r = Math.max(r, b.right); }
      if (l >= cl - 1 && r <= cr + 1 && Math.abs((l - cl) - (cr - r)) > 2) out.push(`${name(p)}: centred row is ${Math.round((l - cl) - (cr - r)) / 2} px off centre`);
    }
    // centred alone in a one-column grid (place-items / justify-items center)
    if (s.display.includes('grid') && s.gridTemplateColumns.split(' ').filter(Boolean).length === 1 && (s.justifyItems === 'center' || s.justifyItems.endsWith(' center'))) {
      for (let i = 0; i < kids.length; i++) { const r = rs[i];
        if (r.left >= cl - 1 && r.right <= cr + 1 && Math.abs((r.left - cl) - (cr - r.right)) > 2) out.push(`${name(kids[i])}: centred in ${name(p)} but ${Math.round(((r.left - cl) - (cr - r.right)) / 2)} px off`); }
    }
  }
  // the side-margin trap: equal negative margins and a width → slid sideways
  for (const e of document.querySelectorAll('body *')) {
    if (!vis(e) || moving(e)) continue;
    const s = getComputedStyle(e), ml = parseFloat(s.marginLeft), mr = parseFloat(s.marginRight);
    if (!(ml < 0 && Math.abs(ml - mr) < 0.5) || !e.parentElement) continue;
    // only a box alone in its parent (in a row or grid of several, each sits in its own place)
    if ([...e.parentElement.children].filter((k) => k !== e && vis(k) && !['absolute', 'fixed'].includes(getComputedStyle(k).position)).length) continue;
    const p = e.parentElement, ps = getComputedStyle(p), pr = p.getBoundingClientRect(), r = e.getBoundingClientRect();
    const cl = pr.left + parseFloat(ps.paddingLeft) + parseFloat(ps.borderLeftWidth), cr = pr.right - parseFloat(ps.paddingRight) - parseFloat(ps.borderRightWidth);
    // placed in a column of a many-column grid, or moved by a transform (the circle selector's covers): judged by their own place, not this
    if (ps.display.includes('grid') && ps.gridTemplateColumns.split(' ').filter(Boolean).length > 1) continue;
    if (s.transform !== 'none' || s.translate !== 'none' || s.offsetPath !== 'none') continue;
    const off = ((r.left - cl) - (cr - r.right)) / 2;
    if (Math.abs(off) > 2) out.push(`${name(e)}: side margins ${ml}px each but it sits ${Math.round(off)} px off (a width set too?)`);
  }
  return [...new Set(out)];
}

test('nothing on any page is off centre or unevenly shared, at phone and PC sizes', async ({ page }) => {
  await signIn(page);
  const found = new Map<string, Set<string>>();
  const add = (line: string, where: string) => { if (ALLOW.some((a) => a.test(line))) return; if (!found.has(line)) found.set(line, new Set()); found.get(line)!.add(where); };
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const [sn, w, h] of sizes) {
    await page.setViewportSize({ width: w, height: h });
    for (const url of pages) {
      await page.goto(url); await page.waitForTimeout(1200);
      const g = page.getByRole('button', { name: 'Done' }); if (await g.isVisible().catch(() => false)) { await g.click().catch(() => {}); await page.waitForTimeout(300); }
      for (const line of await page.evaluate(scan)) add(line, `${sn} ${url}`);
      // and only the page you are on is lit in the side menu (2 Dec: Settings and Server admin both were; 30 Nov: Devices and Jam)
      if (w > 760) {
        const lit = await page.locator('#main-rail a.active:not(.via-jam):not(.via-extra)').allInnerTexts();
        if (lit.length > 1) add(`side menu: ${lit.length} items lit (${lit.map((t) => t.trim()).join(', ')})`, `${sn} ${url}`);
      }
    }
    // Now Playing, full screen
    await page.goto('/songs'); await page.waitForTimeout(1200);
    await page.locator('.tracks .track-main').first().click();
    const open = page.getByRole('button', { name: 'Open Now Playing' });
    if (await open.isVisible({ timeout: 15_000 }).catch(() => false)) {
      await open.click(); await page.waitForTimeout(1200);
      for (const line of await page.evaluate(scan)) add(line, `${sn} Now Playing`);
      await page.keyboard.press('Escape');
    }
  }
  const lines = [...found].sort((a, b) => b[1].size - a[1].size);
  const md = ['# Alignment audit (web)', '', `${lines.length} problems. Written by tests/web-smoke/1z-align.spec.ts.`, '',
    ...lines.map(([k, v]) => `- **${k}** (${v.size}×): ${[...v].slice(0, 4).join('; ')}`)].join('\n');
  fs.mkdirSync('../../../docs/audit', { recursive: true }); fs.writeFileSync('../../../docs/audit/align-web.md', md + '\n');
  console.log(`ALIGN problems ${lines.length}`);
  expect(lines.map(([k, v]) => `${k} (${[...v][0]})`)).toEqual([]);
});
