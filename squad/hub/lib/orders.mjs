// Plain words to orders, without any model. Only a whole sentence in a known form counts; anything else is left for Jarvis to think about.
const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, won: 1, to: 2, too: 2, for: 4 };
const ALL = /^(?:all|all of them|all accounts|all the accounts|every ?one|every ?body|every account|everything|them|them all)$/;
const SIT = /^(?:(?:give me|gimme|show me|do|get me|i want|can i (?:have|get)) )?(?:(?:a|an|the|my|quick|short) )*(?:sit ?reps?|situation reports?|status(?: report| update)?|updates?)(?: (?:on everything|on everyone|now))?$|^(?:how(?:'s| is| are|s) (?:it|things|everything|everyone|everybody|they|the accounts|we)(?: (?:going|doing|getting on|looking))?|what(?:'s| is|s) (?:going on|happening|up|everyone doing|the status|the sit ?rep)|where are we(?: at)?|what are they doing)$/;

const tidy = (s) => s.replace(/[\s,]+/g, ' ').trim();
// "account 1", "Account one", "number 2", an id or a label
export function account(words, list) {
  const w = tidy(words.toLowerCase()).replace(/^the /, '');
  const exact = list.find((a) => a.id.toLowerCase() === w || a.label.toLowerCase() === w);
  if (exact) return exact.id;
  const m = /^(?:accounts?|acc|acct|number|account number|a count) ?(\d{1,2}|[a-z]+)$/.exec(w);
  if (!m) return null;
  const n = Number(m[1]) || NUM[m[1]];
  if (!n) return null;
  const named = list.filter((a) => new RegExp(`(?:^|\\D)${n}$`).test(a.label));
  return named.length === 1 ? named[0].id : named.length ? null : list[n - 1]?.id ?? null;
}

// Returns {kind:'sitrep'} | {kind:'start'|'stop'|'handover', to} | {kind:'tell', to, text} | {kind:'who', words} | {kind:'which', what} | null.
// "account 3 what it is doing": the longest start that names an account, and what is left
function start(words, list) {
  for (let n = Math.min(4, words.length); n > 0; n--) { const w = words.slice(0, n).join(' ').replace(/[,:]$/, ''), to = ALL.test(w.toLowerCase()) ? 'all' : account(w, list); if (to) return [to, words.slice(n).join(' ')]; }
  return null;
}
const DOING = /^(?:(?:about )?(?:what|how|where)(?:'s| is| are|s)? ?(?:it|they|he|she|its|it's|everyone|you)?(?:'s|'re| is| are)? ?(?:doing|working on|up to|on|at|going|getting on|busy with)(?: (?:right )?now| today| at the moment)?|for (?:a |an |its )?(?:status|update|sit ?rep|news)|(?:for )?(?:a |an )?(?:status|update|sit ?rep))$/i;
const doing = (s, list) => {
  const m = /^(?:what(?:'s| is|s)|how(?:'s| is|s)|where(?:'s| is|s)|is) (.{1,40}?)(?: (?:doing|working on|up to|on|at|going|getting on|busy(?: with)?|working|ok|okay|done|stuck|finished))(?: (?:right )?now| today| at the moment)?$/i.exec(s) ?? /^(?:(?:show me|give me|what about|how about|check(?: on)?|status (?:of|on)|sit ?rep (?:of|on|for)|update (?:on|from)) )(.{1,40})$/i.exec(s);
  const to = m && account(m[1], list); return to ? { kind: 'doing', to } : null;
};

export function order(raw, list) {
  const asked = /\?\s*$/.test(raw);
  let look2, s = tidy(String(raw).replace(/[.!?\s]+$/, '')).replace(/[\u2018\u2019]/g, "'");
  s = s.replace(/^(?:(?:hey|ok|okay|yo|hi) )?jarvis\b[ .:!-]*/i, '').replace(/[ .:!-]*\bjarvis$/i, '');
  const polite = /^(?:please |(?:can|could|would|will) you (?:please )?)/i.exec(s);
  if (polite) s = s.slice(polite[0].length);
  s = s.replace(/ (?:please|now please|for me)$/i, '');
  const low = s.toLowerCase();
  if (SIT.test(low)) return { kind: 'sitrep' };
  const look = doing(s, list); if (look) return look;
  if ((look2 = /^(?:tell|ask|message) (.+)$/i.exec(s))) { const f = start(look2[1].split(' '), list); if (f && DOING.test(f[1]) && f[0] !== 'all') return { kind: 'doing', to: f[0] }; if (f && f[0] === 'all' && DOING.test(f[1])) return { kind: 'sitrep' }; const a = f && /^(?:to )?(start|stop)$/i.exec(f[1]); if (a) return { kind: a[1].toLowerCase(), to: f[0] }; }
  const whom = (w) => (ALL.test(tidy(w.toLowerCase())) ? 'all' : account(w, list));
  const known = (kind, w, more = {}) => { const to = whom(w); return to ? { kind, to, ...more } : /^(?:account|acc|number)(?: \S+)?$/i.test(tidy(w)) ? { kind: 'who', words: tidy(w) } : null; };

  // "tell account 2 fix the radio page": all that comes after the name, as it was written
  const free = (r) => {
    const at = /(?:tell|ask|message)\s+/i.exec(r), rest = r.slice(at.index + at[0].length), words = [...rest.matchAll(/\S+/g)], f = start(words.map((w) => w[0]), list); if (!f || !f[1]) return null;
    const left = f[1].split(' ').length, t = rest.slice(words[words.length - left].index).trim().replace(/^(?:to|that)\s+/i, ''); return t ? t[0].toUpperCase() + t.slice(1) : null;
  };
  // Told in the owner's own words: taken from what was typed, so commas and line breaks stay.
  let m = /^\s*(?:(?:hey|ok|okay|yo|hi)[\s,]+)?(?:jarvis\b[\s,.:!-]*)?(?:please[\s,]+|(?:can|could|would|will) you (?:please )?)?(?:tell|ask)\s+([^\n]{1,40}?)(?:[\s,]+(?:to|that)\s+|\s*:\s*)(\S[\s\S]*)$/i.exec(raw);
  if (m) {
    const to = whom(m[1]), text = m[2].trim(), act = /^(?:(start)(?: (?:working|work|again|up))?|(stop)(?: (?:working|work))?|(hand ?over)(?: (?:its|the|their) (?:work|task|item))?)[.! ]*$/i.exec(text);
    if (to && act) return to === 'all' && act[3] ? null : { kind: act[1] ? 'start' : act[2] ? 'stop' : 'handover', to };
    if (to) return { kind: 'tell', to, text: text[0].toUpperCase() + text.slice(1) };
    const f = start(tidy(m[1]).split(' '), list); if (f) { const t = free(raw); if (t) return { kind: 'tell', to: f[0], text: t }; } // the "to" was further on in the sentence
    if (/^(?:account|acc|number)\b/i.test(m[1])) return { kind: 'who', words: tidy(m[1]) };
    return null;
  }
  if ((m = /^\s*(?:(?:hey|ok|okay|yo|hi)[\s,]+)?(?:jarvis\b[\s,.:!-]*)?(?:please[\s,]+|(?:can|could|would|will) you (?:please )?)?(?:tell|ask|message)\s+\S/i.exec(raw))) { const f = start(tidy(raw.slice(m[0].length - 1)).split(' '), list), t = f?.[1] && free(raw); if (t) return { kind: 'tell', to: f[0], text: t }; }
  if (asked && !polite) return null; // "stop all?" is a question
  if ((m = /^(start|stop|pause|resume)$/i.exec(s))) return { kind: 'which', what: /^(?:start|resume)$/i.test(m[1]) ? 'start' : 'stop' };
  if ((m = /^(start|resume|stop|pause) (?:up )?(.{1,40})$/i.exec(s))) return known(/^(?:start|resume)$/i.test(m[1]) ? 'start' : 'stop', m[2]);
  if ((m = /^hand ?over (.{1,40})$/i.exec(s)) || (m = /^hand (.{1,40}) over$/i.exec(s))) { const r = known('handover', m[1].replace(/'s (?:work|task|item)$/i, '')); return r?.to === 'all' ? null : r; }
  return null;
}
