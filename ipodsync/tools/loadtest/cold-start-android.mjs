// How fast the phone app opens, the newest beta against this branch on one emulator, in turns (24 Dec, 4i2): cold-start.mjs with a queue left from last time
// (what a phone in daily use has: without it the queue, the player's songs and the media session cost nothing at a start) and coming back to the app.
//   node squad/test/check.mjs --walk "cold-start-android.mjs"      or by hand: MF_APKS=old.apk,new.apk and run-android.ps1 -Driver cold-start-android.mjs
// Its own flags go before cold-start.mjs's defaults: --starts 5, --modes profile, --no-queue.
const apks = String(process.env.MF_APKS ?? '').split(',').filter(Boolean), has = (n) => process.argv.includes('--' + n);
if (!has('apks')) {
  if (apks.length < 2) { console.log('FAIL nothing to compare: set MF_APKS=old.apk,new.apk'); process.exit(2); }
  process.argv.push('--apks', [0, 1, 0, 1].map((i) => `${i ? 'after' : 'before'}=${apks[i]}`).join(','));
}
if (!has('starts')) process.argv.push('--starts', '6');
if (!has('queue') && !has('no-queue')) process.argv.push('--queue');
if (!has('warm')) process.argv.push('--warm', '5');
await import('./cold-start.mjs');
