import test from 'node:test';
import assert from 'node:assert/strict';
import { label, missing, parseDump, shadeOver, stopper } from './adbui.mjs';

// 23 Dec: a slow emulator lost the end of the server's address and the walks went on with it
test('what a slow emulator lost of an address is the part still to type', () => {
  const url = 'http://10.0.2.2:8096';
  assert.equal(missing(url, ['Its address', 'http://10.0.2.2:']), '8096');
  assert.equal(missing(url, ['Its address', 'http:']), '//10.0.2.2:8096');   // only the first five letters came (the viz walk, 23 Dec)
  assert.equal(missing(url, ['Its address', url]), '');
  assert.equal(missing(url, ['Its address', '']), null);
  assert.equal(missing(url, ['http://10.0.2.2:896']), null);   // a letter lost in the middle: nothing to go on from, the walk clears the field and tries again
});

// 27 Dec: the shade lay over the app, and every step after it was a FAIL about a button that was there all along
test("Android's shade over the app is told from the app's own pages", () => {
  const n = (...t) => t.map((text) => ({ text, desc: '' }));
  assert.equal(shadeOver(n('Internet, AndroidWifi', 'Internet', 'Bluetooth, On', 'Bluetooth', 'Flashlight, Off', 'Do Not Disturb, Off', 'Song 10 by Artist 010 is playing')), true);
  assert.equal(shadeOver(n('Close Now Playing', 'Bluetooth', 'Internet radio', 'Settings', 'Flashlight', 'Seek')), false);
  assert.equal(shadeOver(n('Library', 'Songs', 'Home')), false);
});

test('a walk is over at its second FAIL, at once when the app crashed, and never unless it was asked', () => {
  const walk = (most, ...lines) => { let at = 0, i = 0; const see = stopper(most, () => { at = i; }); for (const l of lines) { i++; see(l); } return at; };
  assert.equal(walk(2, 'PASS a', 'FAIL b', 'PASS c', '[weak] FAIL d', 'FAIL e'), 4);
  assert.equal(walk(2, 'PASS a', 'THE APP CRASHED: x', 'FAIL b'), 2);
  assert.equal(walk(2, 'FAIL a', 'PASS nothing FAIL about it'), 0);
  assert.equal(walk(0, 'FAIL a', 'FAIL b', 'THE APP CRASHED'), 0);
});

// 24 to 27 Dec: "13 songs" stood on the page with a space that never breaks, which looks the same, and every walk that waited for it said the page was not there
test('a space that never breaks reads as a space', () => {
  const [n] = parseDump('<node text="13\u00a0songs \u00b7 69\u00a0min" content-desc="" bounds="[0,0][10,10]" /><node text="1&#160;song" bounds="[0,0][10,10]" />');
  assert.equal(label(n), '13 songs \u00b7 69 min');
  assert.equal(label(parseDump('<node text="1&#160;song" bounds="[0,0][10,10]" />')[0]), '1 song');
});
