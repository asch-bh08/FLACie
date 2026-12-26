// Reads the code and lists what a person can do in FLACie: every page and screen, every control with something behind it, every server address and
// background job. Nothing is run. inventory.mjs makes docs/FEATURES.md and docs/ACTIONS.md from this.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const WEB = ['ipodsync/src/FLACie.App', 'ipodsync/src/FLACie.Server', 'ipodsync/src/FLACie.Retro'], PHONE = 'android/app/src/main/java/com/ipodemu';

export function files(dir, ends) {
  const out = [];
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    if (['bin', 'obj', 'node_modules', 'build', 'test-results'].includes(e.name) || e.name.startsWith('.')) continue;
    const p = `${dir}/${e.name}`;
    if (e.isDirectory()) out.push(...files(p, ends)); else if (ends.some((x) => e.name.endsWith(x))) out.push(p);
  }
  return out.sort();
}
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const lineAt = (s, i) => { let n = 1; for (let k = s.indexOf('\n'); k !== -1 && k < i; k = s.indexOf('\n', k + 1)) n++; return n; };

// ---------- words ----------
/** The words a label can show. An expression ("@(on ? "Pause" : "Play")", Kotlin's if (on) "Pause" else "Play") gives each of its literals. */
export function words(raw) {
  const s = String(raw ?? '').trim(); if (!s) return [];
  if (!/@|"/.test(s)) return clean(s) ? [clean(s)] : [];
  const lits = [...s.matchAll(/\$?"((?:[^"\\]|\\.)*)"/g)].map((m) => clean(m[1])).filter((x) => /\p{L}{2}/u.test(x));
  const around = clean(s.replace(/@\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)/g, '…').replace(/@[\w.?!]+(\([^)]*\))?/g, '…'));
  return [...new Set(/\p{L}{2}/u.test(around) && !around.includes('"') ? [around, ...lits] : lits)];
}
const clean = (s) => s.replace(/\\"/g, '"').replace(/\{[^}]*\}|\$\{[^}]*\}|\$\w+/g, '…').replace(/&hellip;/g, '…').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').replace(/(… ?){2,}/g, '… ').trim();

// ---------- web (.razor) ----------
/** The start tags of a razor file as {tag, attrs, at, end}. Knows that quotes inside @( ) belong to C#, not to the attribute. */
export function tags(s) {
  const out = [];
  for (let i = 0; i < s.length; i++) {
    if (s.startsWith('@*', i)) { i = Math.max(i, s.indexOf('*@', i)) + 1; continue; }
    if (s.startsWith('<!--', i)) { i = Math.max(i, s.indexOf('-->', i)) + 2; continue; }
    if (s[i] !== '<' || !/[A-Za-z]/.test(s[i + 1] ?? '')) continue;
    const m = /^<([A-Za-z][\w.:-]*)/.exec(s.slice(i, i + 80)), attrs = {}; let k = i + m[0].length, ok = false;
    while (k < s.length) {
      while (/\s/.test(s[k] ?? '')) k++;
      if (s[k] === '>') { ok = true; break; }
      if (s[k] === '/' ) { k++; continue; }
      const a = /^[@\w][\w@:.-]*/.exec(s.slice(k, k + 120)); if (!a) break;   // C#'s "a < b", a generic type: not a tag
      k += a[0].length;
      if (s[k] !== '=') { attrs[a[0]] = ''; continue; }
      const q = s[++k];
      if (q !== '"' && q !== "'") { const v = /^[^\s>]*/.exec(s.slice(k))[0]; attrs[a[0]] = v; k += v.length; continue; }
      let deep = 0; const from = ++k;
      for (; k < s.length; k++) {
        if (deep === 0 && s[k] === q) break;
        if (s[k] === '(' && (deep > 0 || s[k - 1] === '@')) deep++; else if (s[k] === ')' && deep > 0) deep--;
        else if (deep > 0 && s[k] === '"') { for (k++; k < s.length && s[k] !== '"'; k++) if (s[k] === '\\') k++; }
      }
      attrs[a[0]] = s.slice(from, k); k++;
    }
    if (ok) { out.push({ tag: m[1], attrs, at: i, end: k + 1 }); i = k; }
  }
  return out;
}
/** What is written between a tag and its end tag. */
function inner(s, t) {
  if (s[t.end - 2] === '/' || ['input', 'img', 'br'].includes(t.tag)) return '';
  const re = new RegExp(`<(/?)${t.tag.replace(/[.]/g, '\\.')}\\b`, 'g'); re.lastIndex = t.end;
  for (let m, d = 1; (m = re.exec(s)); ) { d += m[1] ? -1 : 1; if (d === 0) return s.slice(t.end, m.index); if (m.index - t.end > 4000) break; }
  return '';
}
const texts = (html) => { const w = words(html.replace(/@\*[\s\S]*?\*@/g, '').replace(/<svg[\s\S]*?<\/svg>/g, ' ').replace(/@(if|else if|foreach|for|switch)\s*\([^{]*\{/g, ' ').replace(/\belse\b\s*\{|[{}]/g, ' ').replace(/<[^>]*>/g, ' ')); return w.map((x) => x.replace(/^[…\s]+$/, '')).filter(Boolean); };
const GESTURE = { onpointerdown: 'press or drag', onwheel: 'wheel', ondblclick: 'double click', oncontextmenu: 'right click or hold', onsubmit: 'send', oninput: 'type', onchange: 'change', onkeydown: 'keys' };

export function web() {
  const pages = [], actions = [];
  for (const f of WEB.flatMap((d) => files(d, ['.razor']))) {
    const s = read(f); for (const m of s.matchAll(/^@page "([^"]+)"/gm)) pages.push({ route: m[1], file: f });
    const code = s.search(/^@code\b/m), html = code < 0 ? s : s.slice(0, code), all = tags(html);
    for (const t of all) {
      const on = Object.keys(t.attrs).filter((a) => /^@on[a-z]+$/.test(a) && !/^@on(focus|blur|focusin|focusout|mouseenter|mouseleave|pointerup|pointercancel|pointermove|keyup|scroll|load|error)$/.test(a)).map((a) => a.slice(1));
      const bind = Object.keys(t.attrs).some((a) => /^@bind(-value)?$/.test(a)), link = t.tag === 'a' && 'href' in t.attrs;
      if (!on.length && !bind && !link) continue;
      const a = t.attrs; let say = words(a['aria-label']); const body = inner(html, t);
      if (!say.length) say = texts(body).slice(0, 4);
      if (!say.length) say = words(a.title).concat(words(a.placeholder)).slice(0, 2);
      if (!say.length && (a.id || ['input', 'select', 'textarea'].includes(t.tag))) {   // its <label>, or the row it sits in
        const l = all.filter((x) => x.tag === 'label' && ((a.id && x.attrs.for === a.id) || (x.at < t.at && html.indexOf('</label>', x.at) > t.at))).pop();
        if (l) say = texts(inner(html, l)).slice(0, 1);
      }
      const hand = on.map((n) => a['@' + n]).find(Boolean) ?? a.href ?? '';
      const how = link && !on.length ? 'open' : bind && !on.length ? 'set' : on.includes('onclick') ? 'tap' : on.map((n) => GESTURE[n] ?? n.slice(2)).join(', ');
      const named = say.length > 0;
      if (!say.length) say = [a['data-testid'] ?? (/([A-Z]\w+)\s*\(?/.exec(hand)?.[1] ?? '').replace(/([a-z])([A-Z])/g, '$1 $2')].filter(Boolean);
      actions.push({ on: 'web', file: f, line: lineAt(html, t.at), how, say, named, hand: hand.replace(/\s+/g, ' ').slice(0, 80), testid: a['data-testid'] && !a['data-testid'].includes('@') ? a['data-testid'] : null });
    }
  }
  return { pages, actions };
}

// ---------- phone (.kt) ----------
/** Comments out and strings kept, same length, so places still fit. */
export function bare(s) {
  let out = '', i = 0;
  while (i < s.length) {
    if (s.startsWith('"""', i)) { const e = s.indexOf('"""', i + 3); const j = e < 0 ? s.length : e + 3; out += s.slice(i, j); i = j; } else if (s[i] === '"') { let j = i + 1; for (let d = 0; j < s.length; j++) { if (s[j] === '\\') { j++; continue; } if (s.startsWith('${', j)) { d++; j++; continue; } if (d > 0 && s[j] === '}') { d--; continue; } if (d === 0 && (s[j] === '"' || s[j] === '\n')) break; } out += s.slice(i, j + 1); i = j + 1; } else if (s.startsWith("'", i) && /^'(\\.|[^\\'])'/.test(s.slice(i, i + 4))) { const n = /^'(\\.|[^\\'])'/.exec(s.slice(i, i + 4))[0].length; out += ' '.repeat(n); i += n; } else if (s.startsWith('//', i)) { while (i < s.length && s[i] !== '\n') { out += ' '; i++; } } else if (s.startsWith('/*', i)) { const e = s.indexOf('*/', i); const j = e < 0 ? s.length : e + 2; out += s.slice(i, j).replace(/[^\n]/g, ' '); i = j; } else out += s[i++];
  }
  return out;
}
/** The text of a call's brackets, from the index of "(". */
function args(s, open) { let d = 0; for (let i = open; i < s.length && i < open + 3000; i++) { if (s[i] === '"') { for (i++; i < s.length && s[i] !== '"'; i++) if (s[i] === '\\') i++; continue; } if (s[i] === '(') d++; else if (s[i] === ')' && --d === 0) return s.slice(open + 1, i); } return ''; }
const topArg = (a) => { let d = 0; for (let i = 0; i < a.length; i++) { if (a[i] === '"') { for (i++; i < a.length && a[i] !== '"'; i++) if (a[i] === '\\') i++; continue; } if ('([{'.includes(a[i])) d++; else if (')]}'.includes(a[i])) d--; else if (a[i] === ',' && d === 0) return a.slice(0, i); } return a; };
const CONTROL = /\b(?<!fun )([A-Z]\w*(?:Button|Btn|Item|Row|Tile|Toggle|Switch|Chip|Pill|Heart|Mic|Field|Slider|Dial|Knob|Card))\s*\(/g;
const TOUCH = /\.(clickable|combinedClickable|sureTap|pointerInput|toggleable|selectable|draggable)\b/g;
const NOTCONTROL = /^(FlowRow|LazyRow|Row|SwipeRow|SkeletonRow|ChipRow)$/;
const phoneWords = (a) => [...a.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => clean(m[1])).filter((x) => /\p{L}{2}/u.test(x) && !/^[a-z]+([-_.][a-z0-9]+)+$/.test(x));

export function phone() {
  const screens = [], actions = [], drawn = /\/(player|ui|theme)\//;   // library/ and playback/ draw nothing
  for (const f of files(PHONE, ['.kt'])) {
    const s = bare(read(f)).replace(/^import .*$/gm, (x) => ' '.repeat(x.length));
    if (/sealed interface Screen\b/.test(s)) for (const m of s.matchAll(/data (?:object|class) (\w+)(?:\([^)]*\))?\s*: Screen\b/g)) screens.push({ name: m[1], file: f });
    if (!drawn.test(f)) continue;
    const funs = [...s.matchAll(/\bfun (?:[\w<>?.]+\.)?(\w+)\s*\(/g)].map((m) => ({ at: m.index, name: m[1] }));
    const inFun = (i) => { let n = ''; for (const x of funs) { if (x.at > i) break; n = x.name; } return n; };
    const seen = new Set();
    const add = (i, how, say) => { const line = lineAt(s, i); if (seen.has(line + say.join())) return; seen.add(line + say.join()); actions.push({ on: 'phone', file: f, line, how, say, named: say.length > 0, hand: inFun(i) }); };
    for (const m of s.matchAll(CONTROL)) {
      if (NOTCONTROL.test(m[1]) || /\bfun\s+(?:[\w<>?.]+\.)?$/.test(s.slice(Math.max(0, m.index - 60), m.index)) || /\b(class|object|interface)\s+$/.test(s.slice(Math.max(0, m.index - 20), m.index))) continue;
      const a = args(s, m.index + m[0].length - 1), first = phoneWords(topArg(a)), say = first.length ? first : phoneWords((/\b(?:label|title|text|desc|name|cd|what)\s*=\s*([^\n]{0,160})/.exec(a) ?? ['', ''])[1]).slice(0, 2);
      if (say.length) add(m.index, /Switch|Toggle/.test(m[1]) ? 'switch' : /Slider|Dial|Knob/.test(m[1]) ? 'drag' : /Field/.test(m[1]) ? 'type' : 'tap', say.slice(0, 4));
    }
    for (const m of s.matchAll(TOUCH)) {
      const from = Math.max(0, m.index - 400), near = s.slice(from, m.index + 500), own = /^\.\w+\s*\(/.test(s.slice(m.index)) ? args(s, s.indexOf('(', m.index)) : '';
      const label = /onClickLabel\s*=\s*([^\n,]{0,120})/.exec(own)?.[1] ?? [...near.matchAll(/contentDescription\s*=\s*([^\n}]{0,160})/g)].sort((x, y) => Math.abs(x.index + from - m.index) - Math.abs(y.index + from - m.index))[0]?.[1] ?? '';
      let say = phoneWords(label).slice(0, 3);
      if (!say.length) say = [...s.slice(m.index, m.index + 500).matchAll(/\b(?:KitTxt|Txt|Text|SheetHead|BasicText)\(\s*([^\n]{0,160})/g)].slice(0, 1).flatMap((x) => phoneWords(topArg(x[1]))).slice(0, 2);
      add(m.index, m[1] === 'pointerInput' || m[1] === 'draggable' ? 'press or drag' : m[1] === 'combinedClickable' ? 'tap, hold' : 'tap', say);
    }
  }
  return { screens, actions };
}

// ---------- the server ----------
export function server() {
  const endpoints = [], jobs = [];
  for (const f of files('ipodsync/src/FLACie.Server', ['.cs'])) {
    const s = bare(read(f));
    for (const m of s.matchAll(/\bMap(Get|Post|Put|Delete|Hub|Methods)(?:<\w+>)?\(\s*"([^"]+)"(?!\s*\+)/g)) endpoints.push({ verb: m[1].toUpperCase(), url: m[2], file: f, line: lineAt(s, m.index) });
    for (const m of s.matchAll(/class (\w+)[^{;]*?:\s*(?:[\w<>, ]*\b)?BackgroundService\b/g)) jobs.push({ name: m[1], file: f, line: lineAt(s, m.index) });
  }
  return { endpoints, jobs };
}

/** What no page or screen file shows: gestures and keys in the web's scripts, what Alexa understands, what the car's screen offers. */
export function hidden() {
  const EVENTS = { pointerdown: 'press or drag', touchstart: 'press or drag', wheel: 'wheel', keydown: 'keys', contextmenu: 'right click or hold', dblclick: 'double click', click: 'tap', dragstart: 'drag', popstate: "the browser's Back" };
  const scripts = [], alexa = new Set(), car = [];
  for (const f of WEB.flatMap((d) => files(d, ['.js'])).filter((x) => x.includes('/wwwroot/') && !/icons\.g/.test(x))) {
    const s = read(f), lines = s.split('\n');
    for (const m of s.matchAll(/([\w.]+)\??\.?addEventListener\(\s*["'](\w+)["']/g)) {
      if (!EVENTS[m[2]]) continue;
      const n = lineAt(s, m.index), said = []; const own = / \/\/ (.+)$/.exec(lines[n - 1]);
      if (own) said.push(own[1]);
      for (let k = n - 2, gone = 0; !said.length && k >= 0 && gone < 25; k--, gone++) if (/^\s*(\/\/|\*|\/\*)/.test(lines[k])) { let j = k; while (j > 0 && /^\s*(\/\/|\*|\/\*)/.test(lines[j - 1])) j--; said.push(lines.slice(j, k + 1).map((x) => x.replace(/^\s*[/*]+\s?/, '').replace(/\*\/\s*$/, '')).join(' ')); }
      const keys = m[2] === 'keydown' ? [...new Set([...s.slice(m.index, m.index + 900).matchAll(/\bkey === (["'])(.+?)\1/g)].map((x) => (x[2] === ' ' ? 'Space' : x[2])))] : [];
      scripts.push({ file: f, how: EVENTS[m[2]], keys, about: clean(said[0] ?? '').replace(/\((?:owner|queue)[^)]*\)?/gi, '').replace(/\s+/g, ' ').trim() });
    }
  }
  for (const f of files('ipodsync/src', ['.cs', '.json'])) if (/alexa/i.test(f)) for (const m of read(f).matchAll(/"((?:AMAZON\.)?[A-Z][A-Za-z]+)Intent"/g)) alexa.add(m[1].replace('AMAZON.', '').replace(/([a-z])([A-Z])/g, '$1 $2'));
  for (const f of files('android/app/src/main/java/com/ipodemu/playback', ['.kt'])) if (/\/(CarActions|CarRadio|CarDjMic|BrowseTree|AppBrowseSource)\.kt$/.test(f)) {
    const s = bare(read(f)); for (const m of s.matchAll(/(?:_NAME = |\b(?:folder|node|item|row|Node|Entry|button|title)\([^"\n]{0,60}|title = |setDisplayName\()"([A-Z][^"]{2,60})"/g)) car.push(clean(m[1]));
  }
  return { scripts, alexa: [...alexa].sort(), car: [...new Set(car)] };
}

/** What a finger can do on the phone beyond pressing a control (swipes, drags, holds, a tap on a place), and the buttons of the home-screen widget. */
export function phoneHidden() {
  const HOW = { detectHorizontalDragGestures: 'swipe or drag sideways', detectVerticalDragGestures: 'swipe or drag up or down', detectDragGestures: 'drag', detectTapGestures: 'tap', awaitEachGesture: 'own gesture', onLongClick: 'hold' };
  const isNote = (l) => /^\s*(\/\/|\*|\/\*)/.test(l), tidy = (x) => clean(x.replace(/^\s*(\/\*\*?|\*\/|\*|\/\/)\s?|\*\/\s*$/gm, ' ')).replace(/\((?:[^()]*?\b(?:owner|queue)\b|[^()]*?"[^"()]*"?)[^)]*\)?/gi, '').replace(/\s+/g, ' ').trim();
  const gestures = [], widget = [];
  for (const f of files(PHONE, ['.kt'])) {
    const s = read(f), lines = s.split('\n');
    // a tap that does nothing only keeps the press from what lies under a sheet: not something a person can do
    for (const m of s.matchAll(/\b(detect(?:Horizontal|Vertical)?DragGestures|detectTapGestures|awaitEachGesture|onLongClick)\b(?=\s*(\{(?!\s*\})|\(|=\s*\{))/g)) {
      const n = lineAt(s, m.index); if (isNote(lines[n - 1])) continue;
      const label = m[1] === 'onLongClick' ? /onLongClickLabel = "([^"]+)"/.exec(s.slice(Math.max(0, m.index - 200), m.index + 300))?.[1] : null;
      const own = /[^:]\/\/ (.+)$/.exec(lines[n - 1]); let about = label ?? own?.[1] ?? '', where = '';
      for (let k = n - 1, gone = 0; k >= 0 && gone < 60 && !where; k--, gone++) where = /\bfun (?:[\w<>.? ]+\.)?(\w+)\s*\(/.exec(lines[k])?.[1] ?? '';
      for (let k = n - 2, gone = 0; !about && k >= 0 && gone < 12; k--, gone++) if (isNote(lines[k])) { let j = k; while (j > 0 && isNote(lines[j - 1])) j--; about = lines.slice(j, k + 1).join('\n'); }
      gestures.push({ file: f, how: HOW[m[1]], where, about: tidy(about) });
    }
  }
  const layout = files('android/app/src/main/res', ['.xml']).filter((f) => /\/widget_[^/]+\.xml$/.test(f)).map(read).join('\n');
  for (const m of read(`${PHONE}/ui/widget/WidgetRender.kt`).matchAll(/setOnClickPendingIntent\((?:android\.)?R\.id\.(\w+)/g)) {
    const tag = new RegExp(`<[^>]*@\\+id/${m[1]}"[^>]*>`).exec(layout)?.[0] ?? '';
    widget.push(/contentDescription="([^"]+)"/.exec(tag)?.[1].replace(/\\'/g, "'") ?? `${{ background: 'the background', w_cover: 'the cover', w_text: 'the song and artist' }[m[1]] ?? m[1]}: opens Now Playing`);
  }
  return { gestures, widget: [...new Set(widget)] };
}

/** The text of every test, by kind: to say whether a control is named in one. */
export function tests() {
  const of = (list) => list.map((f) => ({ name: path.basename(f).replace(/\.(spec\.ts|kt|cs|mjs)$/, ''), text: read(f) }));
  const drive = files('ipodsync/tools', ['.mjs']).filter((f) => /android|phone/.test(path.basename(f)));
  return { web: of(files('ipodsync/tests/web-smoke', ['.spec.ts'])), phone: of([...files('android/app/src/test', ['.kt']), ...(fs.existsSync(path.join(ROOT, 'android/app/src/androidTest')) ? files('android/app/src/androidTest', ['.kt']) : []), ...drive]) };
}
