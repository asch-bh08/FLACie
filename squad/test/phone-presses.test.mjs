import test from 'node:test';
import assert from 'node:assert/strict';
import { read, slower } from './phone-presses.mjs';
test('a press that shows later than before is named, one frame and moving pictures are not', () => {
  const b = read('home | "Play" 48x48 | press in frame 2 | frame 1\nhome | "Next" 48x48 | press in frame 2 | frame 1\nhome | "More" 44x44 | press in frame 2 | frame 1\nhome | "Art" 9x9 | moves by itself | frame 1');
  const n = read('home | "Play" 59x59 | press in frame 3 | frame 1\nhome | "Next" 48x48 | press in frame 8 | frame 1\nhome | "More" 44x44 | press not shown | frame 1\nhome | "Art" 9x9 | press in frame 8 | frame 1');
  assert.deepEqual(slower(b, n), ['home "Next": frame 2 before, frame 8 now', 'home "More": frame 2 before, not shown now']);
});
