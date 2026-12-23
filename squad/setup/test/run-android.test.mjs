// run-android.ps1 with several slots, against a pretend SDK (fake-sdk.cs) on ports of its own: no real emulator is seen, started or closed.
import test from 'node:test'; import assert from 'node:assert'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url'; import { spawn, spawnSync } from 'node:child_process';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..', '..', '..'), tools = path.join(root, 'ipodsync', 'tools', 'loadtest'), HEAVY = path.join(here, '..', 'handoff', 'heavy.ps1');
const win = process.platform === 'win32', skip = !win && 'Windows only', sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const top = fs.mkdtempSync(path.join(os.tmpdir(), 'slots-')), sdk = path.join(top, 'sdk'), exe = path.join(top, 'fake.exe'); let n = 0;
const emuExe = path.join(sdk, 'emulator', 'emulator.exe'), started = [];
if (win) {
  const r = spawnSync('powershell', ['-NoProfile', '-Command', `Add-Type -Path '${path.join(here, 'fake-sdk.cs')}' -OutputAssembly '${exe}' -OutputType ConsoleApplication -ReferencedAssemblies System.dll,System.Core.dll`], { encoding: 'utf8' }); if (!fs.existsSync(exe)) throw new Error(r.stdout + r.stderr);
  for (const f of ['emulator/emulator.exe', 'emulator/qemu-system-x86_64-headless.exe', 'platform-tools/adb.exe']) { fs.mkdirSync(path.dirname(path.join(sdk, f)), { recursive: true }); fs.copyFileSync(exe, path.join(sdk, f)); }
}
const has = (f) => fs.existsSync(f), until = async (f, what, ms = 150000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(100)) { const v = f(); if (v) return v; } throw new Error('never: ' + what); };
/** One pretend PC: its folders, two emulators of its own (one, two) and one that was there before (old_one). */
function pc(base) {
  const d = path.join(top, `pc${n++}`), lane = `r${process.pid}x${n}`; for (const s of ['state', 'tmp', 'avd/one.avd', 'avd/two.avd', 'avd/old_one.avd']) fs.mkdirSync(path.join(d, s), { recursive: true });
  fs.writeFileSync(path.join(d, 'pc.json'), JSON.stringify({ phoneSlots: 2, [lane + 'Slots']: 2, avds: ['one', 'two'], sdk }));
  const env = { ...process.env, FLACIE_PC_JSON: path.join(d, 'pc.json'), FLACIE_EMU_BASE: String(base), FAKE_STATE: path.join(d, 'state'), ANDROID_HOME: sdk, ANDROID_AVD_HOME: path.join(d, 'avd'), ANDROID_SERIAL: '', TEMP: path.join(d, 'tmp'), TMP: path.join(d, 'tmp'), FLACIE_SLOT: '', FLACIE_LANE: '', FLACIE_AVD: '' };
  const lock = (a) => path.join(d, 'avd', `${a}.avd`, 'hardware-qemu.ini.lock');
  const emu = (avd, port) => { const p = spawn(emuExe, ['-avd', avd, '-port', String(port)], { env, stdio: 'ignore' }); started.push(p); return until(() => has(path.join(d, 'state', `emulator-${port}`)), avd); };
  const adb = (...a) => spawnSync(path.join(sdk, 'platform-tools', 'adb.exe'), a, { env, encoding: 'utf8' }).stdout;
  const kill = (serial) => adb('-s', serial, 'emu', 'kill');
  const run = (name, { direct, extra = '' } = {}) => {
    const out = path.join(d, `${name}.json`), cmd = `powershell -NoProfile -ExecutionPolicy Bypass -File run-android.ps1 -Label ${name} -Driver ..\\..\\..\\squad\\setup\\test\\fake-driver.mjs -Port 18297 -Shots ${path.join(d, 'shots-' + name)} -Out ${out} ${extra}`;
    const p = direct ? spawn('cmd', ['/c', cmd], { cwd: tools, env: { ...env, ...direct } }) : spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', HEAVY, '-Lane', lane, '-Dir', tools, '-Cmd', cmd], { env }); started.push(p);
    let said = ''; p.stdout.on('data', (x) => said += x); p.stderr.on('data', (x) => said += x);
    return { p, up: () => until(() => { if (p.exitCode) throw new Error(said); return has(out) && JSON.parse(fs.readFileSync(out, 'utf8')); }, name), go: (code = 0) => fs.writeFileSync(out + '.go', String(code)), done: new Promise((r) => p.on('close', (code) => r({ code, said }))) };
  };
  return { d, lock, emu, adb, kill, run, log: () => fs.readFileSync(path.join(d, 'state', 'adb.log'), 'utf8') };
}

test('two runs side by side beside another emulator: own emulator, ports and locks each, and only their own is closed', { skip, concurrency: true }, async () => {
  const c = pc(15600); await c.emu('old_one', 15600);   // sits on slot 1's usual port
  fs.mkdirSync(c.lock('one'));   // left behind by a run that was killed: the emulator would quit at once
  const a = c.run('a'); const x = await a.up(); const b = c.run('b'); const y = await b.up();
  assert.deepEqual([x.serial, x.avd, x.port, x.shift], ['emulator-15604', 'one', '18297', '0']); assert.deepEqual([y.serial, y.avd, y.port, y.shift], ['emulator-15602', 'two', '18317', '20']);
  a.go(7); const ra = await a.done; assert.equal(ra.code, 7, ra.said); assert.match(c.adb('devices'), /15600\s+device\s+emulator-15602\s+device\s*$/, 'b and the old one are still on');
  b.go(); assert.equal((await b.done).code, 0); assert.match(c.adb('devices'), /attached\s+emulator-15600\s+device\s*$/, 'the old one is still on');
  assert.ok(has(c.lock('old_one'))); assert.ok(!has(c.lock('one'))); assert.ok(!has(c.lock('two')));
  assert.deepEqual(c.log().split('\n').filter((l) => l.startsWith('emulator-15600 ')), [], 'nothing was ever said to the old one'); c.kill('emulator-15600');
});
test('an emulator left behind by a run that was killed is closed by the next one', { skip, concurrency: true }, async () => {
  const c = pc(15640), a = c.run('a', { direct: { FLACIE_SLOT: '1', FLACIE_AVD: 'one' } }); await a.up();
  const kids = spawnSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "Name='powershell.exe' AND ParentProcessId=${a.p.pid}" | % { Stop-Process -Id $_.ProcessId -Force }`]); assert.equal(kids.status, 0);
  assert.match(c.adb('devices'), /15640\s+device/); a.go();
  const b = c.run('b', { direct: { FLACIE_SLOT: '1', FLACIE_AVD: 'one' } }); assert.equal((await b.up()).serial, 'emulator-15640'); b.go(); const r = await b.done; assert.equal(r.code, 0); assert.match(r.said, /closing the emulator a stopped run left behind/);
});
test('its own emulator in somebody else\'s hands: refused, and left alone; -Reuse finds it by name', { skip, concurrency: true }, async () => {
  const c = pc(15680); await c.emu('old_one', 15690); await c.emu('one', 15694);
  const [r, u] = await Promise.all([c.run('a', { direct: { FLACIE_SLOT: '1', FLACIE_AVD: 'one' } }).done, (async () => { const b = c.run('b', { direct: {}, extra: '-Reuse' }); const v = await b.up(); b.go(); return { v, ...await b.done }; })()]);
  assert.notEqual(r.code, 0); assert.match(r.said.replace(/\s+/g, ' '), /already online/); assert.equal(u.v.serial, 'emulator-15694'); assert.equal(u.code, 0);
  assert.match(c.adb('devices'), /15690\s+device\s+emulator-15694\s+device/); assert.ok(has(c.lock('one'))); c.kill('emulator-15690'); c.kill('emulator-15694');
});
test('a phone whose network needs 30 s is waited for, not restarted over and over', { skip, concurrency: true }, async () => {
  const c = pc(15720), a = c.run('a', { direct: { FLACIE_SLOT: '1', FLACIE_AVD: 'one', FAKE_NET_MS: '30000' } }); a.go(); const r = await a.done;
  assert.equal(r.code, 0, r.said); assert.doesNotMatch(r.said, /toggling Wi-Fi/); assert.doesNotMatch(c.log(), /svc wifi disable/);
});
test.after(() => { for (const p of started) { try { p.kill(); } catch { } } try { fs.rmSync(top, { recursive: true, force: true }); } catch { } });
