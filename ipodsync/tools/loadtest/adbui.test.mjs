import test from 'node:test';
import assert from 'node:assert/strict';
import { missing } from './adbui.mjs';

// 23 Dec: a slow emulator lost the end of the server's address and the walks went on with it
test('what a slow emulator lost of an address is the part still to type', () => {
  const url = 'http://10.0.2.2:8096';
  assert.equal(missing(url, ['Its address', 'http://10.0.2.2:']), '8096');
  assert.equal(missing(url, ['Its address', 'http:']), '//10.0.2.2:8096');   // only the first five letters came (the viz walk, 23 Dec)
  assert.equal(missing(url, ['Its address', url]), '');
  assert.equal(missing(url, ['Its address', '']), null);
  assert.equal(missing(url, ['http://10.0.2.2:896']), null);   // a letter lost in the middle: nothing to go on from, the walk clears the field and tries again
});
