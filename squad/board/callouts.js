/* callouts: what is different in this version, shown on the picture itself. Put data-diff="Two or three words" on each thing that differs from the other versions. */
(() => {
  const NS = 'http://www.w3.org/2000/svg', INK = '#ffd23f', box = document.createElement('div'); box.style.cssText = 'position:fixed;inset:0;z-index:2147483000;pointer-events:none';
  const mk = (tag, at) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); return e; };
  // The part of it that can really be seen: not what is scrolled away inside a frame.
  const seen = (e) => { let { left, top, right, bottom } = e.getBoundingClientRect(); for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { if (getComputedStyle(p).overflow === 'visible') continue; const r = p.getBoundingClientRect(); left = Math.max(left, r.left); top = Math.max(top, r.top); right = Math.min(right, r.right); bottom = Math.min(bottom, r.bottom); } return { left, top, right, bottom, width: right - left, height: bottom - top }; };
  let first = true;
  function draw() {
    const W = innerWidth, H = innerHeight, small = W === 1100 && H === 757, px = small ? 34 : W < 700 ? 13 : 17; // 1100 by 757 is the Hub's small preview: it is shrunk to a third
    for (const [s, words] of Object.entries(window.DIFFS ?? {})) { const e = s.split('|').flatMap((q) => [...document.querySelectorAll(q)]).find((y) => y.getClientRects().length); document.querySelectorAll('[data-diff]').forEach((y) => { if (y !== e && y.dataset.diff === words) delete y.dataset.diff; }); if (e) e.dataset.diff = words; }
    const all = [...document.querySelectorAll('[data-diff]')].filter((e) => e.getClientRects().length);
    if (first && all.length) { first = false; const r = all[0].getBoundingClientRect(); if (r.bottom > H * .92 || r.top < 0) scrollBy(0, r.top - H * .35); }
    const svg = mk('svg', { width: W, height: H, style: `all:initial;position:absolute;left:0;top:0;width:${W}px;height:${H}px;max-width:none;overflow:visible;pointer-events:none` }), free = { l: 8, r: 8 }; box.replaceChildren(svg);
    for (const e of all.map((x) => [x, seen(x)]).filter(([, r]) => r.width > 8 && r.height > 8 && r.bottom > 0 && r.top < H).sort((a, b) => a[1].top - b[1].top)) {
      const [x, r] = e, left = r.left + r.width / 2 < W / 2, t = document.createElement('b'); t.textContent = x.dataset.diff;
      t.style.cssText = `position:absolute;${left ? 'left' : 'right'}:8px;max-width:${small ? 270 : Math.max(96, Math.min(230, W * .3))}px;padding:.3em .55em;border-radius:.6em;background:${INK};color:#16130a;font:700 ${px}px/1.15 system-ui,sans-serif;box-shadow:0 2px 14px #0009`;
      box.append(t); const s = left ? 'l' : 'r', h = t.offsetHeight, y = Math.max(free[s], Math.min(H - h - 8, r.top + r.height / 2 - h / 2)); t.style.top = `${y}px`; free[s] = y + h + 8;
      svg.append(mk('rect', { x: r.left - 3, y: r.top - 3, width: r.width + 6, height: r.height + 6, rx: 12, style: `fill:none;stroke:${INK};stroke-width:${small ? 5 : 3}` }));
      const c = t.getBoundingClientRect();
      if (c.left < r.right - 12 && r.left < c.right && r.width < W * .95 && r.height < H * .3) { // no room beside it, as on a phone: it goes under it (or over it) and never on top of what it points at (4j5)
        const mid = r.left + r.width / 2, gap = small ? 44 : 24, up = r.bottom + gap + h > H - 8, ly = up ? r.top - gap - h : r.bottom + gap, lx = Math.max(8, Math.min(W - c.width - 8, mid - c.width / 2)), ty = up ? r.top - 5 : r.bottom + 5, k = small ? 22 : 11, d = up ? -k : k;
        t.style.left = `${lx}px`; t.style.right = 'auto'; t.style.width = `${Math.ceil(c.width)}px`; t.style.top = `${ly}px`; const ax = Math.max(lx + 14, Math.min(lx + c.width - 14, mid));
        svg.append(mk('line', { x1: ax, y1: up ? ly + h : ly, x2: ax, y2: ty, style: `stroke:${INK};stroke-width:${small ? 6 : 3}` }), mk('polygon', { points: `${ax},${ty} ${ax - k * .6},${ty + d} ${ax + k * .6},${ty + d}`, style: `fill:${INK}` })); free[s] = Math.max(8, y - 8); continue;
      }
      const b = c, x1 = left ? b.right : b.left, y1 = y + h / 2, far = small ? 60 : 30, x2 = left ? Math.max(r.left - 5, Math.min(x1 + far, r.right - 8)) : Math.min(r.right + 5, Math.max(x1 - far, r.left + 8)), y2 = Math.max(r.top + 8, Math.min(r.bottom - 8, y1));
      const a = Math.atan2(y2 - y1, x2 - x1), k = small ? 22 : 11, p = (d) => `${x2 - k * Math.cos(a + d)},${y2 - k * Math.sin(a + d)}`;
      svg.append(mk('line', { x1, y1, x2, y2, style: `stroke:${INK};stroke-width:${small ? 6 : 3}` }), mk('polygon', { points: `${x2},${y2} ${p(.5)} ${p(-.5)}`, style: `fill:${INK}` }));
    }
  }
  addEventListener('load', () => { document.body.append(box); draw(); setTimeout(draw, 400); setTimeout(draw, 1500); }); addEventListener('resize', draw); addEventListener('scroll', draw, { capture: true, passive: true }); addEventListener('click', () => { setTimeout(draw, 60); setTimeout(draw, 700); });
})();
