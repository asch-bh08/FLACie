import { Page } from '@playwright/test';

// 4m7: in a row or grid of like things (cards, covers, buttons, rows) the gaps between neighbours are the same, and so are the gaps between their rows.
// Judged: visible children of one flex or grid box (or a list) with the same tag and first class. A pair with something else between it is left alone.

/** Layouts that are uneven on purpose: what (a selector of the box or of the items) and why. Keep it short. */
export const ON_PURPOSE: [string, string][] = [
  ['.lib-covers.lead > :first-child', 'the Library leads with one big cover as high as two rows of the small ones'],
];
/** Real uneven places others are repairing: not failed, but said, each with its board item. */
export const KNOWN: [string, string][] = [];

export async function uneven(page: Page, skip = [...ON_PURPOSE, ...KNOWN].map(([q]) => q)): Promise<string[]> {
  return page.evaluate((skip) => {
    for (const a of document.getAnimations()) try { a.finish(); } catch { }   // (a card still rising into its place; an endless one stays)
    const out: string[] = [], name = (e: Element) => e.tagName.toLowerCase() + [...e.classList].slice(0, 1).map((c) => '.' + c).join('');
    const out_of_flow = (s: CSSStyleDeclaration) => s.position === 'absolute' || s.position === 'fixed';
    const seen = (e: Element) => { const r = e.getBoundingClientRect(); return r.width >= 8 && r.height >= 8 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !out_of_flow(getComputedStyle(e)); };
    const spread = (g: number[]) => Math.max(...g) - Math.min(...g);
    for (const box of document.body.querySelectorAll('*')) {
      if (box.children.length < 3 || !/flex|grid/.test(getComputedStyle(box).display) && !/^(UL|OL)$/.test(box.tagName)) continue;
      const all = [...box.children].filter(seen), kinds = new Map<string, Element[]>();
      for (const e of all) if (!skip.some((q) => e.matches(q)) && !/^(SPAN|I|B|EM|SMALL|BR|svg|OPTION)$/.test(e.tagName)) kinds.set(name(e), [...(kinds.get(name(e)) ?? []), e]);
      for (const [kind, items] of kinds) {
        if (items.length < 3) continue;
        const rects = items.map((e) => e.getBoundingClientRect()).sort((a, b) => a.top - b.top || a.left - b.left);
        const rows: DOMRect[][] = [];
        for (const r of rects) { const row = rows.find((w) => Math.min(w[0].bottom, r.bottom) - Math.max(w[0].top, r.top) > Math.min(w[0].height, r.height) / 2); if (row) row.push(r); else rows.push([r]); }
        const others = all.filter((e) => !items.includes(e)).map((e) => e.getBoundingClientRect());
        const where = `${name(box)} > ${kind}`, say = (what: string, g: number[]) => { if (g.length > 1 && spread(g) > 2) out.push(`${where}: ${what} ${g.map(Math.round).join(', ')} px`); };
        for (const row of rows) {
          row.sort((a, b) => a.left - b.left);
          say('gaps in a row', row.slice(1).flatMap((r, i) => others.some((o) => o.left >= row[i].right - 1 && o.right <= r.left + 1 && o.top < r.bottom && o.bottom > r.top) ? [] : [r.left - row[i].right]));
        }
        const bands = rows.map((w) => ({ top: Math.min(...w.map((r) => r.top)), bottom: Math.max(...w.map((r) => r.bottom)) })).sort((a, b) => a.top - b.top);
        say('gaps between rows', bands.slice(1).flatMap((b, i) => others.some((o) => o.top >= bands[i].bottom - 1 && o.bottom <= b.top + 1) ? [] : [b.top - bands[i].bottom]));
      }
    }
    return [...new Set(out)];
  }, skip);
}
