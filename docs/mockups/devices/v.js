// Devices in the look of Home and the Library (23 Dec, 4d0). Everything the page does today is in every version.
Object.assign(I, { phone: s('<rect x="7" y="3" width="10" height="18" rx="2.500"/><path d="M11 18h2"/>'), pcm: s('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>'), web: s('<circle cx="12" cy="12" r="8.500"/><path d="M3.500 12h17M12 3.500c3 3 3 14 0 17M12 3.500c-3 3-3 14 0 17"/>'), tab: s('<rect x="4" y="4" width="16" height="16" rx="2.500"/><path d="M11 17h2"/>'), prev: s('<path d="M19 5v14L8 12zM5 5h2v14H5z"/>', 1), next: s('<path d="M5 5v14l11-7zM17 5h2v14h-2z"/>', 1), send: s('<path d="M4 12h13M12 6l6 6-6 6"/>') });
const DV = (st, mt) => { // [name, icon, state, song, at, of, seen]
  const d = [{ n: 'This phone', i: 'phone', self: 1, st: 'Idle' }, { n: 'Living room PC', i: 'pcm', st: 'Playing', t: 0, at: '1:24', p: 38 }, { n: 'Kitchen tablet', i: 'tab', st: 'Paused', t: 5, at: '2:07', p: 61 }, { n: 'Work browser', i: 'web', st: 'Idle' }, { n: 'Old phone', i: 'phone', st: 'Off', t: 9, at: '3:02', p: 80, seen: '3 h ago' }];
  if (mt) return d.slice(0, 1);
  if (st.stop) d[1].st = 'Paused';
  if (st.here) { const x = d[st.here]; Object.assign(d[0], { st: 'Playing', t: x.t, at: x.at, p: x.p }); if (x.st === 'Playing') x.st = 'Paused'; }
  return d;
};
const ser = (t) => { const w = t.split(' '), l = w.pop(); return `${w.join(' ')} <i>${l}</i>`; };
const say = (d) => d.st === 'Off' ? `Off, seen ${d.seen}` : d.st;
const dot = (d) => `<u class="dot ${d.st.toLowerCase()}"></u>`;
const main1 = (d, k) => d.self ? '' : d.st === 'Off' ? `<button class="btn main" data-set="here=${k}">${I.play}Carry on here</button>` : d.t != null ? `<button class="btn main" data-set="here=${k}">${I.play}Play here</button>` : '';
const sendTo = (st, d) => st.here && !d.self && d.st !== 'Off' ? `<button class="btn">${I.send}Send this phone’s song</button>` : '';
const remote = (d) => d.self || d.t == null || d.st === 'Off' ? '' : `<div class="rem" role="group" aria-label="Remote for ${d.n}"><button class="round" aria-label="Previous">${I.prev}</button><button class="round" ${d.n === 'Living room PC' ? 'data-set="stop=1" data-flip="1"' : ''} aria-label="Play or pause">${d.st === 'Playing' ? I.pause : I.play}</button><button class="round" aria-label="Next">${I.next}</button></div>`;
const line = (d) => d.t == null ? '' : `<div class="ln"><i style="width:${d.p}%"></i></div><small class="tm">${d.st === 'Off' ? 'Left at ' : ''}${d.at} of ${T[d.t][3]}</small>`;
const art = (d) => d.t == null ? `<i class="cv nil">${I[d.i]}</i>` : cv(T[d.t][2]);
const W = [['Now', 1, 0, '1:24'], ['12 min', 2, 5, '2:07'], ['40 min', 0, 7, '0:48'], ['1 h', 1, 3, '3:15'], ['3 h', 4, 9, '3:02'], ['5 h', 0, 12, '1:59']];
const who = ['This phone', 'Living room PC', 'Kitchen tablet', 'Work browser', 'Old phone'];
const filt = (st) => `<div class="flt">${[['', 'All'], ['0', 'This phone'], ['1', 'Living room PC'], ['2', 'Kitchen tablet'], ['4', 'Old phone']].map(([k, n]) => `<button data-set="f=${k}" class="${(st.f || '') === k ? 'on' : ''}">${n}</button>`).join('')}</div>`;
const moments = (st) => W.filter((w) => !st.f || String(w[1]) === st.f);
const were = (st) => `<section class="were">${h('Where you <i>were</i>')}${filt(st)}${moments(st).map((w) => `<button class="row" data-play="${w[2]}">${cv(T[w[2]][2])}<span class="tx"><b>${T[w[2]][0]}</b><small>${who[w[1]]}, at ${w[3]}</small></span><em>${w[0]}</em></button>`).join('')}<button class="line">The whole last day</button></section>`;
const wereCovers = (st) => `<section class="were">${h('Where you <i>were</i>')}${filt(st)}<div class="mom">${moments(st).map((w) => `<button data-play="${w[2]}">${cv(T[w[2]][2])}<b>${T[w[2]][0]}</b><small>${w[0] === 'Now' ? 'Now' : w[0] + ' ago'}, ${who[w[1]]}</small></button>`).join('')}</div></section>`;
const tog = `<section class="tog">${h('Listen <i>together</i>')}<div class="two2"><button class="box">${I.jam}<span class="tx"><b>Jam</b><small>Everyone hears the same song</small></span></button><button class="box">${I.car}<span class="tx"><b>Car mode</b><small>Big buttons for the road</small></span></button></div></section>`;
const lone = () => `<div class="talk"><h2>Only this phone so <i>far</i></h2><p>Open FLACie on a computer, a tablet or another phone with this account, and it shows up here.</p></div>${tog}`;
const ROWD = (d, k, on) => `<button class="row dr ${on ? 'on' : ''}" data-set="sel=${k}">${art(d)}<span class="tx"><b>${d.n}</b><small>${dot(d)}${say(d)}${d.t != null ? ', ' + T[d.t][0] : ''}</small></span></button>`;
const cur = (st, D) => D[st.sel ?? (st.here ? 0 : 1)] || D[0], idx = (st, D) => D.indexOf(cur(st, D));
const who2 = (d) => `<p class="wh">${I[d.i]}<b>${d.n}</b>${dot(d)}${say(d)}</p>`;
const fade = (d) => d.t == null ? '' : `<div class="fade">${cv(T[d.t][2])}</div>`;
const words = (d, st, k) => `<h1>${d.t == null ? 'Nothing <i>playing</i>' : ser(T[d.t][0])}</h1><p>${d.t == null ? (d.self ? 'Play here on another device brings its song over.' : 'It is on, and ready for a song.') : T[d.t][1]}</p>${line(d)}<div class="bts">${main1(d, k)}${sendTo(st, d)}</div>${remote(d)}`;

// A: Home's top. One device at a time, its cover behind it; the others are a quiet list.
V.a = { draw: (st) => { const D = DV(st), d = cur(st, D), k = idx(st, D); return `${fade(d)}<div class="heroA">${art(d)}<div class="wd2">${who2(d)}${words(d, st, k)}</div></div><section class="oth">${h('Your <i>devices</i>')}${D.map((x, i) => ROWD(x, i, i === k)).join('')}</section>${were(st)}${tog}`; } };
// B: the Library's wall. Every device is a big cover; the one you tap opens under the wall's row.
V.b = { draw: (st) => { const D = DV(st), k = st.sel; const tile = (d, i) => `<button class="dv2 ${String(i) === String(k) ? 'on' : ''}" data-set="sel=${i}" data-flip="1">${art(d)}<span class="tx"><b>${d.n}</b><small>${dot(d)}${say(d)}</small></span></button>`; const o = D[k]; return `<div class="wallB">${D.map((d, i) => tile(d, i) + (o && (i === Math.min(D.length - 1, (k | 1))) ? `<div class="openB">${who2(o)}${words(o, st, +k)}</div>` : '')).join('')}</div>${wereCovers(st)}${tog}`; } };
// C: one calm list, every button on its row.
V.c = { draw: (st) => { const D = DV(st); return `<section class="listC">${D.map((d, i) => `<article class="${d.st === 'Playing' ? 'live' : ''}">${art(d)}<div class="tx"><b>${d.n}</b><small>${dot(d)}${say(d)}</small>${d.t != null ? `<span>${T[d.t][0]}, ${T[d.t][1]}</span>${line(d)}` : ''}</div>${main1(d, i) || sendTo(st, d) || remote(d) ? `<div class="bts">${main1(d, i)}${sendTo(st, d)}${remote(d)}</div>` : ''}</article>`).join('')}</section>${were(st)}${tog}`; } };
// D: Home's half circle, with devices for covers.
V.d = { draw: (st) => { const D = DV(st), d = cur(st, D), k = idx(st, D), r = D.map((x, i) => [x, i]).filter(([, i]) => i !== k); return `${fade(d)}<div class="arcD">${r.map(([x, i], n) => `<button class="s${n}" data-set="sel=${i}" aria-label="${x.n}, ${say(x)}">${art(x)}<small>${x.n}</small></button>`).join('')}<div class="mid">${art(d)}</div></div><div class="wdD">${who2(d)}${words(d, st, k)}</div>${wereCovers(st)}${tog}`; } };
for (const v of Object.values(V)) v.empty = lone;
