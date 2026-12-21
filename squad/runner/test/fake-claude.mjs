// Stands in for the claude command: signed in, answers each prompt; "LIMIT" in a prompt = a usage limit; "CLAIM x" claims x; "CRASH" exits.
import readline from 'node:readline';
const out = o => process.stdout.write(JSON.stringify(o) + '\n');
if (process.argv.includes('auth')) { out({ loggedIn: true }); process.exit(0); }
out({ type: 'system', subtype: 'init', session_id: 's-1' });
readline.createInterface({ input: process.stdin }).on('line', l => {
  const t = JSON.parse(l).message.content; out({ type: 'rate_limit_event', rate_limit_info: { status: 'allowed', utilization: 0.4, rateLimitType: 'five_hour', resetsAt: 4e9 } });
  const m = /CLAIM (\w+)( BAD)?/.exec(t);
  if (m) { out({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: `node squad/board/claim.mjs claim a1 ${m[1]} "web"`, description: 'Claim it' } }] } }); out({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', is_error: !!m[2] }] } }); }
  if (t.includes('CRASH')) process.exit(3);
  if (t.includes('LIMIT')) return out({ type: 'rate_limit_event', rate_limit_info: { status: 'rejected', rateLimitType: 'five_hour', resetsAt: Math.floor(Date.now() / 1000) + 7200 } });
  out({ type: 'assistant', message: { content: [{ type: 'text', text: `did: ${t}` }] } }); out({ type: 'result', is_error: false, result: `did: ${t}` });
});
