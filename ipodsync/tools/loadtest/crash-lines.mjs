// Android's crash buffer in (adb logcat -b crash -d), FLACie's own crashes out; nothing out = it did not crash. A crash a walk asks for itself
// ("am crash", pages-android.mjs, to see the error page) is a CrashedByAdbException and is left out; that one only. Used by phone-walk.yml and run-android.ps1.
import fs from 'node:fs';
const blocks = [];
for (const l of fs.readFileSync(0, 'utf8').split(/\r?\n/)) { if (!/AndroidRuntime/.test(l)) continue; if (/FATAL EXCEPTION/.test(l) || !blocks.length) blocks.push([]); blocks.at(-1).push(l); }
const own = blocks.filter((b) => { const p = b.findIndex((l) => /Process: app\.flacie/.test(l)); return p >= 0 && !/RemoteServiceException\$CrashedByAdbException: /.test(b[p + 1] ?? ''); });
for (const b of own) { const p = b.findIndex((l) => /Process: /.test(l)); console.log(b.slice(p, p + 90).join('\n')); }
