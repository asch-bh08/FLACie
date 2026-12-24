import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { setupDone } from './setup-done';

// 3b1 (owner, 19 Dec: the moves "…"): not "…" but "…". Each of the owner's 17 Dec picks is set off the way a
// person would, and what is on screen is read every frame (getComputedStyle, and the view transition's own animations) for a moment: the values have to
// change. Pictures of each go to test-results/3b1/. Animations on (the default) and no "less motion" asked for.
// 1A album opening · 2B Home arriving · 3A tabs · 4A searching · 5A sparks · 6B downloads · 7C long lists · 8F waiting · 9F sideways rows · 10A cover hover
// · 11B song hover.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
const OUT = 'test-results/3b1';
fs.mkdirSync(OUT, { recursive: true });
test.use({ locale: 'en-GB' });

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
  // (an admin's first run: Home leaves its dial out until the setup guide is done, as the owner's own server is)
  if (new URL(page.url()).pathname === '/') await setupDone(page);
}

async function ready(page: Page, w: number, h = 900) {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: w, height: h });
  await signIn(page);
  // Animations is on (the default): no pref-calm, and motion.js agrees
  expect(await page.evaluate(() => document.documentElement.classList.contains('pref-calm'))).toBe(false);
  expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(false);
  expect(await page.evaluate(() => (window as any).flacieMotion?.on())).toBe(true);
}

type Samples = Record<string, [number, string | null][]>;
// reads each probe every frame for ms. A probe is a CSS selector (its first match's transform, opacity, scale, rotate, translate and clip-path) or
// "vt:<name>" (the running view-transition animations of that name and the new picture's transform) or "all:<selector>" (every match, joined)
// (press: the time counts from the press itself. on a slow machine the click can come later than the whole window, 23 Dec)
// (a selector as press: from the mouse coming over it, for the same reason, 24 Dec)
async function startSampling(page: Page, probes: Record<string, string>, ms = 1400, press: boolean | string = false) {
  await page.evaluate(({ probes, ms, press }) => {
    const out: Record<string, [number, string | null][]> = {}; for (const k in probes) out[k] = [];
    let t0 = performance.now(), end = press ? t0 + 15_000 : t0 + ms;
    const from = () => { t0 = performance.now(); end = t0 + ms; };
    if (typeof press === 'string') document.querySelector(press)!.addEventListener('pointerenter', from, { once: true });
    else if (press) document.addEventListener('pointerdown', from, { capture: true, once: true });
    const one = (el: Element) => { const cs = getComputedStyle(el); return [cs.transform, cs.opacity, cs.scale, cs.rotate, cs.translate, cs.clipPath].join(' ; '); };
    const read = (sel: string): string | null => {
      if (sel.startsWith('vt:')) {
        const name = sel.slice(3);
        const anims = document.getAnimations().filter((a) => ((a.effect as any)?.pseudoElement || '').includes(`(${name})`));
        if (!anims.length) return null;
        let tf = ''; try { tf = getComputedStyle(document.documentElement, `::view-transition-new(${name})`).transform; } catch { }
        return anims.map((a) => `${(a as any).animationName || a.id}:${(a.effect as any).pseudoElement}@${(a.effect!.getComputedTiming().progress ?? -1).toFixed(2)}`).join(',') + ' | ' + tf;
      }
      if (sel.startsWith('all:')) { const els = [...document.querySelectorAll(sel.slice(4))]; return els.length ? els.slice(0, 6).map(one).join(' || ') : null; }
      const el = document.querySelector(sel); return el ? one(el) : null;
    };
    (window as any).__s = new Promise((res) => {
      const f = () => { const t = Math.round(performance.now() - t0); for (const k in probes) out[k].push([t, read(probes[k])]); if (performance.now() < end) requestAnimationFrame(f); else res(out); };
      requestAnimationFrame(f);
    });
  }, { probes, ms, press });
}
const finish = (page: Page) => page.evaluate(() => (window as any).__s) as Promise<Samples>;
// how many different values were seen, and when it first moved
const sum = (s: [number, string | null][]) => {
  const vals = s.map(([, v]) => v).filter((v): v is string => v !== null), distinct = new Set(vals);
  const first = s.find(([, v]) => v !== null), moved = s.find(([, v], i) => i > 0 && v !== null && s[i - 1][1] !== null && v !== s[i - 1][1]);
  return { frames: s.length, present: vals.length, distinct: distinct.size, appearsAt: first?.[0] ?? null, firstChangeAt: moved?.[0] ?? null, sample: [...distinct].slice(0, 4) };
};
// (added to what is there: after a failure the next test runs in a fresh worker)
const report = (k: string, v: unknown) => { const file = path.join(OUT, 'report.json'); const results = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}; results[k] = v; fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(results, null, 2)); console.log(`3b1 ${k}: ${JSON.stringify(v)}`); };
// (B31_NOSHOTS=1: no pictures, so the frames read are not held up by them: for timings)
const shots = async (page: Page, name: string, times: number[]) => { if (process.env.B31_NOSHOTS) { await page.waitForTimeout(times[times.length - 1]); return; } let at = 0; for (const t of times) { await page.waitForTimeout(t - at); at = t; await page.screenshot({ path: `${OUT}/${name}-${t}ms.png` }); } };


test('1A opening an album: the cover flies first, then the name springs up', async ({ page }) => {
  await ready(page, 1440);
  await page.goto('/albums'); await page.waitForTimeout(1500);
  await startSampling(page, { hero: 'vt:m-hero', page: 'vt:m-page', h1: '.detail-head h1', btn: '.detail-head button' }, 1800);
  await page.locator('.card a[href^="/album/"], a.card[href^="/album/"], a[href^="/album/"]').first().click();
  await shots(page, '1-album', [120, 350, 700, 1300]);
  const s = await finish(page), r = { hero: sum(s.hero), page: sum(s.page), h1: sum(s.h1), btn: sum(s.btn) };
  report('1A', r);
  expect(r.h1.distinct, 'the name moves').toBeGreaterThan(2);
  expect(r.hero.present, 'the cover flies (view transition m-hero)').toBeGreaterThan(0);
});

test('2B Home arriving: the dial opens from a dot and spins into place', async ({ page }) => {
  await ready(page, 1440);
  await page.goto('/albums'); await page.waitForTimeout(1500);
  // (no pictures while it is read: a picture holds the frames up, and on a busy machine Home came after the 1.8 s that were watched, 24 Dec)
  await startSampling(page, { dial: '.htri-spin', tile: '.htri-tile' }, 5000);
  await page.locator('.rail-main a', { hasText: 'Home' }).first().click();
  const s = await finish(page), r = { dial: sum(s.dial), tile: sum(s.tile) };
  report('2B', r);
  await page.goto('/albums'); await page.waitForTimeout(1500); await page.locator('.rail-main a', { hasText: 'Home' }).first().click();
  await shots(page, '2-home', [150, 400, 800, 1500]);
  expect(r.dial.distinct, 'the dial spins in').toBeGreaterThan(2);
});

test('3A changing tabs: the pages slide past', async ({ page }) => {
  await ready(page, 1440);
  await page.goto('/'); await page.waitForTimeout(2000);
  await startSampling(page, { page: 'vt:m-page', hop: '.rail-main a.active > :first-child' }, 2600);
  // when the page change starts, and when the slide is first drawn (the screen holds the old page in between)
  await page.evaluate(() => { const w = window as any, t0 = performance.now(); w.__vtAt = null; const k = setInterval(() => { const vt = w.flacieMotion.vt; if (vt && !w.__vtAt) { w.__vtAt = { start: Math.round(performance.now() - t0) }; vt.ready.then(() => { w.__vtAt.ready = Math.round(performance.now() - t0); }, () => { w.__vtAt.ready = 'skipped'; }); clearInterval(k); } }, 5); setTimeout(() => clearInterval(k), 4000); });
  await page.locator('.rail-main a', { hasText: 'Library' }).first().click();
  // (no pictures while it is read: a picture holds the frames up. The picture is of the next change, Library back to Search, held in the middle)
  const s = await finish(page), r = { page: sum(s.page), hop: sum(s.hop), vt: await page.evaluate(() => (window as any).__vtAt) };
  report('3A', r);
  await page.waitForTimeout(1200);
  await page.locator('.rail-main a', { hasText: 'Search' }).first().click();
  await page.waitForFunction(() => !!(window as any).flacieMotion.vt, null, { timeout: 5000 }).catch(() => { });
  for (const t of [120, 300]) {
    await page.evaluate(async (t) => { await (window as any).flacieMotion.vt?.ready; for (const a of document.getAnimations()) if (((a.effect as any)?.pseudoElement || '').includes('view-transition')) { a.pause(); a.currentTime = t; } }, t);
    await page.screenshot({ path: `${OUT}/3-tabs-held-${t}ms.png` });
  }
  await page.evaluate(() => { for (const a of document.getAnimations()) if (a.playState === 'paused') a.play(); });
  expect(r.page.distinct, 'the page picture slides (mv-slide-in)').toBeGreaterThan(2);
  expect(JSON.stringify(r.page.sample)).toContain('mv-slide');
});

for (const w of [1440, 390])
  test(`4A searching knocks out what no longer matches (${w})`, async ({ page }) => {
    await ready(page, w, w > 500 ? 900 : 844);
    await page.goto('/search?q=Velvet'); await expect(page.locator('main .track').first()).toBeVisible({ timeout: 15_000 }); await page.waitForTimeout(1500);
    const before = await page.locator('main .track').count();
    await startSampling(page, { out: 'all:.mv-out', rows: 'all:main.content .track' }, 1600);
    await page.locator('main input').first().fill('Harbour');
    await shots(page, `4-search-${w}`, [150, 350, 700]);
    const s = await finish(page), r = { before, out: sum(s.out), rows: sum(s.rows) };
    report(`4A-${w}`, r);
    expect(r.out.distinct, 'rows knocked out sideways').toBeGreaterThan(2);
  });

test('5A buttons: the heart jumps, without sparks', async ({ page }) => {
  await ready(page, 1440);
  await page.goto('/albums'); await page.waitForTimeout(1200);
  await page.locator('a[href^="/album/"]').first().click(); await page.waitForTimeout(2500);
  const heart = page.locator('.track button[aria-label="Add to liked songs"]').first();
  await heart.hover(); await page.waitForTimeout(500);
  await page.evaluate(() => { const b = document.querySelector('.track button[aria-label="Add to liked songs"]'); b?.setAttribute('data-3b1', ''); });
  await startSampling(page, { spark: '.m-burst i', heart: '[data-3b1]' }, 900, true);
  await heart.click();
  await shots(page, '5-sparks', [60, 180, 350]);
  const s = await finish(page), r = { spark: sum(s.spark), heart: sum(s.heart) };
  report('5A', r);
  expect(r.spark.distinct, 'no sparks (3o5)').toBe(0);
  expect(r.heart.distinct, 'the heart gives and springs back').toBeGreaterThan(1);
});

test('6B downloads: the cover fills with colour', async ({ page }) => {
  await ready(page, 1440);
  await page.goto('/downloads'); await page.waitForTimeout(2000);
  const running = await page.locator('.dl-row.running .dl-art').count();
  // the test web has no download stack (that stand-in lives inside 1i-download-tags.spec.ts), so nothing is running here. What can be checked: the
  // fill moves when a running row's stage changes, by changing --p as Blazor would on a row drawn the same way
  await page.evaluate(() => {
    const sec = document.querySelector('#running') || document.querySelector('main.content')!;
    const a = document.createElement('span'); a.className = 'dl-art'; a.id = 'dl3b1'; a.style.setProperty('--p', '0.08');
    const img = document.querySelector('main.content .cover')?.cloneNode(true) as HTMLElement | null;
    if (img) { a.append(img.cloneNode(true)); const f = document.createElement('span'); f.className = 'full'; f.append(img); a.append(f); }
    sec.append(a);
  });
  await page.waitForTimeout(100);
  await startSampling(page, { full: '#dl3b1 .full' }, 1300);
  await page.evaluate(() => (document.getElementById('dl3b1') as HTMLElement).style.setProperty('--p', '0.6'));
  await shots(page, '6-downloads', [100, 500, 1200]);
  const s = await finish(page), r = { runningRows: running, full: sum(s.full) };
  report('6B', r);
  expect(r.full.distinct, 'the colour climbs (clip-path moves)').toBeGreaterThan(2);
});

for (const w of [1440, 390])
  test(`7C a long list: rows tip up at the foot; the big cover tucks away (${w})`, async ({ page }) => {
    const h = w > 500 ? 900 : 844;
    await ready(page, w, h);
    await page.goto('/songs'); await expect(page.locator('main .track').first()).toBeVisible({ timeout: 15_000 }); await page.waitForTimeout(1500);
    const total = await page.locator('main .track').count();
    // every row near the foot of the window, after each small scroll
    const foot: string[] = [];
    for (let i = 0; i < 6; i++) {
      await page.mouse.move(w / 2, h / 2); await page.mouse.wheel(0, 120); await page.waitForTimeout(60);
      foot.push(await page.evaluate(() => [...document.querySelectorAll('main.content .track')].filter((e) => { const r = e.getBoundingClientRect(); return r.top > innerHeight * .8 && r.top < innerHeight; }).map((e) => getComputedStyle(e).transform).join(' | ')));
      if (i === 2) await page.screenshot({ path: `${OUT}/7-list-${w}.png` });
    }
    const tipped = foot.filter((f) => f && f.split(' | ').some((t) => t !== 'none' && t !== 'matrix(1, 0, 0, 1, 0, 0)')).length;
    // the album's big cover as the page scrolls
    await page.goto('/albums'); await page.waitForTimeout(1200);
    await page.locator('a[href^="/album/"]').first().click(); await page.waitForTimeout(2500);
    const cover = async () => page.evaluate(() => { const c = document.querySelector('main.content .page-c .detail-cover'); return c ? getComputedStyle(c).transform : 'missing'; });
    const scrollable = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    const tuck: string[] = [await cover()];
    for (const y of [100, 200, 300]) { await page.evaluate((y) => scrollTo(0, y), y); await page.waitForTimeout(120); tuck.push(await cover()); }
    await page.screenshot({ path: `${OUT}/7-tuck-${w}.png` });
    const r = { rows: total, footSamples: foot.slice(0, 3), tippedSamples: tipped, albumScrollable: scrollable, tuck };
    report(`7C-${w}`, r);
    expect(tipped, 'rows at the foot are tipped').toBeGreaterThan(0);
  });

test('8F waiting: the circle of covers spins, faster through each turn', async ({ page, request }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await request.get(`${MOCK}/__prefs?delay=6000`);
  try {
    await page.goto('/login');
    await page.locator('#jf-form summary').click();
    await page.locator('#user').fill('tester');
    await page.locator('#password').fill('pw');
    await page.locator('#jf-form button[type="submit"]').click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'));
    await expect(page.locator('.skel-dial i').first()).toBeVisible({ timeout: 8_000 });
    await startSampling(page, { dot: '.skel-dial i' }, 1300);
    await shots(page, '8-waiting', [100, 500, 900]);
    const s = await finish(page);
    // the dot's angle round the middle, frame by frame: how far it goes in each quarter of a turn's time
    const ang = s.dot.filter(([, v]) => v).map(([t, v]) => { const m = /matrix\(([^)]+)\)/.exec(v!); if (!m) return null; const n = m[1].split(',').map(Number); return [t, Math.atan2(n[5], n[4]) * 180 / Math.PI] as [number, number]; }).filter(Boolean) as [number, number][];
    const r = { dot: sum(s.dot), angles: ang.filter((_, i) => i % 6 === 0).map(([t, a]) => `${t}:${a.toFixed(0)}`) };
    report('8F', r);
    expect(r.dot.distinct, 'the dots go round').toBeGreaterThan(5);
  } finally {
    await request.get(`${MOCK}/__prefs?delay=0`);
  }
});

test('9F scrolling sideways: the front cover hands its size on', async ({ page }) => {
  await ready(page, 1440);
  await page.goto('/'); await page.waitForTimeout(2500);
  // the first row that is fuller than the screen: a short one has nothing to scroll (22 Dec)
  const rows = page.locator('main.content .row-scroll:has(> .card .cover)');
  await expect(rows.first()).toBeVisible({ timeout: 15_000 });
  const full = await rows.evaluateAll((all) => all.findIndex((r) => r.scrollWidth > r.clientWidth + 180));
  expect(full, 'a row on Home that scrolls').toBeGreaterThanOrEqual(0);
  const row = rows.nth(full);
  await row.scrollIntoViewIfNeeded();
  const read = () => row.evaluate((r) => [...r.querySelectorAll(':scope > .card .cover')].slice(0, 4).map((c) => getComputedStyle(c).scale).join(' '));
  const widths = await row.evaluate((r) => ({ client: r.clientWidth, scroll: r.scrollWidth }));
  const seenScales: string[] = [];   // (still, it carries no scale at all since 24 Dec: only the moved ones are compared)
  for (const x of [60, 120, 180]) { await row.evaluate((r, x) => { r.scrollLeft = x; }, x); await page.waitForTimeout(120); seenScales.push(await read()); }
  await page.screenshot({ path: `${OUT}/9-sideways.png` });
  const r = { widths, scales: seenScales };
  report('9F', r);
  expect(new Set(seenScales).size, 'the front cover shrinks as it leaves').toBeGreaterThan(1);
});

test('10A hovering over a cover: it leans, with a light over it', async ({ page }) => {
  await ready(page, 1440);
  await page.goto('/albums'); await page.waitForTimeout(1500);
  const c = page.locator('main.content .card .cover').first(); const b = (await c.boundingBox())!;
  await page.mouse.move(5, 5);
  await page.evaluate(() => document.querySelector('main.content .card .cover')?.setAttribute('data-3b1', ''));
  await startSampling(page, { cover: '[data-3b1]', shine: '.mv-shine' }, 900);
  for (let i = 0; i <= 8; i++) { await page.mouse.move(b.x + b.width * (.15 + i * .09), b.y + b.height * (.2 + i * .07)); await page.waitForTimeout(40); }
  await page.screenshot({ path: `${OUT}/10-cover-hover.png` });
  const s = await finish(page), r = { cover: sum(s.cover), shine: sum(s.shine) };
  report('10A', r);
  expect(r.cover.distinct, 'the cover leans').toBeGreaterThan(2);
});

test('11B hovering over songs and buttons: the song steps forward, buttons spring', async ({ page }) => {
  await ready(page, 1440);
  await page.goto('/songs'); await expect(page.locator('main .track .cover').first()).toBeVisible({ timeout: 15_000 }); await page.waitForTimeout(2000);
  await page.mouse.move(5, 5); await page.waitForTimeout(300);
  await page.evaluate(() => { const t = document.querySelectorAll('main.content .track'); t[1]?.setAttribute('data-3b1', ''); t[2]?.setAttribute('data-3b1-other', ''); document.querySelector('main.content button, main.content a.chip')?.setAttribute('data-3b1-btn', ''); });
  await startSampling(page, { cover: '[data-3b1] .cover', text: '[data-3b1] .track-text', other: '[data-3b1-other]', btn: '[data-3b1] > .icon-btn' }, 800, '[data-3b1]');
  const row = (await page.locator('[data-3b1]').boundingBox())!;
  await page.mouse.move(row.x + row.width * .4, row.y + row.height / 2, { steps: 4 });
  await shots(page, '11-song-hover', [120, 450]);
  const s = await finish(page);
  await startSampling(page, { btn: '[data-3b1-btn]' }, 700, '[data-3b1-btn]');
  const bb = (await page.locator('[data-3b1-btn]').boundingBox())!;
  await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2, { steps: 3 });
  await page.waitForTimeout(200); await page.screenshot({ path: `${OUT}/11-button-hover.png` });
  const s2 = await finish(page);
  const r = { cover: sum(s.cover), text: sum(s.text), other: sum(s.other), rowButton: sum(s.btn), pageButton: sum(s2.btn) };
  report('11B', r);
  expect(r.cover.distinct, 'the song cover grows and leans').toBeGreaterThan(2);
  expect(r.pageButton.distinct, 'a button steps forward').toBeGreaterThan(2);
});
