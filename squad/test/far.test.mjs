import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import test from 'node:test';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'far-test-')), file = path.join(dir, 'pc.txt'); process.env.FAR_PC_FILE = file; const { far, line, pc } = await import('./far.mjs'); const sha = 'a'.repeat(40);
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
test('no PC named, or an odd name: it says to build here', () => { assert.equal(far(':app:testDebugUnitTest').code, 3); fs.writeFileSync(file, 'me@pc & del x'); assert.equal(pc(), ''); assert.equal(far('x').code, 3); });
test('only plain gradle words and a whole commit are typed over there', () => {
  assert.match(line(sha, ':app:testDebugUnitTest --tests *TapClockTest', 'far-a.bundle'), /-Sha a{40} -Tasks ":app:testDebugUnitTest --tests \*TapClockTest" -Bundle C:\\temp\\far-a\.bundle$/);
  for (const [s, t] of [[sha, 'x" & del y'], [sha, 'x; y'], ['main', 'x'], [sha, '']]) assert.throws(() => line(s, t, ''));
});
test('no PC is named in the file itself: it is public', () => assert.doesNotMatch(fs.readFileSync(new URL('./far.mjs', import.meta.url), 'utf8') + fs.readFileSync(new URL('./far.ps1', import.meta.url), 'utf8'), /\w+@(desktop|gaming|streaming)|\d+\.\d+\.\d+\.\d+/i));
test('an app for a phone is never built on what an earlier build left', () => { const s = fs.readFileSync(new URL('./far.ps1', import.meta.url), 'utf8'); assert.match(s, /'assemble\|bundle'\) \{ '-Pkotlin\.incremental=false --no-build-cache' \}/); assert.match(s, /gradlew\.bat \$Tasks \$how /); assert.match(s, /^  Invoke-Gradle \$whole\r?$/m); assert.doesNotMatch(s, /= *Invoke-Gradle/); });
test('code that is said to be missing is looked for in a whole build before it is told', () => { const s = fs.readFileSync(new URL('./far.ps1', import.meta.url), 'utf8'); assert.match(s, /-not \$whole -and \(Select-String .*\^e: \|NoSuchMethodError.*Invoke-Gradle '-Pkotlin\.incremental=false/); });
