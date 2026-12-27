// Sign the app in to a mock Jellyfin with Quick Connect (the steps of smoke-android.mjs and dock-android.mjs), for drivers that only need a signed-in
// app on Home: dial-android.mjs, nocut-android.mjs. Starts the app from clean (pm clear) first.
import { requireEmulator, sh, sleep, drag, dump, has, find, label, tapNode, waitUi } from './adbui.mjs';
import { typeAddress } from './signin-ui.mjs';

export const PKG = 'app.flacie';
export const launch = () => sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });

/** Seeds the mock's shared profile (what the app reads as this account's playlists and favourites). */
export async function seedProfile(mock, profile) {
  const r = await fetch(`${mock}/DisplayPreferences/ipodplayer?userId=x&client=ipodplayer`, { method: 'POST', headers: { 'X-Emby-Token': 'mock-token', 'content-type': 'application/json' },
    body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(profile) }, Client: 'ipodplayer' }) });
  if (!r.ok) throw new Error('profile not seeded: HTTP ' + r.status);
}

/** From clean to signed in on Home; true when the sign-in screens went away. [justIn] is run at that very moment. */
export async function signIn(deviceMock, justIn) {
  requireEmulator();   // it clears the app: only ever on an emulator
  sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`);
  sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
  sh(`pm revoke ${PKG} android.permission.READ_MEDIA_AUDIO`, { quiet: true });
  // (opened again when it is not there: Android was still clearing the app's data and took the fresh start with it, and the walk looked at the launcher for two minutes, 27 Dec)
  let ui = null;
  for (let go = 0; go < 4 && !ui; go++) { launch(); ui = await waitUi((n) => has(n, 'Sign in with Jellyfin'), 35000, 2000); }
  if (!ui) { console.log(`no sign-in page; on screen: ${(dump() ?? []).map(label).filter(Boolean).slice(0, 12).join(' | ')}`); return false; }
  // the address goes in the one way every walk has it (signin-ui.mjs), with the emulator's keyboard off. This had a way of its own: when Android said there was a
  // keyboard and there was none, Back left the page, and six more tries typed beside it ("the emulator typed \"\"", 24 Dec)
  let typed = false;
  for (let go = 0; go < 3 && !typed; go++) {
    ui = await waitUi((n) => has(n, 'Sign in with Jellyfin') || has(n, 'Sign in with Quick Connect'), 30000, 1000);
    for (let i = 0; i < 3 && ui && !has(ui, 'Sign in with Quick Connect'); i++) { await sleep(700); const b = find(dump() ?? ui, 'Sign in with Jellyfin'); if (b) tapNode(b); ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 15000, 1000) ?? ui; }
    if (!ui || !has(ui, 'Sign in with Quick Connect')) return false;
    typed = await typeAddress(ui, deviceMock) !== false;
  }
  if (!typed) throw new Error('Back left the sign-in page three times: nothing was signed in, so nothing was tested');
  const ok = !!await waitUi((n) => !has(n, 'Sign in with Quick Connect') && !has(n, 'Jellyfin server') && !has(n, 'Signing in'), 60000, 1500);
  if (ok && justIn) await justIn();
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
    drag(540, 1600, 540, 900); await sleep(900); h = await dumpSure();
  }
  // (from beside the covers of Home: at 540,700 lies the big one since 4b1, and a slow emulator made a tap of a swipe, so a song played before the walk began; 51377362207)
  // (and a drag that always moves: with the radio strip over them the covers lie lower, under 270,800 too; 25 Dec)
  for (let i = 0; i < 5; i++) { drag(270, 800, 270, 1700); await sleep(400); }
  await sleep(1000);
}
