// heavy.ps1: slots per lane, arguments through a stub, exit codes. Lanes of its own (t<pid>...), so a real job on this PC is never held up.
import test from 'node:test'; import assert from 'node:assert'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url'; import { spawn } from 'node:child_process';
const HEAVY = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'handoff', 'heavy.ps1'), skip = process.platform !== 'win32' && 'Windows only';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'heavy test-')), stub = path.join(dir, 'heavy.ps1'), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.writeFileSync(stub, `$global:LASTEXITCODE = 98; & '${HEAVY}' @args; exit $LASTEXITCODE\r\n`);
let n = 0; const lane = () => `t${process.pid}x${n++}`;
const pc = (o) => { const f = path.join(dir, `pc${n++}.json`); fs.writeFileSync(f, JSON.stringify(o)); return f; };
const run = (args, env = {}, file = stub) => new Promise((ok) => {
  const p = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', file, ...args], { env: { ...process.env, FLACIE_SLOT: '', FLACIE_AVD: '', ...env }, windowsHide: true }); let out = '';
  p.stdout.on('data', (d) => out += d); p.stderr.on('data', (d) => out += d); p.on('close', (code) => ok({ code, out }));
});
// a job that says its slot, then stays until its file is there
const hold = (name) => { const js = path.join(dir, `${name}.cjs`); fs.writeFileSync(js, `const fs=require('fs');fs.writeFileSync(${JSON.stringify(path.join(dir, name + '.on'))},process.env.FLACIE_SLOT+' '+process.env.FLACIE_AVD);const t=setInterval(()=>{if(fs.existsSync(${JSON.stringify(path.join(dir, name + '.go'))})){clearInterval(t)}},50)`); return `node "${js}"`; };
const on = (name) => { try { return fs.readFileSync(path.join(dir, name + '.on'), 'utf8'); } catch { return ''; } }, go = (name) => fs.writeFileSync(path.join(dir, name + '.go'), '');
const until = async (f, what) => { for (let i = 0; i < 400; i++) { if (f()) return; await sleep(50); } throw new Error('never: ' + what); };

test('two slots: two at once with a slot and an emulator each, the third waits and takes the one that came free', { skip }, async () => {
  const L = lane(), env = { FLACIE_PC_JSON: pc({ [L + 'Slots']: 2, avds: ['one', 'two'] }) }, start = (j) => run(['-Lane', L, '-Dir', dir, '-Cmd', hold(L + j)], env);
  const a = start('a'); await until(() => on(L + 'a'), 'a'); const b = start('b'); await until(() => on(L + 'b'), 'b');
  assert.equal(on(L + 'a'), '1 one'); assert.equal(on(L + 'b'), '2 two');
  const c = start('c'); await sleep(9000);   /* two PowerShells start first: over 2 s on a busy 4-core PC, and only a wait of over 2 s is said */ assert.equal(on(L + 'c'), '', 'the third waits');
  go(L + 'b'); await until(() => on(L + 'c'), 'c'); assert.equal(on(L + 'c'), '2 two'); go(L + 'a'); go(L + 'c');
  const r = await Promise.all([a, b, c]); assert.deepEqual(r.map((x) => x.code), [0, 0, 0]); assert.match(r[2].out, /waited \d+s for the lock/);
});
test('without pc.json there is one slot, with flacie_phone; an older heavy.ps1 on the lane is waited for', { skip }, async () => {
  const L = lane(), env = { FLACIE_PC_JSON: path.join(dir, 'none.json') };
  const old = spawn('powershell', ['-NoProfile', '-Command', `$m=New-Object Threading.Mutex($false,'Global\\FLACieHeavyRun-${L}'); [void]$m.WaitOne(); 'held'; [void][Console]::In.ReadLine(); $m.ReleaseMutex()`]);
  await new Promise((r) => old.stdout.once('data', r));
  const a = run(['-Lane', L, '-Dir', dir, '-Cmd', hold(L)], env); await sleep(2500); assert.equal(on(L), ''); old.stdin.write('\n'); old.stdin.end();
  await until(() => on(L), 'the slot'); assert.equal(on(L), '1 flacie_phone'); go(L); assert.equal((await a).code, 0);
});
test('a holder that was killed leaves its slot to the next; a full lane gives up with 99', { skip }, async () => {
  const L = lane(), env = { FLACIE_PC_JSON: pc({ [L + 'Slots']: 1 }) };
  const dead = spawn('powershell', ['-NoProfile', '-Command', `$m=New-Object Threading.Mutex($false,'Global\\FLACieHeavyRun-${L}'); [void]$m.WaitOne(); 'held'; Start-Sleep 60`]);
  await new Promise((r) => dead.stdout.once('data', r));
  assert.equal((await run(['-Lane', L, '-Dir', dir, '-WaitMinutes', '0', '-Cmd', 'exit 5'], env)).code, 99);
  const a = run(['-Lane', L, '-Dir', dir, '-Cmd', 'exit 6'], env); await sleep(1500); dead.kill(); assert.equal((await a).code, 6);
});
test('quotes, spaces and the exit code survive the stub', { skip }, async () => {
  const js = path.join(dir, 'say it.cjs'); fs.writeFileSync(js, 'console.log("ARGS "+JSON.stringify(process.argv.slice(2))+" IN "+process.cwd()); process.exit(37)');
  const cmd = `node "${js}" plain "two words" "-Pkey.with=dots" --flag 2>&1`, want = 'ARGS ["plain","two words","-Pkey.with=dots","--flag"] IN ' + fs.realpathSync.native(dir);   // (Windows may hand out a short name, RUNNER~1)
  // the stub setup-pc.ps1 puts on a PC, taken from the setup itself
  const setup = fs.readFileSync(path.join(path.dirname(HEAVY), '..', 'setup-pc.ps1'), 'utf8').split(/\r?\n/), from = setup.findIndex((l) => l.startsWith('$stub = ')), pcStub = path.join(dir, 'pc-heavy.ps1'), make = path.join(dir, 'make.ps1');
  assert.ok(from > 0 && setup[from + 1].startsWith("Set-Script 'heavy.ps1'"), 'the stub is still written there');
  fs.writeFileSync(make, `$repo = '${path.join(path.dirname(HEAVY), '..', '..', '..')}'\r\nfunction Set-Script($n, $t) { [IO.File]::WriteAllText('${pcStub}', $t) }\r\n${setup[from]}\r\n${setup[from + 1]}\r\n`);
  await run([], {}, make); assert.ok(fs.existsSync(pcStub));
  for (const f of [stub, pcStub, HEAVY]) { const r = await run(['-Dir', dir, '-Lane', lane(), '-Cmd', cmd], {}, f); assert.ok(r.out.includes(want), r.out); assert.equal(r.code, 37); }
  // and as ship-beta.ps1 calls it, from PowerShell (which drops the inner quotes: no spaces inside them there)
  const L = lane(); fs.copyFileSync(js, path.join(dir, 'say.cjs')); fs.writeFileSync(path.join(dir, 'call.ps1'), `powershell -NoProfile -ExecutionPolicy Bypass -File '${stub}' -Lane ${L} -Dir '${dir}' -Cmd 'node say.cjs -q "-Pa.b=c"'\r\n"CODE $LASTEXITCODE"`);
  const r = await run([], {}, path.join(dir, 'call.ps1')); assert.match(r.out, /ARGS \["-q","-Pa\.b=c"\]/); assert.match(r.out, /CODE 37/);
  assert.equal((await run(['-Dir', dir, '-WaitMinutes', 'soon', '-Cmd', 'exit 0'])).code, 98, 'arguments that do not fit are a failure');
});
test('a build runs below the small commands, a walk and a test do not', { skip }, async () => {
  fs.writeFileSync(path.join(dir, 'prio.ps1'), "'PRIO ' + [Diagnostics.Process]::GetCurrentProcess().PriorityClass");
  const say = `powershell -NoProfile -ExecutionPolicy Bypass -File "${path.join(dir, 'prio.ps1')}"`;
  const [b, w] = await Promise.all([`${say} & rem gradlew.bat assembleRelease`, `${say} & rem gradle run-android.ps1 smoke-android.mjs`].map((Cmd) => run(['-Lane', lane(), '-Dir', dir, '-Cmd', Cmd])));
  assert.match(b.out, /PRIO Idle/); assert.match(w.out, /PRIO (?!Idle)/); assert.equal(b.code, 0);
});
test('a job started inside a job of the same lane runs, it does not wait for itself', { skip }, async () => {
  const L = lane(), inner = `powershell -NoProfile -ExecutionPolicy Bypass -File "${HEAVY}" -Lane ${L} -WaitMinutes 0 -Cmd "exit 23"`;
  const r = await run(['-Lane', L, '-Dir', dir, '-Cmd', inner]); assert.equal(r.code, 23, r.out); assert.match(r.out, /inside the job/);
});
test.after(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { } });
