// The two release buttons of the Hub's Tools room (4h9). They open only when every test passed at GitHub on this very code, and that is looked at
// again at the moment of the press. The work itself is done by the PC's own ship scripts, which keep all their own checks. A beta is always 1.0 b149.N, never b150.
import fs from 'node:fs';
import path from 'node:path';

const SHARED = 'refs/remotes/origin/ui/living-sleeve', AREAS = ['ipodsync', 'android', '.github/workflows'], BASH = 'C:/Program Files/Git/bin/bash.exe';
/** Whether each one may go out now: {code, web: {ok, why, key}, beta: {ok, why, key, n}}. key is what the owner's yes was for. */
export async function ready({ cfg, run }) {
  const repo = cfg.mainRepo, dir = cfg.apkDir; if (!repo || !dir || !fs.existsSync(path.join(dir, 'ship-web.sh')) || !fs.existsSync(path.join(dir, 'ship-beta.ps1'))) return null;
  const git = async (...a) => { const r = await run('git', a, { cwd: repo, timeout: 60000 }); return r.ok ? r.out.trim() : null; }, gh = async (...a) => { const r = await run('gh', a, { cwd: repo, timeout: 30000 }); if (!r.ok) throw new Error('GitHub gave no answer'); return JSON.parse(r.out); };
  if (await git('fetch', '-q', 'origin', '+refs/heads/ui/living-sleeve:' + SHARED) === null) throw new Error('GitHub gave no answer');
  const sha = await git('rev-parse', SHARED), trees = async (s, areas) => (await Promise.all(areas.map((a) => git('rev-parse', '--verify', '-q', `${s}:${a}`)))).join(' '), want = await trees(sha, AREAS), app = await trees(sha, ['ipodsync']);
  const live = fs.existsSync(path.join(dir, 'ship-web.last')) ? fs.readFileSync(path.join(dir, 'ship-web.last'), 'utf8').trim() : '';
  const passed = async (file, right, areas, same) => { for (const r of (await gh('run', 'list', '-w', file, '-s', 'success', '-L', '40', '--json', 'headSha,headBranch')).filter((x) => right(x.headBranch ?? ''))) { if (!/^[0-9a-f]{40}$/.test(r.headSha)) continue; if (await git('cat-file', '-e', `${r.headSha}^{commit}`) === null) await git('fetch', '-q', 'origin', r.headSha); if (await trees(r.headSha, areas) === same) return true; } return false; };
  const code = sha.slice(0, 9), tests = await passed('test-branch.yml', (b) => /^test\/[\w-]+\/full$/.test(b), AREAS, want), clean = (await git('status', '--porcelain', '--untracked-files=no', '--', 'ipodsync', 'android')) === '' && await git('rev-parse', '--abbrev-ref', 'HEAD') === 'ui/living-sleeve';
  const no = !tests ? 'Not every test has passed on the newest code yet.' : !clean ? 'The app folder on the PC has unsaved changes.' : null;
  const fits = !no && /^[0-9a-f]{40}$/.test(live) && await passed('fit.yml', (b) => { const s = /^fit\/[\w-]+\/([0-9a-f]{7,40})$/.exec(b)?.[1]; return !!s && live.startsWith(s); }, ['ipodsync'], app);
  const web = no ?? (live && await trees(live, ['ipodsync/src']) === await trees(sha, ['ipodsync/src']) ? 'The live website already has this.' : !fits ? 'The check of every page at every size has not passed on the newest code yet.' : null);
  // the next number after the newest release; the notes are written by an account, in the private folder
  const n = Math.max(0, ...(await gh('release', 'list', '-L', '30', '--json', 'tagName')).map((r) => Number(/^v1\.0\.0-b149\.(\d{1,4})$/.exec(r.tagName)?.[1] ?? 0))) + 1;
  const beta = no ?? (n < 2 ? 'The newest beta could not be read.' : !fs.existsSync(path.join(repo, 'docs/private/release-bodies', `v1.0.0-b149.${n}.md`)) ? `The notes for beta b149.${n} are not written yet.` : null);
  return { code, trees: want, web: { ok: !web, why: web, key: `web ${code}` }, beta: { ok: !beta, why: beta, key: `b149.${n} ${code}`, n } };
}
/** Pressed and confirmed: looked at again, then the PC's own script. */
export async function release(c, { cfg, run }) {
  if (!['web', 'beta'].includes(c.tool)) return { ok: false, out: 'That release is not known here.' };
  const r = await ready({ cfg, run }), x = r?.[c.tool]; if (!x) return { ok: false, out: 'This PC cannot release.' }; if (!x.ok) return { ok: false, out: x.why };
  if (c.key !== x.key) return { ok: false, out: 'The code changed after you said yes. Look again and confirm once more.' };
  const up = await run('git', ['pull', '-q', '--ff-only'], { cwd: cfg.mainRepo, timeout: 60000 }); if (!up.ok) return { ok: false, out: 'The newest code could not be fetched on the PC.' };
  // SHIP_CODE: the scripts stop when the app's code is not the tested code any more
  const env = { ...process.env, SHIP_CODE: r.trees }, o = { cwd: cfg.mainRepo, env, timeout: 4 * 36e5 };
  const d = c.tool === 'web' ? await run(BASH, [path.join(cfg.apkDir, 'ship-web.sh').replaceAll('\\', '/'), `hub-${r.code}`], { ...o, env: { ...env, NOFIT: '1' } }) : await run('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(cfg.apkDir, 'ship-beta.ps1'), '-N', String(x.n), '-Full'], o);
  const last = d.out.trim().split('\n').findLast((l) => /^(LIVE|RELEASED|FAILED)/.test(l))?.trim() ?? '';
  return /^(LIVE|RELEASED)/.test(last) ? { ok: true, out: `released ${r.code}` } : { ok: false, out: last.replace(/ \(log: .*$/, '').slice(0, 300) || 'It stopped without an answer. Look whether it went out before trying again.' };
}
