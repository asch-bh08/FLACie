// One question to the model on this PC. An address that ends in /v1 speaks OpenAI's way (LM Studio, llama.cpp), any other one Ollama's.
const openai = (cfg) => /\/v1\/?$/.test(cfg.url), at = (cfg, p) => cfg.url.replace(/\/$/, '') + p;

/** Only this PC: the address never leaves it, so nothing a job holds does either. */
export function local(url) {
  let u; try { u = new URL(url); } catch { throw new Error('No address of a local model: set "url" in the settings or SQUAD_NIGHT_URL.'); }
  if (!['http:', 'https:'].includes(u.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)) throw new Error('The model must run on this PC (localhost).');
  return url;
}
/** {text, in, out, cut}. Read piece by piece: a model that thinks for ten minutes says nothing else for that long, and the wait would be given up. */
export async function ask(cfg, messages, signal) {
  const oa = openai(cfg), body = oa
    ? { model: cfg.model, messages, stream: true, stream_options: { include_usage: true }, reasoning_effort: cfg.effort ?? 'high' }
    : { model: cfg.model, messages, stream: true, think: cfg.think ?? true, keep_alive: '10m', options: { num_ctx: cfg.context ?? 32768 } };
  const r = await fetch(at(cfg, oa ? '/chat/completions' : '/api/chat'), { method: 'POST', redirect: 'error', signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`the model's server said ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const a = { text: '', in: 0, out: 0, cut: false }, dec = new TextDecoder(); let rest = '', done = false;
  const line = (l) => {
    l = l.trim(); if (oa) { if (!l.startsWith('data:')) return; l = l.slice(5).trim(); if (l === '[DONE]') { done = true; return; } } if (!l) return;
    const j = JSON.parse(l); if (j.error) throw new Error(`the model's server said: ${String(j.error.message ?? j.error).slice(0, 200)}`);
    if (oa) { const c = j.choices?.[0]; a.text += c?.delta?.content ?? ''; if (c?.finish_reason) { done = true; a.cut = c.finish_reason === 'length'; } if (j.usage) { a.in = j.usage.prompt_tokens ?? 0; a.out = j.usage.completion_tokens ?? 0; } } else { a.text += j.message?.content ?? ''; if (j.done) { done = true; a.cut = j.done_reason === 'length'; a.in = j.prompt_eval_count ?? 0; a.out = j.eval_count ?? 0; } }
  };
  for await (const b of r.body) { rest += dec.decode(b, { stream: true }); const l = rest.split('\n'); rest = l.pop(); l.forEach(line); }
  line(rest); if (!done) throw new Error('the model\'s server stopped in the middle of an answer'); return a;
}
/** Gives the graphics memory back at once (Ollama only; other servers have a time limit of their own). */
export async function unload(cfg) {
  if (!openai(cfg)) await fetch(at(cfg, '/api/generate'), { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000), body: JSON.stringify({ model: cfg.model, keep_alive: 0 }) }).then((r) => r.text()).catch(() => {});
}
