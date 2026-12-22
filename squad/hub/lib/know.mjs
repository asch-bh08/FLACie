// What Jarvis can answer without a model: "is X done?", "tell me when it is", and which item somebody means.
const STOP = new Set('a an the of on in at to for from with and or is are was were be been it its that this these those my our your all any some thing things stuff bit one new page fix fixed bug item task work done finished ready yet now flacie please make add get gets has have do does not when what how so but as by if then'.split(' '));
const stem = (w) => w.replace(/(?:'s|’s)$/, '').replace(/(?<=\w{3})(?:ies)$/, 'y').replace(/(?<=[a-z]{3}[^aeiou])es$/, 'e').replace(/(?<=\w{3}[^s])s$/, '').replace(/(?<=\w{4})(?:ing|ed)$/, '').replace(/(.)\1$/, '$1').replace(/e$/, '');
export const words = (s) => [...new Set((String(s).toLowerCase().match(/[a-z0-9][a-z0-9.'’]*/g) ?? []).map((w) => w.replace(/[.'’]+$/, '')))];
const keys = (s) => { const all = words(s), k = all.filter((w) => !STOP.has(w)); return [...new Set((k.length ? k : all).map(stem))]; };

// The items that fit what was said, best first. Rare words count more. [] when nothing really fits.
export function match(said, items) {
  const id = /^(?:item |number |ask )?#?([0-9][a-z][0-9][a-z]?)$/i.exec(said.trim())?.[1]?.toLowerCase(), exact = id && items.find((i) => i.id === id); if (exact) return [exact];
  const q = keys(said), sets = items.map((i) => new Set(keys(`${i.name} ${i.more ?? ''}`))), seen = new Map(); if (!q.length) return [];
  for (const s of sets) for (const w of s) seen.set(w, (seen.get(w) ?? 0) + 1);
  const near = (w, s) => s.has(w) || (w.length > 4 && [...s].some((x) => x.length > 4 && (x.startsWith(w) || w.startsWith(x)))), rare = (w) => Math.log(1 + items.length / (seen.get(w) ?? 1)) + 0.3, total = q.reduce((n, w) => n + rare(w), 0);
  const hits = items.map((i, n) => ({ i, score: q.reduce((s, w) => s + (near(w, sets[n]) ? rare(w) : 0), 0) / total + 0.08 * (q.length / Math.max(q.length, sets[n].size)) })).filter((x) => x.score >= 0.6).sort((a, b) => b.score - a.score);
  return hits.filter((x) => x.score > hits[0].score - 0.07).map((x) => x.i);
}

const DONE = '(?:all )?(?:done|finished|ready|complete|completed|live|out|fixed|built|shipped|sorted|released|working|in|merged)', END = '(?: (?:yet|now|already))?', IT = /^(?:it|that|this|that one|this one|the last one|that thing)$/i;
const tidy = (s) => String(s).replace(/[\u2018\u2019]/g, "'").replace(/[\s,]+/g, ' ').replace(/[.!?\s]+$/, '').replace(/^(?:(?:hey|ok|okay|yo|hi|and|so) )*(?:jarvis )?(?:(?:please|can you|could you|will you|would you) )*/i, '').replace(/ (?:please|jarvis)$/i, '').trim();
const what = (s) => { const t = s.replace(/^(?:the |my |our )/i, '').trim(); return IT.test(s.trim()) ? null : t; };
const ACCT = { free: /^(?:is |'s |gets |becomes )?(?:free|idle|done|finished|available)$/i, limit: /^(?:hits|reaches|is at|'s at|gets to) (?:its|the|their|a) limits?$/i, back: /^(?:is |'s |comes |gets )?(?:back|back on|on again|working again|online)$/i, stops: /^(?:stops|is stopped|has a problem|breaks)$/i };

// { kind:'isdone'|'watch'|'watches'|'unwatch'|'yes', what (null = "it") } or null. find(words) gives an account's id.
export function ask(raw, find) {
  const s = tidy(raw); let m;
  if (/^(?:yes|yeah|yep|yup|sure|ok|okay|go on|do that|do it|yes do(?: that| it)?|yeah do(?: that| it)?|tell me then|(?:please )?do)$/i.test(s)) return { kind: 'yes' };
  if (/^(?:what are you (?:watching|waiting)(?: for)?|what(?:'s| is) being watched|(?:show|list)(?: me)?(?: my| the| your)? (?:watches|alerts|reminders))$/i.test(s)) return { kind: 'watches' };
  if ((m = /^(?:stop (?:watching|telling me about|waiting for)|cancel(?: the)?(?: watch| alert| reminder)?(?: (?:on|for|about))?|don't tell me(?: about| when)?|never ?mind(?: about)?|forget(?: about)?)(?: (.{1,120}))?$/i.exec(s))) return { kind: 'unwatch', what: m[1] ? what(m[1]) : null, all: /^(?:all|everything|all of them)$/i.test(m[1] ?? '') };
  if ((m = /^(?:tell|ping|notify|alert|remind|message) me (?:when|once|as soon as|if) (.{1,200})$/i.exec(s) ?? /^(?:let me know|say|shout|give me a shout) (?:when|once|as soon as|if) (.{1,200})$/i.exec(s))) {
    const t = m[1].trim(), of = /^((?:accounts?|acc|number) ?\w+|it|[\w-]{1,20})\s*(.*)$/i.exec(t), id = of && find(of[1]); let q;
    if (id) for (const [event, re] of Object.entries(ACCT)) if (re.test(of[2])) return { kind: 'watch', account: id, event };
    if ((q = /^(?:the |a |an )?(?:next |new )*(?:phone )?(beta|release|web deploy|deploy|web(?: app| update)?)(?: (?:b?[\d.]+))?(?: is| has| has been| goes| comes| gets)?(?: been)? ?(?:out|live|released|done|up|deployed|there|ready|finished)?$/i.exec(t))) return { kind: 'watch', event: /beta|release/i.test(q[1]) ? 'beta' : 'live' };
    if (/^(?:it is|it's|that is|that's|it has|they are|they're|so)$/i.test(t)) return { kind: 'watch', what: null };
    if ((q = new RegExp(`^(.{1,160}?)(?:'s| is| are| has been| have been| has| gets| goes| was)(?: been)? ${DONE}${END}$`, 'i').exec(t) ?? new RegExp(`^(.{1,160}?) (?:finishes|is|works|changes)$`, 'i').exec(t))) return { kind: 'watch', what: what(q[1]) };
    if ((q = /^(?:someone|somebody|anyone|an account|they|accounts? \w+) (?:finishes|has finished|finished|is done with|has done|does|fixes|has fixed) (.{1,160})$/i.exec(t))) return { kind: 'watch', what: what(q[1]) };
    return null;
  }
  if ((m = /^(?:is|has|did) (?:the |a |an )?(?:next |new |latest )*(?:phone )?(beta|release|web deploy|web app|web update)(?: been)? (?:out|live|released|updated|deployed|ready|done)(?: yet)?$/i.exec(s) ?? /^(?:what(?:'s| is)|which is) the (?:latest|newest|last) (?:phone )?(beta|release)$/i.exec(s))) return { kind: 'isout', event: /beta|release/i.test(m[1]) ? 'beta' : 'live' };
  if ((m = new RegExp(`^(?:is|are|was|were|has|have|did|does)(?:n't)? (.{1,160}?)(?: been)? ${DONE}${END}$`, 'i').exec(s) ?? /^(?:did (?:you|they|anyone|someone|somebody|account \w+)|have (?:you|they)|has (?:anyone|someone|somebody|account \w+)) (?:finish|finished|do|done|fix|fixed|build|built|get|got|sort|sorted)(?: to)? (.{1,160}?)(?: (?:yet|now|already))?$/i.exec(s)
    ?? /^(?:what(?:'s| is|s) (?:happening|going on|the status|up) (?:with|of|on)|what happened (?:to|with)|how(?:'s| is|s)|where(?:'s| is|s)|any (?:news|update|progress) on|status (?:of|on)|who (?:did|does|has|made|built|fixed|finished|is doing|is on|(?:'s|is) working on)|when (?:will|is|was)|is (?:anyone|someone|anybody|somebody) (?:doing|on|working on)) (.{1,160}?)(?: (?:going|doing|coming along|getting on|(?:be |get )?(?:done|finished|ready|live|out|fixed)))?(?: (?:yet|now))?$/i.exec(s))) return { kind: 'isdone', what: what(m[1]), live: /\blive|out|released|shipped\b/i.test(s) };
  if ((m = /^(.{3,120}?)(?: (?:done|finished|ready))(?: yet)?$/i.exec(s)) && /\?\s*$/.test(raw)) return { kind: 'isdone', what: what(m[1]) };
  return null;
}

// "abc1234, live, beta b149.105" in words, for the ear.
export function whereWords(where) {
  if (!where) return ''; const beta = /\bb\d{2,4}(?:\.\d{1,4})?\b/i.exec(where)?.[0], live = /\blive\b/i.test(where) && !/\bnot (?:yet )?live\b/i.test(where);
  if (live || beta) return `It is ${[live && 'live on the web', beta && `in beta ${beta.toLowerCase()} on the phone`].filter(Boolean).join(' and ')}.`;
  return /^[0-9a-f]{7,40}$/i.test(where.trim()) ? 'It is in the code, not released yet.' : `It says: ${where.replace(/\b[0-9a-f]{7,40}\b,? ?/g, '').replace(/[.\s,]+$/, '') || 'saved in the code'}.`;
}
