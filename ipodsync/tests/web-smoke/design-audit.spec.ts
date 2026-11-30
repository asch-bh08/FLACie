import { test } from '@playwright/test';
import fs from 'node:fs';

// The design audit (owner, 30 Nov: "make a tool so checking doesn't need the AI by hand"): every page at a PC and a phone size, every piece of
// text and every icon on screen, against design/tokens.json (the type scale) and design/icons.json (the one icon set). Writes
// docs/audit/web.md: the families and sizes in use that are not in the scale, each with how often and where; icons drawn outside the set.
// Run on its own: AUDIT=1 npx playwright test design-audit (skipped otherwise, it is a report, not a gate yet).
test.skip(!process.env.AUDIT, 'the design audit runs with AUDIT=1');
test.setTimeout(600_000);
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


const tokens = JSON.parse(fs.readFileSync('../../../design/tokens.json', 'utf8'));
// the type hierarchy (tokens.json "type"): the PC size of each role; a phone-wide window may also use the phone's sizes
const roles = Object.entries(tokens.type).filter(([k, v]: [string, any]) => v && typeof v === 'object' && k !== 'families') as [string, any][];
const families = new Set(Object.values(tokens.type.families) as string[]);
const scaleFor = (phone: boolean) => new Set(roles.flatMap(([, v]) => phone ? [v.web, v.phone] : [v.web]));
const nearest = (px: number, phone: boolean) => roles.map(([k, v]) => [k, phone ? v.phone : v.web] as [string, number]).sort((a, b) => Math.abs(a[1] - px) - Math.abs(b[1] - px))[0];
const scale = scaleFor(false);
const pages = ['/', '/search', '/search?q=lab', '/library', '/library/playlists', '/favourites', '/devices', '/settings', '/jam', '/import', '/headphone-test',
  '/artist/Hires%20Lab', '/car'];
const sizes: [string, number, number][] = [['PC 1440x900', 1440, 900], ['phone 390x844', 390, 844]];

test('design audit: type scale and icon set on every page', async ({ page }) => {
  await signIn(page);
  const sels = new Map<string, Set<string>>();
  const fams = new Map<string, Set<string>>(), sizesOff = new Map<string, Set<string>>(), icons = new Map<string, Set<string>>();
  const add = (m: Map<string, Set<string>>, k: string, where: string) => { if (!m.has(k)) m.set(k, new Set()); m.get(k)!.add(where); };
  for (const [sn, w, h] of sizes) {
    await page.setViewportSize({ width: w, height: h });
    for (const url of pages) {
      await page.goto(url); await page.waitForTimeout(1500);
      const found = await page.evaluate(() => {
        const out: { fam: string; px: number; tag: string; text: string }[] = [], ic: string[] = [];
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        const seen = new Set<Element>();
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const el = n.parentElement; if (!el || seen.has(el) || !n.textContent!.trim()) continue; seen.add(el);
          const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue;
          const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') continue;
          out.push({ fam: cs.fontFamily.split(',')[0].replace(/["']/g, '').trim(), px: Math.round(parseFloat(cs.fontSize) * 2) / 2, tag: el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : ''), text: n.textContent!.trim().slice(0, 24) });
        }
        // icons: every small square svg that is not the Icon component's (class "ic")
        for (const s of document.querySelectorAll('svg')) {
          const r = s.getBoundingClientRect(); if (r.width < 8 || r.width > 64 || Math.abs(r.width - r.height) > 2) continue;
          if (s.classList.contains('ic') || s.classList.contains('icon') || s.closest('canvas')) continue;
          ic.push((s.parentElement?.className || s.parentElement?.tagName || '?').toString().split(' ')[0]);
        }
        return { out, ic };
      });
      const where = `${sn} ${url}`;
      for (const f of found.out) {
        add(fams, f.fam, where);
        const phone = w < 600;
        if (!scaleFor(phone).has(f.px)) { const [role, to] = nearest(f.px, phone); add(sizesOff, `${f.px}px → ${role} (${to}px)`, `${where}: ${f.tag} "${f.text}"`); add(sels, `${f.px}px → ${role}`, f.tag); }
      }
      for (const c of found.ic) add(icons, c, where);
    }
  }
  const lines = ['# Design audit (web)', '', `Made by tests/web-smoke/design-audit.spec.ts (AUDIT=1) on ${new Date().toISOString().slice(0, 10)}. The type hierarchy (design/tokens.json "type", PC px): ${roles.map(([k, v]) => `${k} ${v.web}`).join(', ')}. Each off-scale size names the role it is nearest to.`, '',
    `## Font families in use (${fams.size}; the design has ${families.size}: ${[...families].join(', ')})`, ...[...fams].sort((a, b) => b[1].size - a[1].size).map(([k, v]) => `- **${k}**${families.has(k) ? '' : ' (NOT in the design)'}: ${v.size} page views, e.g. ${[...v].slice(0, 2).join('; ')}`), '',
    `## Font sizes outside the scale (${sizesOff.size} sizes)`, ...[...sizesOff].sort((a, b) => b[1].size - a[1].size).map(([k, v]) => `- **${k}**: ${v.size} places, e.g. ${[...v].slice(0, 3).join('; ')}`), '',
    `## The elements behind each off-scale size (what to move onto the role)`, ...[...sels].sort((a, b) => b[1].size - a[1].size).map(([k, v]) => `- **${k}**: ${[...v].slice(0, 14).join(', ')}`), '',
    `## Icons drawn outside the one set (${[...icons.values()].reduce((n, s) => n + s.size, 0)} on ${icons.size} kinds of element)`, ...[...icons].map(([k, v]) => `- **${k}**: ${[...v].slice(0, 4).join('; ')}`), ''];
  fs.writeFileSync('../../../docs/audit/web.md', lines.join('\n'));
  console.log(`AUDIT families ${fams.size}, sizes off-scale ${sizesOff.size}, stray icon kinds ${icons.size}`);
});
