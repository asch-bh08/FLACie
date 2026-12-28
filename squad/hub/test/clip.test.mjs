// The screenshot tool (4t8): a click finds the button, the label or the cover that is there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { finder, roomy } from '../public/clip-find.js';

const W = 390, H = 600, near = (b, [x, y, w, h], m = 4) => assert.ok(Math.abs(b.x - x) <= m && Math.abs(b.y - y) <= m && Math.abs(b.w - w) <= 2 * m && Math.abs(b.h - h) <= 2 * m, `${JSON.stringify(b)} is not ${[x, y, w, h]}`);
function screen() {
  const data = new Uint8ClampedArray(W * H * 4), box = (x, y, w, h, c) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { const v = typeof c === 'function' ? c(i - x, j - y) : c; data.set([...v, 255], (j * W + i) * 4); } };
  const words = (x, y, n, c) => { for (let i = 0; i < n; i++) box(x + i * 9, y, 5, 12, c); };
  box(0, 0, W, H, [16, 20, 22]);
  box(20, 40, 160, 48, [232, 119, 79]); words(70, 58, 7, [20, 10, 8]);                  // a button with a word
  box(20, 120, 350, 200, [30, 38, 41]); box(40, 140, 120, 120, (i, j) => [(i * 7 + j * 3) % 255, (i * j) % 255, (j * 11) % 255]); words(180, 150, 12, [240, 235, 225]);   // a card, a cover, a title
  words(30, 400, 14, [240, 235, 225]);                                                   // a label on the page itself
  box(300, 500, 44, 44, (i) => [40 + i, 90, 200 - i]);                                   // a tile that changes shade
  return { data, width: W, height: H };
}
const find = finder(screen()), meant = (x, y) => { const r = find(x, y); return r.parts[r.at]; };
test('a button, pressed on its word or beside it', () => { near(meant(95, 63), [20, 40, 160, 48]); near(meant(30, 50), [20, 40, 160, 48]); near(meant(76, 64), [20, 40, 160, 48]); });
test('a cover is the cover, not the card it is on', () => near(meant(100, 200), [40, 140, 120, 120]));
test('a title on a card and a label on the page are the words', () => { near(meant(220, 156), [180, 150, 104, 12]); near(meant(90, 406), [30, 400, 122, 12]); });
test('a tile that changes shade is one part', () => near(meant(320, 520), [300, 500, 44, 44]));
test('the card is there one step larger', () => { const r = find(100, 200), i = r.parts.findIndex((p) => p.w > 340 && p.w < 360); assert.ok(i > r.at); });
test('a press just beside a label means the label', () => near(meant(172, 406), [30, 400, 122, 12]));
test('a click on nothing still gives a part, inside the picture', () => { const r = find(200, 580), b = roomy(r.parts[r.at], W, H); assert.ok(b.w > 0 && b.x >= 0 && b.y >= 0 && b.x + b.w <= W && b.y + b.h <= H); });
