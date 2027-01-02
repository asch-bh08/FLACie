// A squad chat never sits in plain waiting (4b9): a command in the foreground that sleeps 20 seconds or more, or asks again and again in a loop, is turned down
// with what to do instead. Only for the squad's own chats (SQUAD_ACCOUNT); in the background, in a script's text or shorter than that it is fine.
import { fileURLToPath } from 'node:url';

/** Why this command is turned down, or '' when it may run. */
export function waiting(command, background = false) {
  if (background || typeof command !== 'string') return '';
  const c = command.replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2(?=\s|$)/g, '\n').replace(/'[^']*'|"(?:\\.|[^"\\])*"/g, (q) => (/\n/.test(q) || /\s/.test(q) ? '""' : q));
  const secs = [...c.matchAll(/(?:^|[;&|\n(]|\bdo\b|\bthen\b)\s*(?:sleep|Start-Sleep(?:\s+-s\w*)?)\s+(\d+(?:\.\d+)?)([mh]?)\b/gi)].map((m) => +m[1] * ({ m: 60, h: 3600 }[m[2]] ?? 1));
  const loop = /(?:^|[;&|\n(])\s*(?:for|while|until)\b[\s\S]*\bdo\b[\s\S]*\bsleep\s+\d/i.test(c), all = secs.reduce((a, b) => a + b, 0);
  // (27 Dec, 4b9: 68 min of a day went into six runs at GitHub watched in the foreground)
  if (/(?:^|[;&|\n(])\s*(?:timeout\s+\S+\s+)?gh\s+run\s+watch\b/.test(c)) return 'No watching a run in the foreground. Start gh run watch with run_in_background: you are told when it ends. Build the next part now, then read it with check.mjs --why.';
  // (2 Jan, 4b9: 48 min of a day, 28 quick checks sat out in the foreground; one spec is short enough)
  const here = /(?:^|[;&|\n(])\s*(?:timeout\s+\S+\s+)?node\s+\S*check\.mjs\s([^;&|\n>]*)/.exec(c)?.[1].split(/\s+/).filter(Boolean) ?? [];
  if (here.includes('--here') && here.filter((a) => !a.startsWith('--')).length > 1) return 'Several specs take minutes. Start check.mjs --here with run_in_background, its output to a file: you are told when it ends. Build or read the next part now.';
  if (!secs.length || (all < 20 && !loop) || (loop && all < 5)) return '';
  return `No plain waiting (${loop ? 'a loop that sleeps' : `${all} s of sleep`}). Start the slow thing with run_in_background (or --no-wait): you are told when it ends. Build the next part now, and look once.`;
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.env.SQUAD_ACCOUNT) {
  let s = ''; for await (const d of process.stdin) s += d;
  try { const { tool_input: t = {} } = JSON.parse(s), why = waiting(t.command, t.run_in_background === true); if (why) { console.error(why); process.exitCode = 2; } } catch { }   // (never in the way when it can't read the question)
}
