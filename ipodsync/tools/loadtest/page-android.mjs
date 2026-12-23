// One of phone-shot.mjs's pages as a walk, so GitHub's emulators can take its pictures and run its checks (23 Dec: this PC's emulator was too slow to sign in):
//   node squad/test/check.mjs --walk "page-android.mjs --page song-menu" "page-android.mjs --page long-play" --no-wait
const at = process.argv.indexOf('--page');
if (at < 0) { console.log('Error: name a page, --page song-menu'); process.exit(2); }
process.env.SQUAD_PHONE_PAGE = process.argv[at + 1];
await import('../../../squad/shots/phone-driver.mjs');
