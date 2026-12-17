// Does a brand-new install always open? (17 Dec: the release check once found Android's home page instead of FLACie right after the emulator booted.)
// Clears the app and opens it 15 times, the first at once after the boot as the release check does, and says for each what was in front, and why FLACie
// went if it did. Started by run-android.ps1 -Driver starts-android.mjs (phone-all.sh starts).
import fs from 'node:fs';
import path from 'node:path';
import { requireEmulator, sh, sleep, setAdb, shot } from './adbui.mjs';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const SHOTS = arg('shots', 'C:/wt/android-shots/starts'), PKG = 'app.flacie';
setAdb(arg('adb', '')); fs.mkdirSync(SHOTS, { recursive: true }); requireEmulator();
const front = () => (/(?:topResumedActivity|mResumedActivity)[^\n]*? (\S+\/\S+)/.exec(sh('dumpsys activity activities', { quiet: true }) || '') || [])[1] || 'nothing';
let ok = 0, bad = 0;
for (let i = 0; i < 15; i++) {
  sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`); sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
  sh(`pm revoke ${PKG} android.permission.READ_MEDIA_AUDIO`, { quiet: true }); sh('logcat -c', { quiet: true });
  const said = (sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }) || '').trim().replace(/\s+/g, ' ');
  await sleep(i % 2 ? 4000 : 9000);
  const f = front(), good = f.includes(`${PKG}/com.ipodemu.ui.MainActivity`); good ? ok++ : bad++;
  console.log(`${good ? 'PASS' : 'FAIL'} start ${i + 1} (in front: ${f})`);
  if (!good) {
    shot(path.join(SHOTS, `start-${i + 1}.png`));
    const log = sh('logcat -d', { quiet: true }) || ''; fs.writeFileSync(path.join(SHOTS, `start-${i + 1}.txt`), log);
    console.log('  ' + said); for (const l of log.split('\n').filter((l) => /AndroidRuntime|am_crash|Force stopping|Killing|START u0|ActivityTaskManager/.test(l) && /flacie|launcher|AndroidRuntime/i.test(l)).slice(0, 25)) console.log('  ' + l.trim().slice(0, 220));
  }
}
console.log(`starts: ${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
