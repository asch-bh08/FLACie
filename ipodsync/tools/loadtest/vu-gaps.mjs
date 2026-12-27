// 4p3: how clear the numbers of the Retro desk's VU meter stand of its arc, its marks and each other, in hundredths of the dial's width. Run inside the page, by the web's
// spec (4p2-retro-in-step) and the phone's walk (retro-android), so both hold the same measure: it uses nothing from outside itself.
export function vuGaps(amp) {
  const svg = amp.querySelector('.vu-scale'), dial = svg.parentElement, box = (t) => { const b = t.getBBox(); return { t: t.textContent, x: b.x, y: b.y + b.height * .18, w: b.width, h: b.height * .64 }; };   // (a digit is about two thirds of its line)
  const nums = [...svg.querySelectorAll('text')].filter((t) => t.textContent !== 'VU').map(box);
  const pts = [];
  for (const p of svg.querySelectorAll('path')) for (let i = 0; i <= 200; i++) { const q = p.getPointAtLength(p.getTotalLength() * i / 200); pts.push({ x: q.x, y: q.y, r: parseFloat(p.getAttribute('stroke-width')) / 2 }); }
  for (const l of svg.querySelectorAll('line')) for (let i = 0; i <= 10; i++) { const g = (a) => +l.getAttribute(a); pts.push({ x: g('x1') + (g('x2') - g('x1')) * i / 10, y: g('y1') + (g('y2') - g('y1')) * i / 10, r: .4 }); }
  const gap = (b, p) => Math.hypot(Math.max(b.x - p.x, 0, p.x - b.x - b.w), Math.max(b.y - p.y, 0, p.y - b.y - b.h)) - p.r;
  const near = nums.map((b) => ({ t: b.t, gap: Math.min(...pts.map((p) => gap(b, p))) }));
  const between = nums.slice(1).map((b, i) => Math.max(b.x - nums[i].x - nums[i].w, Math.abs(b.y - nums[i].y) - b.h));
  const cut = nums.filter((b) => b.x < 0 || b.y < 0 || b.x + b.w > 100 || b.y + b.h > 60).map((b) => b.t);
  const needle = dial.querySelector('.needle'), unit = dial.offsetWidth / 100;
  return { near, between, cut, count: nums.length, tip: needle.offsetHeight / unit, wide: dial.offsetWidth, high: dial.offsetHeight, face: (dial.parentElement).offsetHeight };
}
/** What is wrong with it, '' when nothing is. */
export const vuWrong = (m) => [m.count !== 9 && `${m.count} numbers`, m.cut.length && `cut off: ${m.cut}`, Math.min(...m.near.map((n) => n.gap)) <= .6 && `a number on the line: ${JSON.stringify(m.near)}`,
  Math.min(...m.between) <= 1 && `numbers touch: ${m.between}`, (m.tip > 52.5 || m.tip < 48) && `the needle ends at ${m.tip}`, m.high > m.face + 1 && 'the scale is higher than its window'].filter(Boolean).join('; ');
