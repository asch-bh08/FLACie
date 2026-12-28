// How fast the phone app opens, the newest beta against this branch on one emulator, in turns (24 Dec, 4i2): cold-start.mjs with a queue left from last time
// (what a phone in daily use has: without it the queue, the player's songs and the media session cost nothing at a start) and coming back to the app;
// then opening each page, late frames while scrolling, a tap on a song to its sound, and memory: the lines that begin with NUMBER, one a number (feel.mjs).
//   node squad/test/check.mjs --walk "cold-start-android.mjs"      or by hand: MF_APKS=old.apk,new.apk and run-android.ps1 -Driver cold-start-android.mjs
// Its own flags go before cold-start.mjs's defaults: --starts 8, --modes installed,profile, --no-queue. Each build once and compiled, to stay short;
// --rounds 2: both twice in turns, for a difference smaller than the machine's own noise. --no-feel: the starts only.
// --only after (or before): that build alone, about half the time.
// --page Radio: opening that one page only (its name in feel.mjs's PAGES). --page scroll: only scrolling Home, Songs and Library, each frame split into the app's work and the drawing; --page scroll-more: the same for Albums, Artists, a long playlist, Radio and Settings.
const apks = String(process.env.MF_APKS ?? '').split(',').filter(Boolean), has = (n) => process.argv.includes('--' + n);
if (!has('apks')) {
  if (apks.length < 2) { console.log('FAIL nothing to compare: set MF_APKS=old.apk,new.apk'); process.exit(2); }
  const only = has('only') ? process.argv[process.argv.indexOf('--only') + 1] : '';
  process.argv.push('--apks', Array.from({ length: 2 * (Number(process.argv[process.argv.indexOf('--rounds') + 1 || Infinity]) || 1) }, (_, i) => i % 2).filter((i) => !only || only === (i ? 'after' : 'before')).map((i) => `${i ? 'after' : 'before'}=${apks[i]}`).join(','));
}
if (!has('starts')) process.argv.push('--starts', '4');
if (!has('modes')) process.argv.push('--modes', 'profile');
if (!has('settle')) process.argv.push('--settle', '12');
if (!has('feel') && !has('no-feel')) process.argv.push('--feel');
if (!has('queue') && !has('no-queue')) process.argv.push('--queue');
if (!has('warm')) process.argv.push('--warm', '3');
await import('./cold-start.mjs');
