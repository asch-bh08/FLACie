// Signs the app on the emulator in to the mock Jellyfin with Quick Connect, from a freshly cleared app. The address is typed, read back, and typed
// again until it is right: a busy emulator drops letters (22 Dec: "ht" was all that arrived, and the run waited at the sign-in for ever).
import { sh, sleep, drag, has, onScreen, find, label, tapNode, tapAt, typeText, key, waitUi, dump, requireEmulator } from './adbui.mjs';

const PKG = 'app.flacie';

const field = (n) => n?.find((x) => /EditText/.test(x.cls));

/** On the server's page ([ui]): the address into its box, and Sign in with Quick Connect pressed. */
export async function typeAddress(ui, server) {
  // typed keys go through the emulator's own keyboard first, and on a slow machine that swallows them (23 Dec: nothing, or the first half of the
  // address, nine times in a row): it is switched off while the address is typed, so each letter goes straight to the box
  // (every one of them: with only the first off Android brought up voice typing in its place, and its panel took the letters, 24 Dec)
  const ime = sh('settings get secure default_input_method', { quiet: true }).trim(), hasIme = /^[\w.]+\/[\w.]+$/.test(ime);
  const imes = hasIme ? sh('ime list -s', { quiet: true }).split(/\s+/).filter((x) => /^[\w.]+\/[\w.]+$/.test(x) && x !== ime) : [];
  if (hasIme) { for (const x of [...imes, ime]) sh(`ime disable ${x}`, { quiet: true }); await sleep(800); }
  try { for (let i = 0; ; i++) {
    // (the box can be away for a moment: a dialog over it, or a screen read while it was being drawn. Read again, and said in words if it stays away; it was
    // "reading 'cx' of undefined" and the walk stopped before its first check, 23 Dec)
    if (!field(ui)) { ui = await waitUi((n) => field(n) || has(n, "isn't responding"), 20000, 1000) ?? ui; const w = find(ui, /^Wait$/); if (!field(ui) && w) { tapNode(w); ui = await waitUi((n) => field(n), 20000, 1000) ?? ui; } }
    const f = field(ui); if (!f) throw new Error(`the address box went away; on screen: ${ui.map(label).filter(Boolean).slice(0, 12).join(' | ')}`);
    tapAt(f.cx, f.cy); await sleep(700);
    key('KEYCODE_MOVE_END');
    // the first half stood there, right, nine times in a row (23 Dec): only what is missing is typed then, instead of all of it again
    const half = f.text && f.text !== server && server.startsWith(f.text) ? f.text : '';
    if (!half) sh(`input keyevent ${Array((f.text || '').length + 4).fill('KEYCODE_DEL').join(' ')}`);
    typeText(server.slice(half.length)); await sleep(900);
    ui = dump() ?? ui;
    for (let k = 0, was = null; k < 6 && field(ui)?.text !== server && field(ui)?.text !== was; k++) { was = field(ui)?.text; await sleep(700); ui = dump() ?? ui; }   // still arriving: read when it stands still
    if (field(ui)?.text === server) break;
    // the emulator's own keyboard can freeze as it starts for the first time on a slow machine (22 Dec): its box is answered with Wait
    if (has(ui, "Gboard isn't responding")) { console.log('the keyboard froze: waiting for it'); tapNode(find(ui, 'Wait')); await sleep(10000); ui = await waitUi((n) => field(n), 20000, 1000) ?? ui; }
    if (i >= 8) throw new Error(`the address could not be typed: "${field(ui)?.text}"`);
    console.log(`typed "${field(ui)?.text}", again`);
  }
  // pressed while the keyboard is still off: switched on first, it was only just rising when Back was meant to close it, and Back left the page instead (23 Dec)
  // (Android's word for it, mInputShown, stays true with every keyboard switched off; what counts is a keyboard's window with something drawn in it. Three
  // walks of the night of 29 Dec left the page three times that way and tested nothing)
  if (/mInputShown=true/.test(sh('dumpsys input_method', { quiet: true })) && /mHasSurface=true/.test(sh('dumpsys window InputMethod', { quiet: true }))) { key('KEYCODE_BACK'); await sleep(800); }
  // (Android can say a keyboard is up when none is, and Back left the page: said to the caller, who goes in again, 24 Dec)
  ui = await waitUi((n) => has(n, 'Sign in with Quick Connect') || has(n, 'Sign in with Jellyfin'), 60000, 1000);
  if (ui && !has(ui, 'Sign in with Quick Connect')) return false; if (!ui) throw new Error('the Quick Connect button went away after the address was typed');
  tapNode(find(ui, 'Sign in with Quick Connect')); await sleep(800); return true;
  } finally { if (hasIme) { for (const x of [...imes, ime]) sh(`ime enable ${x}`, { quiet: true }); sh(`ime set ${ime}`, { quiet: true }); } }
}

export async function signIn(server) {
  requireEmulator();   // it clears the app: only ever on an emulator (emulator-NNNN), never a real phone
  sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`);
  sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
  // a walk that measures motion has the phone's animations on, and the covers behind these pages then never stand still: such a screen can often not be read, and
  // the address box "never came" (24 Dec). Signing in is not what is measured: still while it lasts, moving again after it
  const moving = sh('settings get global animator_duration_scale', { quiet: true }).trim(), wasOn = Number(moving) > 0;
  if (wasOn) sh('settings put global animator_duration_scale 0');
  try { await signInStill(server); } finally { if (wasOn) sh(`settings put global animator_duration_scale ${moving}`); }
  // (the app reads the setting as it comes on screen)
  if (wasOn) { key('KEYCODE_HOME'); await sleep(1500); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(2500); }
}
async function signInStill(server) {
  sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });
  let ui = await waitUi((n) => has(n, 'Sign in with Jellyfin'), 120000, 1500);
  if (!ui) throw new Error('the sign-in screen never came');
  for (let go = 0, typed = false; !typed; go++) {
  if (go > 2) throw new Error('Back left the sign-in page three times');
  if (go) console.log('Back left the sign-in page: in again');
  const start = ui;
  // a tap can get lost just after the emulator booted (22 Dec, twice; never in ten later fresh starts: first-tap-android.mjs): again, and it says so
  for (let i = 0; i < 3; i++) {
    // where the button is now, not where it was first seen: with the phone's animations on it was still sliding in, and three taps went beside it (23 Dec)
    await sleep(700); tapNode(find(dump() ?? start, 'Sign in with Jellyfin') ?? find(start, 'Sign in with Jellyfin'));
    ui = await waitUi((n) => has(n, 'Sign in with Quick Connect') && field(n), 15000, 1000);
    if (ui) break;
    console.log(`the tap on Sign in with Jellyfin did nothing (${i + 1})`);
  }
  if (!ui) throw new Error(`the server address box never came; ${onScreen()}`);
  typed = await typeAddress(ui, server) !== false; if (!typed) ui = dump() ?? start;
  }
  const inside = await waitUi((n) => !has(n, 'Sign in with Quick Connect') && !has(n, 'Signing in') && (has(n, 'Library') || has(n, 'Explore')), 180000, 1500);
  if (!inside) throw new Error('not signed in after three minutes');
  await sleep(3000);
}

/** The first visit's cards on Home (the welcome, an admin's setup guide) put away with their own buttons, then back to the top: they push Home's rows
 *  off the screen (4c0; the pictures do the same in squad/shots/phone-driver.mjs). Call it on Home. */
export async function welcomeAway() {
  let down = 0;
  for (let i = 0; i < 10; i++) {
    const u = dump() || [], b = u.find((x) => /^(Got it|Done)$/.test(label(x)) && x.cy > 150 && x.cy < 1950);
    if (b) { tapNode(b); await sleep(900); continue; }
    if (!u.some((x) => /^(Welcome to FLACie|Setting up FLACie|Your music|Getting new songs|Who can do what|The DJ and Alexa|Devices and Jams)$/.test(label(x)))) break;
    drag(540, 1500, 540, 900); down++; await sleep(900);
  }
  for (let i = 0; i < down + 1; i++) { drag(540, 700, 540, 1700); await sleep(500); }
}
