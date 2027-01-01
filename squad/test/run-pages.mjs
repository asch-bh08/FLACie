// GitHub's public pages, read as anyone: no sign-in and none of the 60 questions an hour a PC without gh gets for all its accounts together (4b9, 26 Dec).
const HOST = 'https://github.com/', plain = (s) => String(s).replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, '\n').replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const word = (s) => String(s ?? '').replace(/^WORKFLOW_RUN_(STATUS|CONCLUSION)_/, '').toLowerCase();

/** The runs a list page shows, newest first, in the words of GitHub's own answers. */
import { spawnSync } from 'node:child_process';
export function runsIn(page) {
  const out = [];
  for (const bit of String(page).split(/(?="name":"[^"]*","runNumber":)/).slice(1)) {
    const g = (re) => re.exec(bit)?.[1], id = g(/"id":"(\d+)"/), sha = g(/"linkUrl":"[^"]*\/commit\/([0-9a-f]{40})"/), at = g(/"createdAt":\{"timestamp":"([^"]+)"/); if (!id || !sha) continue;
    out.push({ id: Number(id), file: g(/"workflowFilePath":"[^"]*?([^"/]+)"/) ?? '', head_sha: sha, head_branch: g(/"name":"refs\/heads\/([^"]+)"/) ?? '', status: word(g(/"status":"([^"]+)"/)), conclusion: word(g(/"conclusion":"([^"]+)"/)) || null, created_at: at, took: g(/"timing":\{[^}]*"text":"([^"]*)"/) ?? '', html_url: g(/"runUrl":"([^"]+)"/) });
  }
  return out;
}
/** What a run's own page says of its tests: failures, counts, how the walks ended. */
export const saidIn = (page) => [...new Set(plain(page).split('\n').map((l) => l.replace(/\s+/g, ' ').trim()))].filter((l) => /\bFAIL\b|passed, exit|^\d+ (passed|failed|flaky)\b| ¦ |^Error: |CRASH/.test(l)).map((l) => l.slice(0, 260));

async function page(p) { const r = await fetch(HOST + p, { headers: { 'user-agent': 'check' }, signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(`GitHub's page says ${r.status}`); return r.text(); }
export const listed = async (slug, { branch, file } = {}) => runsIn(await page(`${slug}/actions${file ? `/workflows/${file}` : ''}${branch ? `?query=${encodeURIComponent(`branch:${branch}`)}` : ''}`));
export const said = async (slug, id) => saidIn(await page(`${slug}/actions/runs/${id}`));
/** What the tests themselves printed (their measured numbers), out of Playwright's own report, a line each. */
export const printed = (j) => { const out = [], walk = (s) => { for (const q of s.specs ?? []) for (const r of q.tests?.[0]?.results ?? []) for (const x of r.stdout ?? []) out.push(...String(x.text ?? '').split('\n').map((l) => l.trim().slice(0, 240)).filter(Boolean)); for (const c of s.suites ?? []) walk(c); }; for (const s of j.suites ?? []) walk(s); return out; };

/** Every part of a run with what it said, in one question: starting gh for each part was 36 s on a busy PC, 3.7 s a start (1 Jan). Null = ask part by part. */
export function parts(suite, gh = (a) => spawnSync('gh', a, { encoding: 'utf8', windowsHide: true, maxBuffer: 32 << 20 })) {
  if (!suite) return null;
  const q = 'query($id:ID!){node(id:$id){... on CheckSuite{checkRuns(first:50,filterBy:{checkType:LATEST}){pageInfo{hasNextPage} nodes{databaseId name status conclusion annotations(first:50){nodes{title message annotationLevel}} steps(first:60){nodes{name conclusion}}}}}}}';
  const g = gh(['api', 'graphql', '-f', `query=${q}`, '-f', `id=${suite}`]); if (g.status !== 0) return null;
  try {
    const c = JSON.parse(g.stdout).data.node.checkRuns, low = (x) => x?.toLowerCase() ?? null; if (c.pageInfo.hasNextPage || !c.nodes.length) return null;
    return { jobs: c.nodes.map((n) => ({ id: n.databaseId, name: n.name, status: low(n.status), conclusion: low(n.conclusion), steps: n.steps.nodes.map((x) => ({ name: x.name, conclusion: low(x.conclusion) })) })),
      words: c.nodes.map((n) => n.annotations.nodes.map((a) => ({ title: a.title, message: a.message, annotation_level: low(a.annotationLevel) }))) };
  } catch { return null; }
}
