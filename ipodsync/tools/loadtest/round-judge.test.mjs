// Each red of the phone's round before a release, made to happen once (4u2). Run by web-smoke.yml at every push.
import test from 'node:test'; import assert from 'node:assert/strict';
import { NEVER, judgeRadio, pressed, slowerPresses } from './round-judge.mjs';

const ns = (ms) => Math.round(ms * 1e6), stats = (...f) => ['---PROFILEDATA---', 'Flags,IntendedVsync,FrameCompleted,', ...f.map(([a, b]) => `0,${ns(a)},${ns(b)},`), '---PROFILEDATA---'].join('\n');
const input = `RecentQueue: length=2\n  MotionEvent(deviceId=0, eventTime=${ns(900)}ns, source=TOUCHSCREEN, displayId=0, action=DOWN, x), age=9ms\n  MotionEvent(deviceId=0, eventTime=${ns(5000)}ns, source=TOUCHSCREEN, displayId=0, action=DOWN, x), age=5ms\n  MotionEvent(deviceId=0, eventTime=${ns(5010)}ns, source=TOUCHSCREEN, displayId=0, action=UP, x), age=5ms`;
test('a press: the first picture after the finger, and the end of that movement', () => {
  assert.deepEqual(pressed(input, stats([4000, 4020], [5005, 5040], [5040, 5090], [5300, 5330], [5900, 5950])), { lit: 40, there: 330 });
  assert.deepEqual(pressed(input, stats([4000, 4020])), { lit: NEVER, there: NEVER });
  assert.deepEqual(pressed(input, stats([4700, 4720], [4800, 4820], [4900, 4920], [5005, 5040])), { moving: true });
  assert.equal(pressed('nothing', stats([5005, 5040])), null);
});
const p = (...l) => l.map((x) => ({ lit: x, there: x + 100 }));
test('a slower button is red; the ups and downs of a machine, a new button and one that got quicker are not', () => {
  const old = new Map([['home | Play', p(60, 70, 90)], ['home | Next', p(60, 70, 90)], ['home | Shaky', p(60, 70, 400)], ['home | Dead', p(60, 70, 90)], ['home | Quick', p(300, 310, 320)]]);
  const now = new Map([['home | Play', p(70, 90, 140)], ['home | Next', p(240, 250, 260)], ['home | Shaky', p(200, 300, 310)], ['home | Dead', p(NEVER, NEVER, NEVER)], ['home | Quick', p(50, 60, 70)], ['home | New', p(900, 900, 900)]]);
  const r = slowerPresses(old, now); assert.equal(r.both, 5); assert.deepEqual(r.out.map((x) => [x.name, x.was, x.is]), [['home | Dead', 70, NEVER], ['home | Next', 70, 250]]);
});
test('a page that is soon lit and comes late is red too', () => {
  const r = slowerPresses(new Map([['a', [1, 2, 3].map((i) => ({ lit: 50, there: 300 + i }))]]), new Map([['a', [1, 2, 3].map((i) => ({ lit: 50, there: 900 + i }))]]));
  assert.deepEqual(r.out, [{ name: 'a', what: 'there', was: 302, is: 902 }]);
});

// a minute and a half of one song, half a minute of adverts, another song; the phone some seconds behind
const said = (t) => t < 90_000 ? 'Song 4' : t < 120_000 ? null : 'Song 8', to = 210_000;
const looks = (change = (l) => l) => Array.from({ length: 210 }, (_, i) => { const t = i * 1000, x = said(t - 12_000); return change({ t, d: x ? `${x}, Artist 3, Lab Drops FM` : 'Ad break, Lab Drops FM', cover: !!x }, i); });
const hour = (o) => judgeRadio({ changes: [[-5000, 3]], from: 0, to, looks: looks(), said, ...o }).bad;
test('radio that plays on, a short gap, and a slow turn from the adverts are no red', () => {
  assert.deepEqual(hour(), []); assert.deepEqual(hour({ changes: [[-5000, 3], [40_000, 6], [41_500, 3], [130_000, 6], [134_000, 3]] }), []);
});
test('a stop is red, also one that lasts to the end', () => {
  assert.deepEqual(hour({ changes: [[-5000, 3], [40_000, 6], [43_000, 3]] }), ['stopped at 40 s for 3.0 s']);
  assert.deepEqual(hour({ changes: [[-5000, 3], [200_000, 1]] }), ['stopped at 200 s for 10.0 s']);
});
test('a lost name and a lost cover are red, one that is away for a moment is not', () => {
  const away = (a, b, what) => looks((l, i) => i >= a && i < b ? { ...l, ...what } : l);
  assert.deepEqual(hour({ looks: away(50, 58, { d: 'Lab Drops FM', cover: false }) }), []);
  assert.deepEqual(hour({ looks: away(50, 70, { d: 'Lab Drops FM' }) }), ['the name of Song 4 away from 50 s on ("Lab Drops FM")']);
  assert.deepEqual(hour({ looks: away(160, 180, { cover: false }) }), ['the cover of Song 8 away from 160 s on']);
  assert.deepEqual(hour({ looks: looks((l) => ({ ...l, cover: null })) }), ['the cover was never looked at']);
});
