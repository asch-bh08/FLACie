// Sign the app in to a mock Jellyfin with Quick Connect (the steps of smoke-android.mjs and dock-android.mjs), for drivers that only need a signed-in
// app on Home: dial-android.mjs, nocut-android.mjs. Starts the app from clean (pm clear) first.
import { requireEmulator, sh, sleep, dump, has, find, label, tapNode, tapAt, typeText, key, waitUi } from './adbui.mjs';

export const PKG = 'app.flacie';
export const launch = () => sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });

/** Seeds the mock's shared profile (what the app reads as this account's playlists and favourites). */
export async function seedProfile(mock, profile) {
  const r = await fetch(`${mock}/DisplayPreferences/ipodplayer?userId=x&client=ipodplayer`, { method: 'POST', headers: { 'X-Emby-Token': 'mock-token', 'content-type': 'application/json' },
    body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(profile) }, Client: 'ipodplayer' }) });
  if (!r.ok) throw new Error('profile not seeded: HTTP ' + r.status);
}

/** From clean to signed in on Home; true when the sign-in screens went away. */
export async function signIn(deviceMock) {
  requireEmulator();   // it clears the app: only ever on an emulator
  sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`);
  sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
  sh(`pm revoke ${PKG} android.permission.READ_MEDIA_AUDIO`, { quiet: true });
  launch();
  let ui = await waitUi((n) => has(n, 'Sign in with Jellyfin'), 120000, 2000);
  if (!ui) return false;
  tapNode(find(ui, 'Sign in with Jellyfin'));
  ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 30000, 1000);
  const field = ui?.find((n) => /EditText/.test(n.cls));
  if (!field) return false;
  // the address is read back whole before it is used, and once more with the keyboard away: on a slow emulator typed letters went missing, the walk went
  // on with "http://10.0.2.2:83", and failed much later on something else (23 Dec). After a first miss it is typed a few letters at a time
  const typed = () => (dump() || []).find((n) => /EditText/.test(n.cls))?.text ?? '';
  let whole = false;
  for (let i = 0; i < 6 && !whole; i++) {
    tapAt(field.cx, field.cy); await sleep(600); key('KEYCODE_MOVE_END'); key('--longpress KEYCODE_DEL'); await sleep(300);
    for (let k = 0; k < 3; k++) key('KEYCODE_DEL ' + 'KEYCODE_DEL '.repeat(12));
    if (i === 0) typeText(deviceMock);
    else { await sleep(1500); for (const part of deviceMock.match(/.{1,5}/g)) { sh(`input text '${part}'`); await sleep(500); } }
    for (let k = 0; k < 4 && !whole; k++) { await sleep(1000); whole = typed() === deviceMock; }
    if (!whole) continue;
    key('KEYCODE_BACK'); await sleep(800); whole = typed() === deviceMock;
  }
  if (!whole) throw new Error(`the emulator typed "${typed()}" instead of ${deviceMock}: nothing was signed in, so nothing was tested`);
  ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 20000, 1000);
  if (!ui) return false;
  tapNode(find(ui, 'Sign in with Quick Connect'));
  const ok = !!await waitUi((n) => !has(n, 'Sign in with Quick Connect') && !has(n, 'Jellyfin server') && !has(n, 'Signing in'), 60000, 1500);
  await sleep(5000);
  const u = dump(); const g = u && find(u, 'Got it'); if (g) { tapNode(g); await sleep(800); }
  return ok;
}

/** A screen read now and then comes back empty on the emulator: read again until it has something. */
export async function dumpSure() { for (let i = 0; i < 5; i++) { const u = dump(); if (u && u.length > 5) return u; await sleep(800); } return dump() || []; }

/** Taps a tab of the bottom bar by name. */
export function tapNav(name) { const u = dump(); const n = u && u.find((x) => label(x).toLowerCase() === name.toLowerCase() && x.cy >= 1900); if (n) { tapNode(n); return true; } return false; }

/** The admin's setup guide sits on Home above everything until its Done: scroll down to it and press it, then back to the top. */
export async function dismissGuide() {
  let h = await dumpSure();
  for (let i = 0; i < 6; i++) {
    const d = h.find((x) => label(x) === 'Done');
    if (d) { tapNode(d); await sleep(1500); break; }
    sh('input swipe 540 1600 540 900 300'); await sleep(900); h = await dumpSure();
  }
  // (from beside the covers of Home: at 540,700 lies the big one since 4b1, and a slow emulator made a tap of a swipe, so a song played before the walk began; 51377362207)
  for (let i = 0; i < 5; i++) { sh('input swipe 270 800 270 1700 200'); await sleep(400); }
  await sleep(1000);
}
