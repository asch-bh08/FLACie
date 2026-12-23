// One page or act of squad/shots/phone-driver.mjs as a walk of its own, so check.mjs --walk can run it on GitHub's emulators:
//   node squad/test/check.mjs --walk "page-android.mjs --page hand-over" "page-android.mjs --page one-cover"
const i = process.argv.indexOf('--page'); if (i < 0) { console.log('FAIL say which page: --page hand-over'); process.exit(1); }
process.env.SQUAD_PHONE_PAGE = process.argv[i + 1];
await import('../../../squad/shots/phone-driver.mjs');
