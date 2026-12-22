// One beta at a time across PCs: two clones (two PCs) of one repo on disk stand in for GitHub. Nothing leaves this machine.
import test from 'node:test'; import assert from 'node:assert'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url'; import { spawn, execFileSync } from 'node:child_process';
const SETUP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'handoff'), skip = process.platform !== 'win32' && 'Windows only';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'beta lock-')), hub = path.join(dir, 'hub.git');
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const G = 'android/app/build.gradle.kts', files = {
  [G]: 'versionCode = 7\nversionName = "1.0 b149.5"\n', 'ipodsync/src/FLACie.Server/FLACie.Server.csproj': '<InformationalVersion>1.0 b149.5</InformationalVersion>\n',
  'ipodsync/src/IpodSync.Maui/IpodSync.Maui.csproj': '<InstallerVersion>1.0.149.5</InstallerVersion>\n', 'ipodsync/tests/FLACie.Tests/G2Tests.cs': '"1.0 b149.5"\n' };
const pcs = {};
if (!skip) {
  git(dir, 'init', '-q', '--bare', '-b', 'ui/living-sleeve', hub);
  for (const n of ['one', 'two']) {
    const d = pcs[n] = path.join(dir, n), hand = path.join(dir, n + '-hand'); git(dir, 'clone', '-q', '-c', 'core.autocrlf=false', hub, d); fs.mkdirSync(hand);
    git(d, 'config', 'user.name', 'Test'); git(d, 'config', 'user.email', 'test@example.com');
    if (n === 'one') {
      for (const [f, t] of Object.entries(files)) { fs.mkdirSync(path.join(d, path.dirname(f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); }
      fs.mkdirSync(path.join(d, 'squad/setup'), { recursive: true }); fs.cpSync(SETUP, path.join(d, 'squad/setup/handoff'), { recursive: true });
      git(d, 'checkout', '-q', '-B', 'ui/living-sleeve'); git(d, 'add', '.'); git(d, 'commit', '-qm', 'start'); git(d, 'push', '-q', '-u', 'origin', 'ui/living-sleeve');
    }
  }
}
const ps = (args, cwd, env = {}) => new Promise((ok) => {
  const p = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', ...args], { cwd, env: { ...process.env, ...env }, windowsHide: true }); let out = '';
  p.stdout.on('data', (d) => out += d); p.stderr.on('data', (d) => out += d); p.on('close', (code) => ok({ code, out: out.trim() }));
});
// one PC's turn: a few lines of PowerShell with the lock's functions loaded
const at = (n, code, stale = '') => ps(['-Command', `${stale}; . '${path.join(SETUP, 'beta-lock.ps1')}'; $mark='${path.join(dir, n + '-hand', 'beta-lock.txt')}'; ${code}`], pcs[n]);
const lock = () => git(hub, 'for-each-ref', '--format=%(objectname)', 'refs/locks/beta'), clear = () => { try { git(hub, 'update-ref', '-d', 'refs/locks/beta'); } catch { } for (const n in pcs) fs.rmSync(path.join(dir, n + '-hand', 'beta-lock.txt'), { force: true }); };
const enter = (w) => `$r = Enter-BetaLock '${w}' $mark; "[$r]"`;

test('the second PC is told who is busy; after the first is done it may', { skip }, async () => {
  clear(); assert.equal((await at('one', enter('b149.6'))).out, '[]'); assert.ok(lock());
  assert.match((await at('two', enter('b149.7'))).out, /^\[b149\.6 is being released by another PC \(last sign of life \d min ago\)\]$/);
  assert.equal((await at('one', enter('b149.6') + "; Update-BetaLock 'b149.6, publishing' $mark; Exit-BetaLock $mark")).out.replace(/\s+/g, ' '), '[] True'); assert.equal(lock(), '');
  assert.equal((await at('two', enter('b149.7') + '; Exit-BetaLock $mark')).out, '[]'); assert.equal(lock(), '');
});
test('both at the same moment: exactly one gets it', { skip }, async () => {
  for (let i = 0; i < 4; i++) { clear(); const r = await Promise.all([at('one', enter('a')), at('two', enter('b'))]); assert.equal(r.filter((x) => x.out === '[]').length, 1, JSON.stringify(r)); }
});
test('a lock left behind: this PC takes its own back at once, another PC only when it is old; the old holder then stops', { skip }, async () => {
  clear(); await at('one', enter('b149.6')); const was = lock();
  assert.equal((await at('one', enter('b149.6'))).out, '[]'); assert.notEqual(lock(), was);
  const take = path.join(dir, 'take.ps1'); fs.writeFileSync(take, `$BetaLockStale = -1; Set-Location '${pcs.two}'; . '${path.join(SETUP, 'beta-lock.ps1')}'; if (Enter-BetaLock 'b149.7' '${path.join(dir, 'two-hand', 'beta-lock.txt')}') { exit 5 }; exit 0`);
  const r = await at('one', enter('b149.6') + `; powershell -NoProfile -ExecutionPolicy Bypass -File '${take}'; "two $LASTEXITCODE"; Update-BetaLock 'b149.6' $mark; Exit-BetaLock $mark`);
  assert.equal(r.out.replace(/\s+/g, ' '), '[] two 0 False'); assert.match(git(hub, 'log', '-1', '--format=%s', 'refs/locks/beta'), /^b149\.7 /, 'and it leaves the new holder alone');
});
test('GitHub away: no beta, and it says why', { skip }, async () => {
  clear(); git(pcs.two, 'remote', 'set-url', 'origin', path.join(dir, 'nowhere')); const r = await at('two', `try { ${enter('x')} } catch { $_.Exception.Message }`); git(pcs.two, 'remote', 'set-url', 'origin', hub);
  assert.match(r.out, /^GitHub did not answer/);
});
test('ship-beta.ps1 -Dry: asks for the lock, takes the newest code, gives both back; refuses while another PC releases, and an older number', { skip }, async () => {
  clear(); const hand = path.join(dir, 'two-hand'), bin = path.join(dir, 'bin'); fs.mkdirSync(bin, { recursive: true }); fs.writeFileSync(path.join(bin, 'gh.cmd'), '@exit /b 1\r\n');   // gh: "no such release", without asking GitHub
  const key = Object.keys(process.env).find((k) => k.toLowerCase() === 'path'), env = { FLACIE_HAND: hand, [key]: bin + ';' + process.env[key] };
  const dry = (n) => ps(['-File', path.join(pcs.two, 'squad/setup/handoff/ship-beta.ps1'), '-N', String(n), '-Dry'], pcs.two, env);
  if (!fs.existsSync(path.join(pcs.two, G))) git(pcs.two, 'pull', '-q', 'origin', 'ui/living-sleeve');
  fs.writeFileSync(path.join(pcs.one, G), files[G].replace('7', '8').replace('b149.5', 'b149.6')); git(pcs.one, 'commit', '-qam', 'b149.6'); git(pcs.one, 'push', '-q');
  let r = await dry(7); assert.match(r.out, /^DRY OK: would release 1\.0 b149\.7 \(versionCode 9\)$/m); assert.equal(lock(), ''); assert.equal(git(pcs.two, 'status', '--porcelain'), '');
  r = await dry(5); assert.match(r.out, /FAILED: the app is already at b149\.6/); assert.equal(lock(), '');
  await at('one', enter('1.0 b149.8')); r = await dry(7); assert.equal(r.code, 1); assert.match(r.out, /FAILED: 1\.0 b149\.8 is being released by another PC/); assert.ok(lock(), "the other PC's lock stays");
});
