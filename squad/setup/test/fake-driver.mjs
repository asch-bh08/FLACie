// What run-android.ps1 gives its driver, written to --out; then it waits for the file <out>.go. Talks to its emulator through adbui.mjs as every real driver.
import fs from 'node:fs';
import { requireEmulator, sh, adb, setAdb } from '../../../ipodsync/tools/loadtest/adbui.mjs';
const arg = (n) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : ''; }, out = arg('out');
setAdb(arg('adb')); requireEmulator(); sh('driver was here'); sh('pm clear app.flacie');
fs.writeFileSync(out + '.tmp', JSON.stringify({ port: arg('port'), shots: arg('shots'), serial: adb(['get-serialno']).trim(), shift: process.env.FLACIE_PORT_SHIFT, avd: adb(['emu', 'avd', 'name']).split(/\r?\n/)[0] })); fs.renameSync(out + '.tmp', out);
const t = setInterval(() => { if (fs.existsSync(out + '.go')) { clearInterval(t); process.exit(Number(fs.readFileSync(out + '.go', 'utf8')) || 0); } }, 50); setTimeout(() => process.exit(9), 170000);
