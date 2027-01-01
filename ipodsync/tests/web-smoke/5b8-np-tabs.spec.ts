import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 5b8 (1 Jan): Now Playing's four page buttons (Lyrics, Visualisers, Info, Up next) pressed one after the other on a line with a delay. One of them stood there as an empty light block:
// its icon had the colour of the block under it. In every picture each icon can be told from what is behind it (a pill that passes may cover it for a moment), and a chosen one never goes back.
test('Now Playing: the page buttons keep their icons while they are pressed quickly on a slow line', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1900, height: 950 });
  let lag = 0;
  await page.routeWebSocket(/_blazor/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((m) => { if (lag) setTimeout(() => server.send(m), lag); else server.send(m); });
    server.onMessage((m) => { if (lag) setTimeout(() => ws.send(m), lag); else ws.send(m); });
  });
  await signIn(page);
  const live = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 20_000 });
  await page.goto('/artist/Hires%20Lab'); await live; await page.waitForTimeout(600);
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await expect(page.locator('.player [data-key=play]')).toHaveAttribute('aria-label', 'Pause'); await page.locator('.player [data-key=play]').click();
  await page.getByRole('button', { name: 'Open Now Playing' }).first().click();
  await expect(page.locator('.ls-seg-f [role=tab]')).toHaveCount(4); await page.waitForTimeout(1500);
  for (const [line, apart, order] of [[0, 700, [0, 3, 1, 2]], [150, 700, [0, 3, 1, 2]], [150, 120, [0, 1, 3, 0, 2, 0]], [150, 260, [3, 0, 3, 0]], [500, 300, [1, 2, 0, 3, 1]]] as [number, number, number[]][]) {
    lag = line;
    const r = await page.evaluate(async ([apart, order, lag]) => {
      const seg = document.querySelector('.ls-seg-f')!, tabs = [...seg.querySelectorAll<HTMLElement>('[role=tab]')], t0 = performance.now();
      const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!; cv.canvas.width = cv.canvas.height = 1;
      const lum = (c: string, over = .12) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const [r, g, b, a] = cv.getImageData(0, 0, 1, 1).data; return (r * .3 + g * .59 + b * .11) / 255 * (a / 255) + over * (1 - a / 255); };
      const blind = tabs.map(() => 0), worst = tabs.map(() => 0), marks: string[] = [], why: string[] = []; let pressed = 0, pills = 0, was = t0;
      const end = t0 + (order as number[]).length * (apart as number) + 1600 + lag * 2;
      while (performance.now() < end) {
        if (pressed < (order as number[]).length && performance.now() - t0 >= pressed * (apart as number)) { tabs[(order as number[])[pressed]].click(); pressed++; }
        await new Promise(requestAnimationFrame); const now = performance.now(), step = Math.min(50, now - was); was = now;
        const ps = [...seg.querySelectorAll('.m-pill')]; pills = Math.max(pills, ps.length);
        tabs.forEach((t, i) => {
          const b = t.getBoundingClientRect(), x = b.x + b.width / 2; let back = .12;
          for (const p of ps) { const q = p.getBoundingClientRect(); if (q.left < x - 8 && q.right > x + 8) back = lum(getComputedStyle(p).backgroundColor, back); }
          back = lum(getComputedStyle(t).backgroundColor, back);
          if (Math.abs(lum(getComputedStyle(t.querySelector('svg')!).color, back) - back) < .22) { blind[i] += step; worst[i] = Math.max(worst[i], blind[i]); if (blind[i] > 60 && why.length < 6) { const c = getComputedStyle(t), v = getComputedStyle(t.querySelector('svg')!); why.push(`${i} at ${Math.round(now - t0)}: ${t.className} ground ${c.backgroundColor} ink ${c.color} icon ${v.color} ${t.getAttribute('style') ?? ''} ${t.getAnimations({ subtree: true }).map((a) => (a as CSSTransition).transitionProperty ?? (a as CSSAnimation).animationName)}`); } } else blind[i] = 0;
        });
        const on = tabs.map((t, i) => t.classList.contains('on') ? i : '').join(''); if (marks.at(-1) !== on) marks.push(on);
      }
      return { worst: worst.map(Math.round), why, pills, marks, end: tabs.map((t) => t.className + '|' + t.getAttribute('aria-selected') + '|' + ('pill' in t.dataset ? 'PILL' : '') + '|' + getComputedStyle(t).backgroundColor + '|' + getComputedStyle(t).color) };
    }, [apart, order, line] as const);
    console.log(`line ${line}, ${apart} ms apart:`, JSON.stringify(r)); const name = `line ${line}, a press every ${apart} ms`;
    expect.soft(Math.max(...r.worst), `${name}: longest time an icon can not be seen (ms)`).toBeLessThan(90);
    expect.soft(r.pills, `${name}: pills at once`).toBeLessThanOrEqual(1);
    expect.soft(r.marks.slice(-order.length), `${name}: the chosen one, in the order of the presses`).toEqual(order.map(String));
    expect.soft(r.marks.length, `${name}: none goes back in between`).toBeLessThanOrEqual(order.length + 1);
    expect.soft(r.end.filter((x) => /PILL/.test(x)), `${name}: nothing left over`).toEqual([]);
  }
});
