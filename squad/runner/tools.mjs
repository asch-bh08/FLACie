// The Hub's Tools room (4h1): the few jobs the owner may start from there, always on the newest shared code. A fixed list, no free text, nothing that releases or deploys.
// tests, sizes and walk run on GitHub's machines (a push to a branch of the Hub's own); picture is taken here, against the mock library.
import fs from 'node:fs';
import path from 'node:path';

const SHARED = 'refs/remotes/origin/ui/living-sleeve', PAGE = /^\/[a-z]{0,20}$/, SIZE = /^(phone|desktop|\d{3,4}x\d{3,4})$/, WALK = /^[a-z]{2,20}(-[a-z]{2,20}){0,3}$/;
const bad = (out) => ({ ok: false, out });
export async function tool(c, { cfg, run, call }) {
  const repo = cfg.mainRepo, git = async (...a) => { const r = await run('git', a, { cwd: repo, timeout: 90000 }); if (!r.ok) throw new Error(r.err.trim().split('\n').at(-1) || `git ${a[0]} failed`); return r.out.trim(); };
  if (!repo) return bad('This PC has no copy of the app.');
  if (!['tests', 'sizes', 'walk', 'picture'].includes(c.tool)) return bad('That tool is not known here.');
  if (c.tool === 'picture') {
    if (!PAGE.test(c.page ?? '') || !SIZE.test(c.size ?? '') || !/^[0-9a-f-]{36}$/.test(c.id ?? '')) return bad('That page or size does not work.');
    const out = path.join(cfg.stateDir, `tool-${c.id}.jpg`);
    try {
      const r = await run(process.execPath, [path.join(repo, 'squad/shots/web-shot.mjs'), '--page', c.page, '--size', c.size, '--out', out], { cwd: repo, env: { ...process.env, SQUAD_ACCOUNT: 'hub' }, timeout: 900000 });
      if (!r.ok || !fs.existsSync(out)) return bad((r.err || r.out).trim().split('\n').at(-1).slice(0, 300) || 'The picture could not be taken.');
      const up = await call('PUT', `/agent/tool-pic?id=${c.id}`, fs.readFileSync(out), 'image/jpeg'); if (!up.ok) return bad(`The Hub did not take the picture (${up.status}).`);
      return { ok: true, out: `picture ${(await git('rev-parse', 'HEAD')).slice(0, 9)}` };
    } finally { fs.rmSync(out, { force: true }); }
  }
  await git('fetch', '-q', 'origin', '+refs/heads/ui/living-sleeve:' + SHARED);
  let sha = await git('rev-parse', SHARED), branch = 'test/hub/full'; const code = sha.slice(0, 9);
  if (c.tool === 'sizes') {
    const f = path.join(cfg.apkDir ?? '', 'ship-web.last'), live = cfg.apkDir && fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim() : ''; if (!/^[0-9a-f]{7,40}$/.test(live)) return bad('It is not known which version of the website is live.');
    branch = `fit/hub/${live.slice(0, 9)}`;
  }
  if (c.tool === 'walk') {
    if (!WALK.test(c.walk ?? '')) return bad('That walk is not known.');
    await git('cat-file', '-e', `${sha}:ipodsync/tools/loadtest/${c.walk}-android.mjs`); branch = 'walk/hub';
    sha = await git('commit-tree', `${sha}^{tree}`, '-p', sha, '-m', `WALK\n${c.walk}-android.mjs`);
  }
  // the same code on the same branch starts nothing at GitHub: the answer that is there already counts
  const there = (await git('ls-remote', 'origin', `refs/heads/${branch}`)).split(/\s/)[0]; if (there === sha) return { ok: true, out: `same ${code} ${branch}` };
  await git('push', '-q', '--force', 'origin', `${sha}:refs/heads/${branch}`); return { ok: true, out: `started ${code} ${branch}` };
}
