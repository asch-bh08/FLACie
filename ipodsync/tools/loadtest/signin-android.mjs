// Sign the app in to a mock Jellyfin with Quick Connect (the steps of smoke-android.mjs and dock-android.mjs), for drivers that only need a signed-in
// app on Home: dial-android.mjs, nocut-android.mjs. Starts the app from clean (pm clear) first.
import { requireEmulator, sh, sleep, dump, has, find, label, tapNode, tapAt, typeText, key, waitUi } from './adbui.mjs';
import { signIn as signInUi } from './signin-ui.mjs';

export const PKG = 'app.flacie';
export const launch = () => sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });

/** Seeds the mock's shared profile (what the app reads as this account's playlists and favourites). */
export async function seedProfile(mock, profile) {
  const r = await fetch(`${mock}/DisplayPreferences/ipodplayer?userId=x&client=ipodplayer`, { method: 'POST', headers: { 'X-Emby-Token': 'mock-token', 'content-type': 'application/json' },
    body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(profile) }, Client: 'ipodplayer' }) });
  if (!r.ok) throw new Error('profile not seeded: HTTP ' + r.status);
}

/** From clean to signed in on Home; true when the sign-in screens went away. The typing is signin-ui.mjs's: this file had a second copy without its cure for a
 *  slow emulator's keyboard, which swallowed the end of the address, and the walk then blamed whatever came next (23 Dec: "a song in the list"). */
export async function signIn(deviceMock) {
  try { await signInUi(deviceMock); } catch (e) { console.log(`FAIL signed in: ${e.message}`); return false; }
  const u = dump(), g = u && find(u, 'Got it'); if (g) { tapNode(g); await sleep(800); }
  return true;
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
