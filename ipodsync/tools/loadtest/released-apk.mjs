// A released app's file for a walk that puts it beside the new build (--beside b149.115). From the download address itself: GitHub's API counts questions per
// address, and its machines share theirs, so a walk got a refusal in place of the list and stopped before it measured anything (27 Dec, 4p2).
import fs from 'node:fs';
export async function releasedApk(tag, to = '/tmp/beside/old.apk') {
  const b = /b\d+(\.\d+)*$/.exec(tag)?.[0]; if (!b) throw new Error(`"${tag}" is no released app, say b149.115`);
  const r = await fetch(`https://github.com/asch-bh08/FLACie/releases/download/v1.0.0-${b}/FLACie-1.0-${b}.apk`, { signal: AbortSignal.timeout(120_000) }); if (!r.ok) throw new Error(`no released app ${b}: ${r.status}`);
  const f = Buffer.from(await r.arrayBuffer()); if (f.length < 1e6 || f.toString('latin1', 0, 2) !== 'PK') throw new Error(`the released app ${b} came broken, ${f.length} bytes`);
  fs.mkdirSync(to.replace(/\/[^/]+$/, ''), { recursive: true }); fs.writeFileSync(to, f); return to;
}
