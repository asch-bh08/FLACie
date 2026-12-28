import { test, expect, Page } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 4u1 (28 Dec): like, shuffle and repeat went to the server and back before the button changed. On a line of 500 ms each way the pressed button now shows its
// new state in the next frame, an answer to an earlier press never flickers through, and a press that never arrives is taken back.
test('a pressed heart, shuffle and repeat show it in the next frame, and a press that is lost is taken back', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  let lag = 0, lost = false;
  await page.routeWebSocket(/_blazor/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((m) => { if (lost) return; if (lag) setTimeout(() => server.send(m), lag); else server.send(m); });
    server.onMessage((m) => { if (lag) setTimeout(() => ws.send(m), lag); else ws.send(m); });
  });
  await signIn(page);
  const live = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 20_000 });
  await page.goto('/artist/Hires%20Lab'); await live; await page.waitForTimeout(600);
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  const heart = '.player button[aria-label$="liked songs"]', shuffle = '.player [data-pip=shuffle]', repeat = '.player [data-pip=repeat]';
  await expect(page.locator(shuffle)).toBeVisible(); await page.waitForTimeout(1000);
  lag = 500;
  // presses it so many times, 60 ms apart, and writes down how it looked in every frame from the first press on
  const press = (sel: string, times = 1, ms = 1800) => page.evaluate(async ([sel, times, ms]) => {
    const b = document.querySelector(sel as string) as HTMLButtonElement, was = b.classList.contains('on'), seen: boolean[] = [], t0 = performance.now();
    let pressed = 0, first = -1;
    while (performance.now() - t0 < (ms as number)) {
      if (pressed < (times as number) && performance.now() - t0 >= pressed * 60) { b.click(); pressed++; }
      await new Promise(requestAnimationFrame);
      const on = b.classList.contains('on'); if (on !== was && first < 0) first = performance.now() - t0;
      if (pressed === times) seen.push(on);
    }
    return { was, first, seen: [...new Set(seen)], end: seen.at(-1), fill: getComputedStyle(b.querySelector('svg')!).fill, now: b.dataset.now ?? null };
  }, [sel, times, ms] as const);

  for (const [name, sel] of [['heart', heart], ['shuffle', shuffle], ['repeat', repeat]]) {
    const r = await press(sel); console.log(name, JSON.stringify(r));
    expect(r.first, name + ' shows the press').toBeGreaterThanOrEqual(0); expect(r.first, name + ' within the next frames').toBeLessThan(120);
    expect(r.seen, name + ' never goes back in between').toEqual([!r.was]); expect(r.now, 'the server has answered').toBeNull();
  }
  // on, then off and on again at once: only the last state is seen, though three answers come in
  const quick = await press(heart, 3, 2200); console.log('quick', JSON.stringify(quick));
  expect(quick.seen).toEqual([!quick.was]); expect(quick.now).toBeNull();
  lag = 0;
  const label = await page.locator(heart).getAttribute('aria-label');
  expect(label).toBe(quick.was ? 'Add to liked songs' : 'Remove from liked songs');   // and it is what the server has

  lost = true;
  const gone = await press(shuffle, 1, 7000); lost = false;
  expect(gone.first).toBeGreaterThanOrEqual(0); expect(gone.end, 'nothing arrived: as it was').toBe(gone.was);
});
