// One page of the phone app as a picture, on GitHub's emulator: what squad/shots/phone-shot.mjs makes on the Windows PC, as a walk (4d4).
//   node squad/test/check.mjs --walk "phone-page-android.mjs --page playing --width 390"
const i = process.argv.indexOf('--page'); process.env.SQUAD_PHONE_PAGE = i > 0 ? process.argv[i + 1] : 'home';
await import('../../../squad/shots/phone-driver.mjs');
