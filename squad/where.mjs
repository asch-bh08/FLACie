// Where is it? The places in the code that a few words mean, on the web and on the phone, in a few lines (4r1). No AI, no kept index: it reads the code as it is now.
//   node squad/where.mjs playing row            the best places for these words: file:first-last, name, what it says of itself
//   node squad/where.mjs --web|--phone|--tests <words>     one side only (tests are left out otherwise)     --n 10   more of them
//   node squad/where.mjs --read <name> [file part]         only that function, class or style rule, with its line numbers
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const KOTLIN = /^\s*(?:@\w+(?:\([^)]*\))?\s+)*(?:(?:private|internal|public|override|suspend|inline|data|sealed|enum|abstract|open|const|lateinit|operator|companion|tailrec|value)\s+)*(?:fun\s+(?:<[^>]+>\s*)?(?:[\w<>?, ]+\.)?|class\s+|object\s+|interface\s+)(\w+)/;
const SHARP = /^\s*(?:\[[^\]]+\]\s*)*(?:(?:public|private|internal|protected|static|sealed|partial|abstract|async|override|virtual|readonly|new|required|file)\s+)*(?:(?:class|record(?:\s+struct)?|struct|interface|enum)\s+(\w+)|(?!return|await|else|new|throw|using|var|if|foreach|while|case|yield)[\w<>\[\]?,.() ]+\s(\w+)\s*(?:<\w+>)?\([^;]*(?:\)|,)\s*(?:=>.*|\{.*|where.*)?$)/;
const SCRIPT = /^\s*(?:export\s+)?(?:(?:async\s+)?function\s*\*?\s*(\w+)|(?:const|let|window\.)\s*(\w+)\s*=\s*(?:async\s*)?(?:function|\([^)]*\)\s*=>|\w+\s*=>))/;
const STYLE = /^\s*([.#@:\[a-z][^{}]*?)\s*\{/i;

/** Lower-case words of a name or a sentence: "PlayingRow", "playing-row" and "the playing rows" all have playing and row. */
export const words = (s) => String(s).replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1).map((w) => w.length > 3 ? w.replace(/(?:ies)$/, 'y').replace(/([^s])s$/, '$1') : w);

/** The named parts of a file: { name, from, to, says, body }; a file with none is one part. */
export function parts(file, text) {
  const lines = text.split(/\r?\n/), ext = path.extname(file), found = [];
  let inStyle = ext === '.css';
  lines.forEach((l, i) => {
    if (l.length > 4000) return;
    if (ext === '.razor') { if (/<style/.test(l)) inStyle = true; if (/<\/style/.test(l)) inStyle = false; }
    const m = inStyle ? STYLE.exec(l) : ext === '.kt' ? KOTLIN.exec(l) : ['.js', '.mjs', '.ts'].includes(ext) ? SCRIPT.exec(l) : SHARP.exec(l);
    const name = m?.slice(1).find(Boolean);
    if (name && !/^(?:if|for|foreach|while|switch|catch|using|lock|return|new|await|else|when|fixed)$/.test(name)) found.push({ name: name.slice(0, 80), at: i });
  });
  const base = path.basename(file).replace(/\.\w+$/, '');
  if (!found.length || found[0].at > 0) found.unshift({ name: base, at: 0, top: true });
  return found.map((f, n) => {
    const end = found[n + 1]?.at ?? lines.length; let a = f.at;
    while (!f.top && a > 0 && /^\s*(?:\/\/|\*|\/\*|@Composable|\[)/.test(lines[a - 1]) && f.at - a < 12) a--;
    const says = lines.slice(a, f.top ? Math.min(end, 12) : f.at).filter((l) => /^\s*(?:\/\/|\*|\/\*|@\*)/.test(l)).join(' ').replace(/<[^>]+>|[/*]{1,3}|@\*/g, ' ').replace(/\s+/g, ' ').trim();
    return { name: f.name, from: a + 1, to: end, says, body: lines.slice(f.at, end).join('\n') };
  });
}

// What people call it, and what the code calls it: the second kind counts a little less
const ALSO = { row: ['track'], song: ['track'], label: ['tag', 'chip', 'badge'], quality: ['format'], cover: ['art'], picture: ['art'], button: ['btn'], menu: ['sheet'], popup: ['panel', 'sheet'], dial: ['orbit', 'infinity'], heart: ['favorite', 'favourite', 'fav'], like: ['favorite', 'favourite', 'fav'], talk: ['mic', 'voice'], transcript: ['say', 'heard'], seek: ['scrub', 'progress'], next: ['queue'], colour: ['color', 'theme'], loud: ['gain', 'lufs'] };

/** Every part ranked for the words asked: its name counts most, then what it says of itself, its file, and last its own text; a rare word counts more than a common one. */
export function rank(all, asked) {
  const want = [...new Set(words(asked))];
  for (const p of all) p.w ??= { name: new Set(words(p.name)), says: new Set(words(p.says)), file: new Set(words(path.basename(p.file))), body: p.body.toLowerCase() };
  const rare = new Map(want.map((w) => [w, Math.log(1 + all.length / (1 + all.filter((p) => p.w.body.includes(w) || p.w.name.has(w) || p.w.says.has(w)).length))]));
  return all.map((p) => {
    let score = 0, hit = 0;
    for (const w of want) {
      const of = (x) => (p.w.name.has(x) ? 5 : 0) + (p.w.says.has(x) ? 3 : 0) + (p.w.file.has(x) ? 2 : 0) + (p.w.body.includes(x) ? 1 : 0);
      const got = Math.max(of(w), ...(ALSO[w] ?? []).map((x) => of(x) * .9)); if (got) { hit++; score += got * rare.get(w); }
    }
    return { ...p, score: score * (hit / want.length) ** 2 };
  }).filter((p) => p.score > 0).sort((a, b) => b.score - a.score || (a.to - a.from) - (b.to - b.from));
}

const side = (f) => /(?:^|\/)(?:tests?|src\/test|androidTest)\//.test(f) || /\.(?:test|spec)\.\w+$/.test(f) ? 'tests' : f.startsWith('android/') ? 'phone' : f.startsWith('ipodsync/src/') ? 'web' : 'tools';
function read(sides) {
  const files = execFileSync('git', ['-C', root, 'ls-files', '--', 'ipodsync/src', 'ipodsync/tests', 'android/app/src', 'squad'], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n').filter((f) => /\.(?:kt|cs|razor|css|js|mjs|ts)$/.test(f) && !/\.min\.|\/vendor\/|\/lib\//.test(f) && (!sides || sides.includes(side(f))));
  return files.flatMap((file) => { try { return parts(file, fs.readFileSync(path.join(root, file), 'utf8')).map((p) => ({ ...p, file, side: side(file) })); } catch { return []; } });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), n = args.includes('--n') ? Number(args.splice(args.indexOf('--n'), 2)[1]) || 6 : 6;
  const flags = args.filter((a) => a.startsWith('--')).map((a) => a.slice(2)), rest = args.filter((a) => !a.startsWith('--'));
  if (!rest.length) { console.log('node squad/where.mjs [--web|--phone|--tests|--tools] <words>   or   --read <name> [file part]'); process.exit(2); }
  const chosen = ['web', 'phone', 'tests', 'tools'].filter((s) => flags.includes(s)), all = read(chosen.length ? chosen : flags.includes('read') ? null : ['web', 'phone']);
  if (flags.includes('read')) {
    const [name, part = ''] = rest, hits = all.filter((p) => p.name === name && p.file.toLowerCase().includes(part.toLowerCase()));
    if (!hits.length) { console.log(`no part is named ${name}`); process.exit(1); }
    for (const p of hits.slice(0, 3)) { const l = fs.readFileSync(path.join(root, p.file), 'utf8').split(/\r?\n/).slice(p.from - 1, Math.min(p.to, p.from + 159)); console.log(`${p.file}:${p.from}-${p.to}`); l.forEach((x, i) => console.log(`${p.from + i}\t${x.slice(0, 400)}`)); }
    if (hits.length > 3) console.log(`and ${hits.length - 3} more: ${hits.slice(3, 9).map((p) => `${p.file}:${p.from}`).join(', ')}`);
  } else {
    const sides = chosen;
    for (const s of sides.length ? sides : ['web', 'phone']) {
      console.log(s.toUpperCase());
      for (const p of rank(all.filter((x) => x.side === s), rest.join(' ')).slice(0, n)) console.log(`  ${p.file.replace('android/app/src/main/java/com/ipodemu/', '~/')}:${p.from}-${p.to}  ${p.name}${p.says ? '  ' + p.says.slice(0, 110) : ''}`);
    }
    if (!sides.length || sides.includes('phone')) console.log('(~ = android/app/src/main/java/com/ipodemu)');
  }
}
