// node m.mjs --size desktop --page /songs --reps 2 --variants v.json [--trace name] [--pub dir] [--www dir]
import { spawn } from 'node:child_process'; import { createRequire } from 'node:module'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const arg=(n,d)=>{const i=process.argv.indexOf('--'+n);return i>0?process.argv[i+1]:d};
const R=path.resolve('ipodsync'), PUB=path.resolve(arg('pub'));
const { chromium }=createRequire(R+'/tests/web-smoke/package.json')('@playwright/test');
const MP=18297,WP=15391,MOCK=`http://127.0.0.1:${MP}`,WEB=`http://127.0.0.1:${WP}`,sleep=ms=>new Promise(r=>setTimeout(r,ms));
const kids=[];process.on('exit',()=>kids.forEach(k=>{try{k.kill('SIGKILL')}catch{}}));
const guard=setTimeout(()=>{console.log('too long');process.exit(1)},+arg('max',170)*1000);
const up=async u=>{for(let i=0;i<600;i++){try{if((await fetch(u)).ok)return}catch{}await sleep(100)}throw Error('not up '+u)};
const data=fs.mkdtempSync(path.join(os.tmpdir(),'a1l-'));
const med=a=>{const s=a.slice().sort((x,y)=>x-y);return s[s.length>>1]};
kids.push(spawn('node',[R+'/tools/loadtest/mock.mjs','--port',MP,'--host','127.0.0.1','--items',13000,'--latency','15','--played','60','--wavsec','180'].map(String),{stdio:'ignore'}));
await up(MOCK+'/System/Info/Public');
kids.push(spawn('dotnet',['FLACie.Server.dll'],{cwd:PUB,stdio:'ignore',windowsHide:true,env:{...process.env,ASPNETCORE_URLS:WEB,ASPNETCORE_ENVIRONMENT:'Production',FLACIE_JELLYFIN_URL:MOCK,FLACIE_JELLYFIN_INTERNAL_URL:MOCK,FLACIE_DATA:data,FLACIE_WEB_PLAYLISTS:'off',FLACIE_RADIO_DIRECTORY:MOCK+'/__radio',FLACIE_CATALOG_REDIRECT:'http://127.0.0.1:18197',FLACIE_WHISPER_URL:'http://127.0.0.1:18198',FLACIE_DOWNLOADS:'off',FLACIE_RATE_SCALE:'50',FLACIE_CACHE_MIN_FREE_MB:'1',FLACIE_CACHE_MIN_FREE_PERCENT:'0'}}));
await up(WEB+'/healthz');
const browser=await chromium.launch({args:['--autoplay-policy=no-user-gesture-required']});
const phone=arg('size','desktop')==='phone',ctx=await browser.newContext(phone?{viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2}:{viewport:{width:1440,height:900}});
let V=JSON.parse(fs.readFileSync(arg('variants','v.json'),'utf8')); const pick=arg('pick'); if(pick){const p=pick.split(',');V=V.filter(v=>p.includes(v.name))}
let cur=V[0]; const page=await ctx.newPage(),cdp=await ctx.newCDPSession(page);await cdp.send('Performance.enable');
// js files taken from the worktree when the variant says so; "js" edits: [file, from, to]
await page.route(/\/[a-z.-]+\.[a-z0-9]+\.js(\?|$)|\/(flacie|motion|moves)\.js/,async r=>{const f=/\/(flacie|motion|moves)\b[^/]*\.js/.exec(r.request().url())?.[1];if(!f||!(cur.js||cur.wtjs))return r.continue();let s=fs.readFileSync((cur.wtjs?R+'/src/FLACie.Server/wwwroot/':PUB+'/wwwroot/')+f+'.js','utf8');for(const [n,a,b] of cur.js??[])if(n===f){if(!s.includes(a))console.log('NOT FOUND',a.slice(0,60));s=s.replaceAll(a,b)}return r.fulfill({body:s,contentType:'text/javascript'})});
await page.goto(WEB+'/login');await page.locator('#jf-form summary').click();await page.locator('#user').fill('tester');await page.locator('#password').fill('pw');
await page.locator('#jf-form button[type="submit"]').click();await page.waitForURL(u=>!u.pathname.startsWith('/login'));await sleep(6000);
const met=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
const url=arg('page','songs'),res={};
const run=async(v,trace)=>{cur=v;await cdp.send('Emulation.setCPUThrottlingRate',{rate:1});await page.goto(WEB+'/'+url,{waitUntil:'load'});
 if(v.css)await page.addStyleTag({content:v.css}); if(v.drop){const n=await page.evaluate(re=>{const r=new RegExp(re);let n=0;const w=b=>{for(let i=b.cssRules.length-1;i>=0;i--){const x=b.cssRules[i];if(x.selectorText&&r.test(x.selectorText)){b.deleteRule(i);n++}else if(x.cssRules&&x.cssRules.length)w(x)}};for(const s of document.styleSheets)try{w(s)}catch{}return n},v.drop);if(!v.said){v.said=1;console.log(v.name,'dropped',n)}}
 if(v.run)await page.evaluate(v.run);
 await sleep(2200);await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
 if(trace)await browser.startTracing(page,{categories:['devtools.timeline','disabled-by-default-devtools.timeline','disabled-by-default-blink.debug','toplevel','cc','disabled-by-default-v8.cpu_profiler',...(arg('inval')?['disabled-by-default-devtools.timeline.invalidationTracking']:[])].filter(c=>!arg('light')||!(arg('light')==='2'?/blink.debug|^cc$/:/blink.debug|cpu_prof|^cc$/).test(c))});
 if(arg('anims'))console.log(url,JSON.stringify(await page.evaluate(()=>window.__an),null,0).replaceAll(',"','\n"'));
 const a=await met();
 const f=await page.evaluate(()=>new Promise(ok=>{let last=performance.now(),slow=0,all=0;const end=last+2000;const go=t=>{const d=t-last;last=t;all++;if(d>50)slow++;scrollBy(0,24);t<end?requestAnimationFrame(go):ok([slow/all*100,all,scrollY,document.getElementsByTagName('*').length])};requestAnimationFrame(go)}));
 const b=await met();let ev;if(trace)ev=JSON.parse((await browser.stopTracing()).toString()).traceEvents;await cdp.send('Emulation.setCPUThrottlingRate',{rate:1});
 const p=k=>(b[k]-a[k])/2*100;return{r:[p('TaskDuration'),f[0],p('RecalcStyleDuration'),p('LayoutDuration'),p('ScriptDuration'),f[1],b.RecalcStyleCount-a.RecalcStyleCount,f[2],f[3],(b.TaskDuration-a.TaskDuration)*1e4/f[1]],ev}};
if(arg('trace')){for(const v of V){const{r,ev}=await run(v,true);console.log(v.name,r.map(x=>Math.round(x)).join(' '));
 const mainE=ev.filter(e=>e.name==='UpdateLayoutTree'&&e.ph==='X');const cnt={};for(const e of mainE)cnt[e.pid+'/'+e.tid]=(cnt[e.pid+'/'+e.tid]??0)+1;const[pid,tid]=Object.entries(cnt).sort((a,b)=>b[1]-a[1])[0][0].split('/').map(Number);
 const X=ev.filter(e=>e.ph==='X'&&e.pid===pid&&e.tid===tid&&e.dur!=null).sort((a,b)=>a.ts-b.ts||b.dur-a.dur);const self=new Map(),st=[];const add=(e,d)=>{const n=e.name+(e.name==='FunctionCall'?' '+(e.args.data?.functionName||'')+' '+String(e.args.data?.url).split('/').pop().slice(0,16)+':'+(e.args.data?.lineNumber??''):e.name==='TimerFire'?'':'');const v=self.get(n)??[0,0];v[0]+=d;self.set(n,v)};
 for(const e of X){while(st.length&&st.at(-1).ts+st.at(-1).dur<=e.ts)st.pop();if(st.length)add(st.at(-1),-e.dur);add(e,e.dur);const n=e.name;st.push(e)}
 for(const[k,v]of[...self].sort((a,b)=>b[1][0]-a[1][0]).slice(0,32))console.log(`  ${(v[0]/1000).toFixed(0).padStart(6)} ms  ${k}`);
 {const h={};for(const e of mainE){const k=e.args?.elementCount??0,b=k<3?'0-2':k<20?'3-19':k<100?'20-99':'100+';h[b]??=[0,0];h[b][0]++;h[b][1]+=e.dur/1000}console.log('  passes by elements',JSON.stringify(h));const iv={};for(const e of ev)if(/Invalidat|ScheduleStyle/.test(e.name)&&e.pid===pid){const d=e.args.data??{};const k=e.name+' | '+(d.reason??'')+' | '+(d.extraData??'')+' | '+(d.nodeName??'').replace(/id=.*?(?= class|$)/,'').slice(0,60);iv[k]=(iv[k]??0)+1}for(const[k,n]of Object.entries(iv).sort((a,b)=>b[1]-a[1]).slice(0,30))console.log('   inval',n,k)}console.log('  style passes',mainE.length,'elements',mainE.reduce((n,e)=>n+(e.args?.elementCount??0),0),'ms',Math.round(mainE.reduce((n,e)=>n+e.dur,0)/1000));
 const sum=new Map();for(const e of ev)for(const x of e.args?.selector_stats?.selector_timings??[]){const s=sum.get(x.selector)??{us:0,n:0,m:0};s.us+=x['elapsed (us)']??0;s.n+=x.match_attempts??0;s.m+=x.match_count??0;sum.set(x.selector,s)}
 for(const[k,s]of[...sum].sort((a,b)=>b[1].us-a[1].us).slice(0,+arg('sel',14)))console.log(`   ${(s.us/1000).toFixed(1).padStart(7)} ms ${s.n} tried ${s.m} hit ${k.slice(0,190)}`);
 // cpu profile self time
 const nodes=new Map(),tm=new Map();for(const e of ev)if(e.name==='ProfileChunk'&&e.pid===pid){const c=e.args.data.cpuProfile;for(const n of c?.nodes??[])nodes.set(n.id,n);(c?.samples??[]).forEach((id,i)=>tm.set(id,(tm.get(id)??0)+(e.args.data.timeDeltas[i]??0)))}
 const inc=new Map(),selfT=new Map();for(const[id,t]of tm){let n=nodes.get(id);const nm=n=>n.callFrame.functionName+' '+String(n.callFrame.url??'').split('/').pop().slice(0,14)+':'+(n.callFrame.lineNumber+1);if(!n)continue;selfT.set(nm(n),(selfT.get(nm(n))??0)+t);const seen=new Set();while(n){const k=nm(n);if(!seen.has(k)&&n.callFrame.url){seen.add(k);inc.set(k,(inc.get(k)??0)+t)}n=nodes.get(n.parent)}}
 console.log('  JS inclusive: '+[...inc].sort((a,b)=>b[1]-a[1]).slice(0,28).map(([k,t])=>k+' '+(t/1000).toFixed(0)).join(' | '));
 console.log('  JS self: '+[...selfT].sort((a,b)=>b[1]-a[1]).slice(0,14).map(([k,t])=>k+' '+(t/1000).toFixed(0)).join(' | '));
}}else{for(let i=0;i<+arg('reps',2);i++)for(const v of(i%2?[...V].reverse():V))(res[v.name]??=[]).push((await run(v)).r);
console.log(`${arg('size','desktop')} ${url}`.padEnd(26)+'busy  late style layout script frames passes scrollY nodes  .1ms/frame');
for(const v of V){const a=res[v.name];console.log(v.name.padEnd(26)+a[0].map((_,i)=>med(a.map(x=>x[i])).toFixed(i<2?1:0).padStart(6)).join(' ')+'   busy each: '+a.map(x=>x[0].toFixed(0)).join(','))}}
clearTimeout(guard);await browser.close();kids.forEach(k=>k.kill('SIGKILL'));await sleep(600);try{fs.rmSync(data,{recursive:true,force:true})}catch{}process.exit(0);
