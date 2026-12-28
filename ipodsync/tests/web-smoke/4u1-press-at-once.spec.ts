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
  await expect(page.locator(shuffle)).toBeVisible(); await expect(page.locator('.player [data-key=play]')).toHaveAttribute('aria-label', 'Pause');
  await page.locator('.player [data-key=play]').click(); await page.waitForTimeout(1000);   // (the song is three seconds long: playing on, the heart would soon be the next song's)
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
  const quick = await press(heart, 3, 3500); console.log('quick', JSON.stringify(quick));
  expect(quick.seen).toEqual([!quick.was]); expect(quick.now).toBeNull();
  lag = 0;
  await expect(page.locator(heart)).toHaveAttribute('aria-label', quick.was ? 'Add to liked songs' : 'Remove from liked songs');   // and it is what the server has

  lost = true;
  const gone = await press(shuffle, 1, 7000); lost = false;
  expect(gone.first).toBeGreaterThanOrEqual(0); expect(gone.end, 'nothing arrived: as it was').toBe(gone.was);
});

// 4u1, the rest of the buttons: a chosen tab or option shows the press in the next frame and keeps it when the server agrees, is put back when nothing arrives,
// and a menu that opened once stands there as an empty shape while the real one is on its way.
test('a choice shows at once and goes back when it is lost, and a menu on its way has its shape', async ({ page }) => {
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
  await page.goto('/songs'); await live; await page.waitForTimeout(1200);
  const more = page.locator('.dd-btn:visible, button[aria-haspopup=menu][aria-label^="More for"]:visible').first();
  await more.click(); await expect(more).toHaveAttribute('aria-expanded', 'true'); await page.waitForTimeout(1500);
  const real = await page.locator('.dd-menu:visible, .menu:visible').last().boundingBox();
  await more.click(); await expect(more).toHaveAttribute('aria-expanded', 'false'); await page.waitForTimeout(400);
  lag = 500; await more.click(); const soon = page.locator('.menu-soon');
  const shape = await (await soon.waitFor({ timeout: 950 }), soon).boundingBox();
  for (const k of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(shape![k] - real![k]), `its ${k}: ${shape![k]}, the menu's ${real![k]}`).toBeLessThan(4);
  await expect(more).toHaveAttribute('aria-expanded', 'true'); await expect(soon).toHaveCount(0);
  await page.waitForTimeout(1200);   // (what is still under way on the slow line comes in first)
  lag = 0; await more.click(); await expect(more).toHaveAttribute('aria-expanded', 'false');

  await page.goto('/charts'); await page.waitForTimeout(2500);
  const choice = await page.evaluate(() => {
    for (const b of document.querySelectorAll<HTMLButtonElement>('main button')) {
      const g = [...b.parentElement!.children].filter((x) => x.tagName === 'BUTTON' && (x as HTMLElement).offsetParent), on = g.filter((x) => x.matches('.on, .sel, .active, [aria-pressed=true], [aria-selected=true]'));
      if (g.length > 1 && on.length === 1 && !g.some((x) => x.matches('[aria-haspopup]'))) { const to = g.find((x) => x !== on[0])!; to.setAttribute('data-t', 'to'); on[0].setAttribute('data-t', 'from'); return to.textContent; }
    }
    return null;
  });
  expect(choice, 'a page with choices').not.toBeNull();
  const press = (ms: number) => page.evaluate(async (ms) => {
    const to = document.querySelector<HTMLElement>('[data-t=to]')!, from = document.querySelector<HTMLElement>('[data-t=from]')!, on = (x: Element) => x.matches('.on, .sel, .active, [aria-pressed=true], [aria-selected=true]'), seen: string[] = [], t0 = performance.now();
    to.click(); while (performance.now() - t0 < ms) { await new Promise(requestAnimationFrame); const now = on(from) + ' ' + on(to); if (seen.at(-1) !== now) seen.push(now); } return seen;
  }, ms);
  lost = true; expect(await press(6800), 'lost: shown, then put back').toEqual(['false true', 'true false']);
  lost = false; lag = 500; expect(await press(2500), 'the server agrees: never back in between').toEqual(['false true']);
});
