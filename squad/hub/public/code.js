// A code block as chat apps show it: its language, a copy button, and quiet colours. Built from nodes, never from HTML.
import { el, icon, text } from './ui.js';

const TOKEN = /(\/\/[^\n]*|(?<=^|\s)#[^\n]*|\/\*[\s\S]{0,4000}?\*\/|<!--[\s\S]{0,4000}?-->)|("(?:[^"\\\n]|\\.){0,400}"|'(?:[^'\\\n]|\\.){0,400}'|`(?:[^`\\]|\\.){0,1000}`)|\b(\d+(?:\.\d+)?)\b|\b(async|await|break|case|catch|class|const|continue|def|do|done|elif|else|esac|export|extends|false|fi|finally|for|foreach|from|fun|function|if|import|in|interface|is|let|namespace|new|null|None|override|private|protected|public|return|sealed|static|suspend|switch|then|this|throw|true|True|False|try|undefined|using|val|var|void|when|while|yield)\b/gm;
const NAME = { js: 'JavaScript', mjs: 'JavaScript', ts: 'TypeScript', cs: 'C#', csharp: 'C#', kt: 'Kotlin', kotlin: 'Kotlin', py: 'Python', python: 'Python', sh: 'Shell', bash: 'Shell', shell: 'Shell', ps1: 'PowerShell', powershell: 'PowerShell', css: 'CSS', html: 'HTML', json: 'JSON', md: 'Markdown', razor: 'Razor', diff: 'Diff', sql: 'SQL', yaml: 'YAML', yml: 'YAML', xml: 'XML' };

function paint(t, lang) {
  if (t.length > 20000) return [t];
  if (lang === 'diff' || /^(?:@@ |diff --git )/m.test(t)) return t.split('\n').map((l) => el('span', { className: l[0] === '+' ? 'add' : l[0] === '-' ? 'del' : l.startsWith('@@') ? 'kw' : '' }, `${l}\n`));
  if (['text', 'txt', 'md'].includes(lang)) return [t];
  const out = []; let last = 0;
  for (const m of t.matchAll(TOKEN)) { if (m.index > last) out.push(t.slice(last, m.index)); out.push(el('span', { className: m[1] ? 'cm' : m[2] ? 'st' : m[3] ? 'nu' : 'kw' }, m[0])); last = m.index + m[0].length; }
  out.push(t.slice(last)); return out;
}
export function copyBtn(t, label = 'Copy') {
  const w = el('span', {}, label), b = el('button', { type: 'button', className: 'copy', 'aria-label': 'Copy this', onclick: async (e) => { e.stopPropagation(); let ok = true; try { await navigator.clipboard.writeText(t); } catch { ok = false; } text(w, ok ? 'Copied' : 'Not copied'); setTimeout(() => text(w, label), 1600); } }, icon('copy'), w);
  return b;
}
export const code = (t, lang = '') => { const l = lang.toLowerCase(); return el('figure', { className: 'code' }, el('figcaption', {}, el('span', {}, NAME[l] ?? (/^[\w+#.-]{1,20}$/.test(lang) ? lang : 'Code')), copyBtn(t)), el('pre', { tabIndex: 0 }, el('code', {}, ...paint(t, l)))); };
