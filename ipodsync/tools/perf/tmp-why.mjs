import fs from 'node:fs';
let s = fs.readFileSync(new URL('./every-page.mjs', import.meta.url), 'utf8');
// the same start (mock, server, sign-in), then variants of Home instead of the pages
const a = s.indexOf("    const link = async (from, start)"), b = s.indexOf("  } finally { await browser.close();");
const body = `
    const met = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
    const V = (await import('./tmp-variants.mjs')).default[which];
    const names = Object.keys(V); for (let i = 0; i < n; i++) names.push(names.shift());
    for (const v of names) try {
      const x = V[v]; const t = await ctx.newPage(); const old = page; page = t; await old.close(); cdp = await ctx.newCDPSession(page); await cdp.send('Performance.enable');
      if (x.init) await page.addInitScript(x.init);
      await page.goto(WEB + '/', { waitUntil: 'load' }); await sleep(1000); const lcp = await page.evaluate(() => window.__lcp);
      if (x.css) await page.addStyleTag({ content: x.css }); if (x.js) await page.evaluate(x.js); await sleep(1500);
      const layers = await page.evaluate(() => ({ h: document.documentElement.scrollHeight, first: document.querySelector('.home-hero ~ .shelf')?.getBoundingClientRect().top + scrollY, timelines: document.getAnimations().filter(q => q.timeline !== document.timeline).length, clock: document.getAnimations().filter(q => q.timeline === document.timeline && q.playState === 'running').map(q => q.animationName + '@' + (q.effect.target?.className || q.effect.target?.tagName) + (q.effect.pseudoElement || '')).slice(0, 12).join(','), nodes: document.querySelectorAll('*').length, imgs: document.images.length }));
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      const run = async (px) => { const m = await met(); await page.evaluate((px) => new Promise((ok) => { const end = performance.now() + 2000; const go = (t) => { scrollBy(0, px); t < end ? requestAnimationFrame(go) : ok(); }; requestAnimationFrame(go); }), px); const e = await met(); return ['TaskDuration', 'ScriptDuration', 'LayoutDuration', 'RecalcStyleDuration'].map((k) => (e[k] - m[k]) / 2 * 100); };
      const idle = await run(0);
      if (x.from) { await page.evaluate(x.from); await sleep(700); }
      const trace = x.trace && n === 1; let ev = [];
      if (trace) { cdp.on('Tracing.dataCollected', (d) => ev.push(...d.value)); await cdp.send('Tracing.start', { transferMode: 'ReportEvents', categories: 'devtools.timeline,disabled-by-default-devtools.timeline,toplevel,blink,cc' }); }
      const go = await run(24); const y = await page.evaluate(() => scrollY);
      if (trace) { const done = new Promise((r) => cdp.once('Tracing.tracingComplete', r)); await cdp.send('Tracing.end'); await done;
        const main = ev.find((q) => q.name === 'thread_name' && q.args.name === 'CrRendererMain' && ev.some((z) => z.pid === q.pid && z.tid === q.tid && z.name === 'FunctionCall')); const by = {};
        const own = ev.filter((q) => q.ph === 'X' && q.pid === main?.pid && q.tid === main?.tid).sort((p, q) => p.ts - q.ts || q.dur - p.dur), st = [];
        for (const q of own) { while (st.length && st.at(-1).ts + st.at(-1).dur <= q.ts) st.pop(); if (st.length) by[st.at(-1).name] -= q.dur; by[q.name] = (by[q.name] ?? 0) + q.dur; st.push(q); }
        console.log('TRACE ' + which + ' ' + v + ' | ' + Object.entries(by).sort((p, q) => q[1] - p[1]).slice(0, 22).map(([k, d]) => k + ' ' + (d / 1000).toFixed(0)).join(', ')); }
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      const row = (k, val) => put(which, v + ' | ' + k, val); row('idle', idle[0]); row('scroll', go[0]); row('script', go[1]); row('layout', go[2]); row('style', go[3]); row('lcp', lcp);
      if (n === 1) console.log('INFO ' + which + ' ' + v + ' y=' + y + ' ' + JSON.stringify(layers));
    } catch (e) { console.log('FAIL ' + which + ' ' + v + ' ' + String(e.message).slice(0, 200)); }
`;
fs.writeFileSync(new URL('./tmp-run.mjs', import.meta.url), s.slice(0, a) + body + s.slice(b));
