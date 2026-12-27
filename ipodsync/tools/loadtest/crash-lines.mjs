// Android's crash buffer in (adb logcat -b crash -d), FLACie's own crashes out; nothing out = it did not crash. A crash a walk asks for itself
// ("am crash", pages-android.mjs, to see the error page) is a CrashedByAdbException and is left out; that one only. Used by phone-walk.yml and run-android.ps1.
// A crash below Java (the graphics driver, a codec) is written by debuggerd under the tag DEBUG and counts too: on 27 Dec the app fell over on Songs in two builds and this file said nothing.
import fs from 'node:fs';
const blocks = [], native = [];
for (const l of fs.readFileSync(0, 'utf8').split(/\r?\n/)) {
  const d = /\bDEBUG\s*:\s?(.*)$/.exec(l);
  if (d) { if (/^\*\*\* \*\*\*/.test(d[1]) || !native.length) native.push([]); native.at(-1).push(d[1]); continue; }
  if (!/AndroidRuntime/.test(l)) continue;
  if (/FATAL EXCEPTION/.test(l) || !blocks.length) blocks.push([]);
  blocks.at(-1).push(l);
}
const own = blocks.filter((b) => { const p = b.findIndex((l) => /Process: app\.flacie/.test(l)); return p >= 0 && !/RemoteServiceException\$CrashedByAdbException: /.test(b[p + 1] ?? ''); });
for (const b of own) { const p = b.findIndex((l) => /Process: /.test(l)); console.log(b.slice(p, p + 90).join('\n')); }
for (const b of native) {
  const who = b.find((l) => />>> app\.flacie\S* <<</.test(l)); if (!who) continue;
  const why = b.filter((l) => /^(signal \d|Abort message|Cause:)/.test(l)).map((l) => l.trim()), at = b.filter((l) => /^\s+#\d+ pc /.test(l)).slice(0, 40);
  console.log([`Process: app.flacie, below Java: ${who.trim()}`, why.reverse().join(' | ') || 'no reason given', ...at].join('\n'));
}
