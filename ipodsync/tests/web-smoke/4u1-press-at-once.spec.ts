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
    expect(r.seen, name + ' never goes back in between').toEqual([!r.was]);
    // the answer itself, before the app gives up on it after 6 s: 1.8 s was one line there and back and 0.8 s for the server, too little on a full PC (1 Jan)
    await expect(page.locator(sel), name + ': the server has answered').not.toHaveAttribute('data-now', /./, { timeout: 4000 });
    expect(await page.locator(sel).evaluate((b) => b.classList.contains('on')), name + ' stays as pressed').toBe(!r.was);
  }
  // on, then off and on again at once: only the last state is seen, though three answers come in
  const quick = await press(heart, 3, 3500); console.log('quick', JSON.stringify(quick));
  expect(quick.seen).toEqual([!quick.was]);
  await expect(page.locator(heart), 'the last of the three is answered').not.toHaveAttribute('data-now', /./, { timeout: 4000 });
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
  await soon.waitFor({ timeout: 950 }); const shape = await soon.evaluate((g) => { g.style.animation = 'none'; const r = g.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });   // (its place at rest: it grows out of its button, 5d2)
  for (const k of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(shape![k] - real![k]), `its ${k}: ${shape![k]}, the menu's ${real![k]}`).toBeLessThan(4);
  await expect(more).toHaveAttribute('aria-expanded', 'true'); await expect(soon).toHaveCount(0);
  await page.waitForTimeout(1200);   // (what is still under way on the slow line comes in first)
  lag = 0; await more.click(); await expect(more).toHaveAttribute('aria-expanded', 'false'); await page.waitForTimeout(400);
  // 4t4: never the bare page between the shape and the menu, also on a device that is busy just then (the page is held up as the menu comes in)
  const bare = await page.evaluate(async () => {
    const b = [...document.querySelectorAll<HTMLElement>('.dd-btn, button[aria-haspopup=menu][aria-label^="More for"]')].find((x) => x.offsetParent)!, out: string[] = []; let on = true;
    new MutationObserver((_, o) => { o.disconnect(); const t = performance.now(); while (performance.now() - t < 300); }).observe(b, { attributes: true, attributeFilter: ['aria-expanded'] });
    b.click(); const t0 = performance.now();
    while (on && performance.now() - t0 < 4000) {
      await new Promise(requestAnimationFrame);
      const m = [...document.querySelectorAll<HTMLElement>('.dd-menu, .menu')].filter((x) => !x.matches('.m-ghost') && x.getClientRects().length).pop(), moving = !!m && (m.getAnimations({ subtree: true }).some((a) => Number(a.currentTime) > 0) || !m.getAnimations({ subtree: true }).length);
      const soon = !!document.querySelector('.menu-soon'); if (moving && !soon) on = false; else if (!moving && !soon) out.push(String(Math.round(performance.now() - t0)));
    }
    return out;
  });
  expect(bare, 'pictures with neither the shape nor the menu').toEqual([]);
  await expect(soon).toHaveCount(0); await more.click(); await expect(more).toHaveAttribute('aria-expanded', 'false');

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

// 4u1, what closes, what is taken away and what is moved: seen in the next frame, never back in between, and there again when the press is lost.
test('a choice in a list, a menu pressed shut, a song taken out of Up next and Now Playing closed are seen at once', async ({ page }) => {
  test.setTimeout(150_000);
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
  // presses it in the page and says after two frames, and at the end, what `look` finds
  const press = async (sel: string, look: string, ms: number) => { await page.evaluate(`void (window.look = () => ${look})`); return page.evaluate(async ([sel, ms]) => {
    const see = (window as any).look, was = see(); document.querySelector<HTMLElement>(sel as string)!.click();
    await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame);
    const soon = see(), all = new Set([JSON.stringify(soon)]), t0 = performance.now();
    while (performance.now() - t0 < (ms as number)) { await new Promise(requestAnimationFrame); all.add(JSON.stringify(see())); }
    return { was, soon, end: see(), all: [...all] };
  }, [sel, ms] as const); };
  const shown = (sel: string) => `[...document.querySelectorAll(${JSON.stringify(sel)})].filter((e) => !e.matches('.m-ghost') && getComputedStyle(e).opacity !== '0').length`;

  await page.locator('.x-sort .dd-btn').click(); await expect(page.locator('.dd-menu')).toBeVisible(); await page.waitForTimeout(500); lag = 500;
  const sort = await press('.dd-menu [role=option]:nth-of-type(3)', `[document.querySelector('.x-sort .dd-val').textContent, ${shown('.dd-menu')}]`, 1500);
  expect(sort.soon).toEqual(['Artist', 0]); expect(sort.all, 'the choice stands, the list stays shut').toHaveLength(1);

  lag = 0; await page.waitForTimeout(600);
  const more = 'button[aria-haspopup=menu][aria-label^="More for"]'; await page.locator(more).first().click(); await expect(page.locator('.song-sheet')).toBeVisible(); await page.waitForTimeout(500);
  lost = true; const menu = await press(more + '[aria-expanded=true]', shown('.song-sheet'), 6500); lost = false;
  expect(menu.soon).toBe(0); expect(menu.end, 'the press was lost: the menu is there again').toBe(1);
  await page.locator(more + '[aria-expanded=true]').click(); await expect(page.locator('.song-sheet:not(.m-ghost)')).toHaveCount(0);

  await page.goto('/artist/Hires%20Lab'); await page.waitForTimeout(1500);
  await page.getByRole('link', { name: /Lab Album/ }).first().click(); await page.locator('.tracks .track-main').first().click();
  await expect(page.locator('.player [data-key=play]')).toHaveAttribute('aria-label', 'Pause'); await page.locator('.player [data-key=play]').click();
  await page.waitForTimeout(600); lag = 500;
  const opened = await press('.player .bar-song', `[document.querySelectorAll('.np-soon').length, document.querySelectorAll('.np').length]`, 4000);
  expect(opened.soon, 'the empty sleeve in the press').toEqual([1, 0]); await expect.poll(() => page.evaluate(() => [document.querySelectorAll('.np-soon').length, document.querySelectorAll('.np').length]), { message: 'then the player, and the sleeve is gone', timeout: 10_000 }).toEqual([0, 1]);
  expect(opened.all, 'there is never neither').not.toContain('[0,0]'); lag = 0; await page.waitForTimeout(600);
  if (!await page.locator('.q-remove').first().isVisible()) await page.locator('.np').getByRole('button', { name: /up next|queue/i }).first().click();
  await expect(page.locator('.q-remove').nth(2)).toBeVisible(); await page.waitForTimeout(900);
  const names = `[...document.querySelectorAll('.np .q-item')].filter((e) => e.querySelector('.q-remove') && !('gone' in e.dataset)).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map((e) => e.querySelector('.q-row b').textContent)`;
  const before = await page.evaluate(names) as string[]; lag = 500;
  // two at once: the second is meant for the song that was seen there
  await page.evaluate(() => { const b = [...document.querySelectorAll<HTMLElement>('.np .q-remove')]; b[0].click(); b[1].click(); });
  await page.waitForTimeout(300); expect(await page.evaluate(names), 'both are gone at once').toEqual(before.slice(2));
  await page.waitForTimeout(3500); expect(await page.evaluate(names), 'and those two songs are gone at the server').toEqual(before.slice(2));

  // (28 Dec, 4u2: a side chosen in Now Playing stayed dim for five seconds, for its answer stands outside the page)
  lag = 0; const side = page.locator('.np [role=tab][aria-label="Info"]'); await side.click(); await page.waitForTimeout(700);
  expect(await page.locator('.np [data-wait]').count(), 'a press that was answered is let go').toBe(0); lag = 500;
  const turned = await press('.np .np-swap', `document.querySelector('.np').classList.contains('swapped')`, 2500);
  expect(turned.all, 'the sides change places in the press and stay there').toEqual([String(!turned.was)]);
  const shut = await press('.np .ls-glass[aria-label="Close Now Playing"]', `document.querySelectorAll('.np:not(.closing)').length`, 2500);
  expect(shut.all, 'closing from the press on').toEqual(['0']); await expect(page.locator('.np')).toHaveCount(0);
});

test('the theme, the colour and an emptied search box are there in the next frame and stay', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  let lag = 0;
  await page.routeWebSocket(/_blazor/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((m) => { if (lag) setTimeout(() => server.send(m), lag); else server.send(m); }); server.onMessage((m) => ws.send(m));
  });
  await signIn(page);
  const press = async (sel: string, look: string) => { await page.evaluate(`void (window.look = () => ${look})`); return page.evaluate(async (sel) => {
    const see = (window as any).look, t0 = performance.now(); document.querySelector<HTMLElement>(sel)!.click();
    await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame);
    const soon = see(), all = new Set([soon]); while (performance.now() - t0 < 1500) { await new Promise(requestAnimationFrame); all.add(see()); }
    return { soon, all: [...all] };
  }, sel); };
  const open = async (at: string) => { lag = 0; const live = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 20_000 }); await page.goto(at); await live; await page.waitForTimeout(1500); lag = 500; };

  await open('/settings');
  expect(await press('[data-look="theme:light"]', 'document.documentElement.dataset.theme')).toEqual({ soon: 'light', all: ['light'] });
  expect(await press('[data-look="theme:dark"]', 'document.documentElement.dataset.theme')).toEqual({ soon: 'dark', all: ['dark'] });
  const colour = await press('[data-look^="accent:#"]', 'document.documentElement.style.getPropertyValue("--accent")');
  expect(colour.soon).toMatch(/^#/); expect(colour.all).toHaveLength(1);
  await open('/search?q=harbour');
  expect(await press('.page-search [aria-label="Clear search"]', 'document.querySelector(".page-search input").value')).toEqual({ soon: '', all: [''] });
  await expect(page).toHaveURL(/\/search$/);
});

// The DJ's mic said "pressed" for good (1 Jan): the server lit it by its class, and it had stopped listening before the server ever wrote aria-pressed
test('a mark the server did not write goes back with its first answer, and what it did write stays', async ({ page }) => {
  await signIn(page);
  await page.locator('html[data-live]').waitFor({ state: 'attached', timeout: 20_000 });
  const marks = await page.evaluate(async () => {
    const box = document.createElement('div'); box.innerHTML = '<button type="button" class="t" aria-pressed="false">x</button>'; document.querySelector('main')!.append(box);
    const b = box.firstElementChild as HTMLElement, now = () => [b.className, b.getAttribute('aria-pressed')].join(' '), soon = () => new Promise((ok) => setTimeout(ok, 20)), out: string[] = [];
    b.click(); out.push(now()); b.className = 't on'; await soon(); out.push(now());
    b.className = 't'; await soon();
    b.click(); b.className = 't on'; b.setAttribute('aria-pressed', 'true'); await soon(); out.push(now());
    box.remove(); return out;
  });
  expect(marks).toEqual(['t true', 't on false', 't on true']);
});
