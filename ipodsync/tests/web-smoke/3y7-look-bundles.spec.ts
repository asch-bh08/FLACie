import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

// The page's stylesheets come joined in two files (3y7, 22 Dec): the browser must read from them exactly the rules the separate files hold, in the same order.
test.use({ locale: 'en-GB' });
const src = fs.readFileSync(path.join(__dirname, '../../src/FLACie.Server/LookBundles.cs'), 'utf8');
const names = (which: string) => [...src.match(new RegExp(`${which} = \\[([^;]*)\\];`))![1].matchAll(/"([^"]+\.css)"/g)].map((m) => m[1]);

test('the joined stylesheets hold the same rules as the separate files', async ({ page, request }) => {
  await page.goto('/login');
  // (a font's address in the joined file has a fingerprint, 4i2: that part of it apart)
  const links = await page.locator('link[rel=stylesheet]').evaluateAll((l) => l.map((x) => x.getAttribute('href')!));
  expect(links.map((l) => l.replace(/\.[0-9a-f]{12}\./, '.'))).toEqual(['look-a.css', 'look-b.css']);
  for (const [i, which] of [[0, 'Before'], [1, 'After']] as const) {
    const answer = await request.get('/' + links[i]);
    expect(answer.headers()['content-type']).toContain('text/css'); expect(answer.headers()['cache-control']).toContain('immutable');
    const files: [string, string][] = [];
    for (const n of names(which)) files.push([n, await (await request.get('/' + n)).text()]);
    const { joined, apart } = await page.evaluate(([files, i]) => {
      const rules = (s: CSSStyleSheet) => [...s.cssRules].map((r) => r.cssText.replace(/\s+/g, ' ').replace(/url\("((?:[\w-]+\/)*)\.\//g, 'url("$1'));   // (blanks inside a value and "./" in an address mean nothing)
      const apart = (files as [string, string][]).flatMap(([n, css]) => { const s = new CSSStyleSheet(); s.replaceSync(css); return rules(s).map((r) => n.includes('/') ? r.replace(/url\("(?!data:|\/)/g, `url("${n.replace(/[^/]+$/, '')}`) : r); });
      return { joined: rules(document.styleSheets[i as number]).map((r) => r.replace(/\.[0-9a-f]{12}\.woff2/g, '.woff2')), apart };
    }, [files, i] as const);
    expect(apart.length).toBeGreaterThan(300);
    expect(joined.length).toBe(apart.length);
    expect(joined.filter((r, k) => r !== apart[k])).toEqual([]);
  }
});
