import { test, Page } from '@playwright/test';
import fs from 'node:fs';

// The speed report (item 36, owner 30 Nov: "Speed, to Spotify's level ... measure each with a tool first"): against the mock library, times
//   start  a click on a song -> its sound starts (the audio element's "playing", window.__flaciePlayingAt)
//   skip   Next -> the next song's sound
//   seek   a click half way along the seek bar -> sound again from there
//   search a typed query -> the first result on screen
//   page   a click in the side menu -> the page's own content on screen
// five times each, and writes the median and the worst to docs/audit/speed-web.md (with the previous report's numbers beside them, to see a change).
// A report, not a gate: SPEED=1 npx playwright test speed-report
test.skip(!process.env.SPEED, 'the speed report runs with SPEED=1');
test.setTimeout(600_000);

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForTimeout(1500);
}
const playedAt = (page: Page) => page.evaluate(() => (window as any).__flaciePlayingAt ?? 0);
/** ms from now until [done] is true (polled every 10 ms), or [cap] if never. */
async function until(page: Page, done: () => Promise<boolean>, cap = 20_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < cap) { if (await done()) return Date.now() - t0; await page.waitForTimeout(10); }
  return cap;
}
async function soundAfter(page: Page, act: () => Promise<void>) {
  const before = await playedAt(page);
  const t0 = Date.now(); await act();
  const ms = await until(page, async () => (await playedAt(page)) > before);
  return ms + 0 * t0;
}

test('speed report: start, skip, seek, search and page, on the web', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const got: Record<string, number[]> = { start: [], skip: [], seek: [], search: [], page: [] };
  for (let i = 0; i < 5; i++) {
    await page.goto('/songs'); await page.waitForTimeout(1500);
    got.start.push(await soundAfter(page, () => page.locator('.tracks .track-main').nth(i * 3).click()));
    await page.waitForTimeout(600);
    got.skip.push(await soundAfter(page, () => page.locator('.player').getByRole('button', { name: 'Next' }).first().click()));
    await page.waitForTimeout(600);
    // half way along the bar (the mock's songs are short: a seek is a fresh request for the middle of the file)
    const bar = page.locator('.player .seek, .player input[type=range]').first();
    if (await bar.isVisible().catch(() => false)) {
      const b = (await bar.boundingBox())!;
      got.seek.push(await soundAfter(page, () => page.mouse.click(b.x + b.width / 2, b.y + b.height / 2)));
    }
    const q = ['lab', 'harbour', 'velvet', 'orbit', 'cobalt'][i];
    await page.goto('/search'); await page.waitForTimeout(800);
    const box = page.getByRole('searchbox').first();
    await box.fill(''); await page.waitForTimeout(500);
    // a result for this query (the page lists recent songs before anything is typed, so any row would count too early); timed in the page, so
    // Playwright's own polling isn't in it. 300 ms of it is the box's deliberate pause after the last key (SearchBox DelayMs)
    got.search.push(await page.evaluate((q) => new Promise<number>((done) => {
      const t0 = performance.now(), box = document.querySelector('main form.page-search input, form.top-search input') as HTMLInputElement;
      box.value = q; box.dispatchEvent(new Event('input', { bubbles: true }));
      const iv = setInterval(() => {
        const hit = [...document.querySelectorAll('.sr-hero, ul.tracks li.track')].find((e) => new RegExp(q, 'i').test(e.textContent || ''));
        if (hit && location.search.includes(q)) { clearInterval(iv); done(Math.round(performance.now() - t0)); }
        else if (performance.now() - t0 > 20_000) { clearInterval(iv); done(20_000); }
      }, 5);
    }), q));
    const link = ['Library', 'Settings', 'Devices', 'Home', 'Library'][i];
    const t1 = Date.now(); await page.locator('#main-rail').getByRole('link', { name: link, exact: true }).click();
    got.page.push(await page.locator('main.content h1, main.content .page-title, main.content section').first().waitFor({ timeout: 20_000 }).then(() => Date.now() - t1).catch(() => 20_000));
  }
  const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
  const file = '../../../docs/audit/speed-web.md';
  const prev = fs.existsSync(file) ? Object.fromEntries([...fs.readFileSync(file, 'utf8').matchAll(/^\| (\w+) \| (\d+) /gm)].map((m) => [m[1], +m[2]])) : {};
  const rows = Object.entries(got).map(([k, v]) => `| ${k} | ${med(v)} | ${v.length ? Math.max(...v) : NaN} | ${prev[k] ?? '-'} | ${v.join(', ')} |`);
  const md = ['# Speed report (web, mock library)', '', `Written by tests/web-smoke/speed-report.spec.ts on ${new Date().toISOString().slice(0, 16)}. Times in ms.`, '',
    '| what | median | worst | median before | all |', '|---|---|---|---|---|', ...rows].join('\n');
  fs.mkdirSync('../../../docs/audit', { recursive: true }); fs.writeFileSync(file, md + '\n');
  console.log(md);
});
