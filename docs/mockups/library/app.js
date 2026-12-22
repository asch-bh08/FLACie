const s = (d, f) => `<svg viewBox="0 0 24 24" ${f ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round"'} aria-hidden="true">${d}</svg>`;
const I = { home: s('<path d="M4 10.500L12 4l8 6.500V20h-5v-6H9v6H4z"/>'), search: s('<circle cx="11" cy="11" r="6.500"/><path d="M16 16l4.500 4.500"/>'), lib: s('<path d="M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01"/>'), dev: s('<rect x="6" y="3" width="12" height="18" rx="2.500"/><circle cx="12" cy="14" r="3"/><path d="M12 7h.01"/>'), set: s('<circle cx="12" cy="12" r="3.200"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M18.400 5.600l-2.100 2.100M7.700 16.300l-2.100 2.100"/>'),
  radio: s('<rect x="3" y="9" width="18" height="11" rx="2.500"/><circle cx="8.500" cy="14.500" r="2.300"/><path d="M14 13h4M14 16.500h4M6 9l11-5"/>'), jam: s('<circle cx="9" cy="8" r="3.500"/><path d="M3 20c0-4 2.500-6 6-6s6 2 6 6M16 5a3.500 3.500 0 0 1 0 6.500M17.500 14.500c2.300.7 3.500 2.700 3.500 5.500"/>'), imp: s('<path d="M12 4v11M7.500 10.500L12 15l4.500-4.500M5 20h14"/>'), car: s('<path d="M4 17v-5l2-5h12l2 5v5zM4 12h16M7 17v2M17 17v2"/>'), test: s('<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4" height="6" rx="1.500"/><rect x="17" y="14" width="4" height="6" rx="1.500"/>'),
  menu: s('<path d="M4 6h16M4 12h16M4 18h16"/>'), back: s('<path d="M15 5l-7 7 7 7"/>'), play: s('<path d="M7 4.200v15.600L20 12z"/>', 1), pause: s('<rect x="5" y="4" width="5" height="16" rx="1.200"/><rect x="14" y="4" width="5" height="16" rx="1.200"/>', 1), heart: s('<path d="M12 20S4 15 4 9.300A4.300 4.300 0 0 1 12 7a4.300 4.300 0 0 1 8 2.300C20 15 12 20 12 20z"/>'), plus: s('<path d="M12 5v14M5 12h14"/>'), shuf: s('<path d="M3 7h3.500c5 0 6 10 11 10H21M3 17h3.500c1.800 0 3-1.300 4-3M14 9.800c1-1.700 2-2.800 3.500-2.800H21M18.500 4.500L21 7l-2.500 2.500M18.500 14.500L21 17l-2.500 2.500"/>'), down: s('<path d="M5 9l7 7 7-7"/>'), retro: s('<rect x="6" y="2.500" width="12" height="19" rx="3"/><path d="M9 6h6v4H9z"/><circle cx="12" cy="15.500" r="2.800"/>') };
// Made-up music. A = albums (cover number = place in the list), R = artists, L = playlists: [name, songs, how its cover is made, from]
const R = ['Otis Vane', 'Ines Marlow', 'Cobalt Youth', 'Low Tide Club', 'Saint Lumen', 'Juno Falls', 'Hollow Pines', 'Velvet Static'];
const A = [['Last Ferry', 3], ['Primary School', 2], ['Fog Signal', 6], ['Pulse Count', 7], ['Red Garden', 1], ['Lit Windows', 5], ['Soft Wires', 2], ['Clay Rooms', 0], ['Small Orbits', 4], ['Undergrowth', 6], ['After the Encore', 7], ['Peel', 3], ['Estate Songs', 2], ['Wide Awake', 5], ['Ribbon Road', 4], ['Night Walker', 0], ['No. 7', 1], ['Bullseye', 7], ['Harbour Waves', 3], ['Marta Quill', 1]];
const L = [['Kitchen Disco', 64, [11, 4, 14, 6]], ['Night Bus Home', 41, 5], ['Rain on Glass', 28, [2, 15, 10, 9]], ['Everything Otis', 37, 'p0'], ['Sunday Slow', 52, 7], ['Run Five K', 33, [17, 6, 3, 12]], ['Long Drive South', 88, 0], ['Mira’s Picks', 19, [13, 18, 1, 16], 'Mira'], ['Focus Room', 45, 8], ['Garage Years', 71, [12, 5, 10, 17]], ['Juno Live', 16, 'p5'], ['Sea Songs', 24, 18]];
const T = ['Slow Harbour', 'Glass Elevator', 'Tin Roof', 'Paper Moon Lane', 'Half the Sky', 'Copper Wire', 'Seventh Floor', 'Good Morning, Static', 'Leave the Light', 'Two Coins', 'Northbound', 'Salt', 'Orchard Street', 'Echo Park Run', 'Lanterns', 'Blue Hour'].map((t, i) => { const a = (i * 7 + 3) % 20; return [t, R[A[a][1]], a, `${3 + i % 4}:${String(11 + i * 17 % 48).padStart(2, '0')}`]; });
const G = [['House', '#e2532f', 14], ['Ambient', '#2d7f86', 2], ['Indie', '#c98a1b', 16], ['Jazz', '#1f3f7a', 1], ['Soul', '#8f3f2c', 7], ['Drum and bass', '#5f4bb6', 10]];
const S = [['Harbour FM', '91.4', 'Playing Low Tide Club'], ['Night Owl', '98.2', 'Late soul, no talking'], ['Pulse City', '102.6', 'House all day'], ['Kite Radio', '106.1', 'New bands']];
const bgi = (u) => `style='background-image:${u}'`;
const cv = (i, c = '') => `<i class="cv k${i} ${c}"></i>`, face = (i, c = '') => `<i class="cv face q${i} ${c}"></i>`;
const plc = (k, c = '') => Array.isArray(k) ? `<i class="mix ${c}">${k.map((x) => cv(x)).join('')}</i>` : String(k)[0] === 'p' ? `<i class="solo ${c} w${k[1]}">${face(k[1])}</i>` : cv(k, c);
const plName = (p) => `<span class="tx"><b>${p[0]}</b><small>${p[3] ? 'From ' + p[3] + ', ' : ''}${p[1]} songs</small></span>`;
const PL = (i, c = '') => `<button class="pl ${c}" data-go="pl:${i}">${plc(L[i][2])}${plName(L[i])}</button>`;
const AL = (i, c = '') => `<button class="al ${c}" data-go="al:${i}"><span class="sleeve"><u></u>${cv(i)}</span><span class="tx"><b>${A[i][0]}</b><small>${R[A[i][1]]}</small></span></button>`;
const AR = (i) => `<button class="ar" data-go="ar:${i}">${face(i)}<b>${R[i]}</b></button>`;
const ROW = (i, n) => `<button class="row" data-play="${i}">${n ? `<em class="no">${n}</em>` : cv(T[i][2])}<span class="tx"><b>${T[i][0]}</b><small>${T[i][1]}</small></span><em>${T[i][3]}</em></button>`;
const GN = (g, i) => `<button class="gn" data-go="gn:${i}" style="--g:${g[1]}">${cv(g[2])}<b>${g[0]}</b></button>`;
const range = (n, f = (i) => i) => Array.from({ length: n }, (_, i) => i).map(f).join('');
const NEW = '<button class="pl mk" data-go="new"><i class="cv add">' + I.plus + '</i><span class="tx"><b>New playlist</b><small>Pick songs or start empty</small></span></button>';
const newBtn = '<button class="btn" data-go="new">' + I.plus + 'New playlist</button>';
const h = (t, more = '') => `<div class="sh"><h2>${t}</h2>${more}</div>`;
const foot = '<button class="foot" data-go="retro">' + I.retro + '<span>Retro players: a classic iPod, a boombox, a desk</span></button>';
const likedArt = '<i class="liked">' + [11, 0, 4, 9, 13, 14, 7, 10, 18].map((x) => cv(x)).join('') + '<s>' + I.heart + '</s></i>';
// an empty library: soft blank sleeves, one clear thing to do. "xtra" is only there without the side menu
const blank = (n, c = '') => range(n, (i) => `<i class="blank b${i % 6} ${c}"></i>`);
const emptyTalk = (t = 'Your music goes here') => `<div class="talk"><h2>${t}</h2><p>Bring in a playlist link or your own files, and the covers fill this page.</p><div class="bts"><button class="btn main xtra" data-go="import">${I.imp}Import music</button>${newBtn}</div><p class="menuonly">Import music is in the menu on the left.</p></div>`;
const V = {}; // each version: draw(el state) -> html; filled in by v.js
const PAGES = {
  radio: () => `<h1>Radio</h1><h2>On air now</h2>${S.map((x, i) => `<button class="row" data-air="${i}"><em class="fq">${x[1]}</em><span class="tx"><b>${x[0]}</b><small>${x[2]}</small></span></button>`).join('')}<h2>Endless, from your own songs</h2><div class="ars">${range(4, AR)}</div>`,
  import: () => `<h1>Import music</h1><p>Paste a playlist link, or choose files on this device.</p><div class="field">Paste a link here</div><button class="btn">${I.imp}Choose files</button>`,
  retro: () => '<h1>Retro players</h1><p>Opens the same page as now.</p>', new: () => '<h1>New playlist</h1><div class="field">Give it a name</div><p>Then tick songs in any list, and its cover makes itself from them.</p>',
  liked: () => list('Liked songs', '312 songs', likedArt), recent: () => list('Played lately', 'Newest first', plc([3, 11, 5, 13])), songs: () => list('All songs', '4,218 songs', plc([1, 9, 17, 6])),
  playlists: () => `<h1>Playlists</h1><div class="grid">${range(12, (i) => PL(i))}</div>`, albums: () => `<h1>Albums</h1><div class="grid als">${range(20, (i) => AL(i))}</div>`, artists: () => `<h1>Artists</h1><div class="grid ars">${range(8, AR)}</div>`,
  pl: (i) => list(L[i][0], `${L[i][3] ? 'From ' + L[i][3] + ', ' : ''}${L[i][1]} songs`, plc(L[i][2]), i), al: (i) => list(A[i][0], R[A[i][1]], cv(i), i), ar: (i) => list(R[i], '3 albums', face(i), i), gn: (i) => list(G[i][0], 'Songs you have', cv(G[i][2]), i),
};
const pick = (seed, n) => Array.from({ length: n }, (_, i) => (seed * 5 + i * 3 + (i >> 4)) % 16).filter((x, i, a) => a.indexOf(x) === i);
const list = (t, m, art, i = 0) => `<div class="lh">${art}<div><h1>${t}</h1><p>${m}</p><div class="bts"><button class="btn main" data-play="${pick(+i, 1)[0]}">${I.play}Play</button><button class="btn" data-shuf>${I.shuf}Shuffle</button></div></div></div>${pick(+i, 12).map((x) => ROW(x)).join('')}`;
const tabs = [['home', 'Home'], ['search', 'Search'], ['lib', 'Library'], ['dev', 'Devices'], ['set', 'Settings']], more = [['radio', 'Radio', 'radio'], ['jam', 'Jam'], ['imp', 'Import music', 'import'], ['car', 'Car mode'], ['test', 'Audio test']];
function mount(el, pc) {
  const v = V[K]; let empty = false, st = {}, page = null, playing = false;
  el.innerHTML = (pc ? `<header class="top"><button class="ib" data-menu aria-label="Menu">${I.menu}</button><span class="logo">FLAC<i>ie</i></span><b class="ttl">Your <i>library</i></b><span class="find">${I.search}Search songs, albums, artists</span><span class="me">T</span></header><nav class="rail">${tabs.map(([k, n]) => `<button class="${k === 'lib' ? 'on' : ''}" ${k === 'lib' ? 'data-home' : ''}>${I[k]}${n}</button>`).join('')}<small>More</small>${more.map(([k, n, g]) => `<button ${g ? `data-go="${g}"` : ''}>${I[k]}${n}</button>`).join('')}</nav>` : `<header class="top"><span class="pill">FLACIE</span><b class="ttl">Your <i>library</i></b><span class="me">T</span></header>`)
    + `<main class="sc" tabindex="-1"></main><div class="now"><i class="cv k3"></i><span class="tx"><b>Slow Harbour</b><small>Low Tide Club</small></span><button class="pp" aria-label="Play">${I.play}</button></div>` + (pc ? '' : `<div class="tabs">${tabs.map(([k, n]) => `<button class="${k === 'lib' ? 'on' : ''}" ${k === 'lib' ? 'data-home' : ''}>${I[k]}${n}</button>`).join('')}</div>`);
  if (pc) el.classList.add('menu');
  const sc = el.querySelector('main'), q = (x) => el.querySelector(x);
  const bar = (t, a, c) => { q('.now b').textContent = t; q('.now small').textContent = a; q('.now .cv').className = 'cv ' + c; playing = true; q('.pp').innerHTML = I.pause; };
  const draw = (keep) => { const y = sc.scrollTop; sc.className = 'sc v' + K + (page ? ' sub' : '') + (empty ? ' mt' : ''); if (page) { const [p, i] = page.split(':'); sc.innerHTML = `<button class="backb" data-home>${I.back}Library</button>` + PAGES[p](i); } else { sc.innerHTML = (empty ? v.empty : v.draw)(st) + foot; v.after?.(sc, st); } sc.scrollTop = keep ? y : 0; };
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if ('menu' in d) el.classList.toggle('menu');
    else if ('home' in d) { page = null; draw(); }
    else if (d.go) { page = d.go; draw(); }
    else if (d.set) { const [k, x] = d.set.split('='); st[k] = d.flip && st[k] === x ? '' : x; draw(true); }
    else if (d.play) { const t = T[d.play]; bar(t[0], t[1], 'k' + t[2]); el.querySelectorAll('.row').forEach((r) => r.classList.toggle('on', r.dataset.play === d.play)); }
    else if (d.air) { const x = S[d.air]; bar(x[0], x[2], 'k' + [18, 15, 14, 16][d.air]); }
    else if ('shuf' in d) { const t = T[Math.floor(Math.random() * 16)]; bar(t[0], t[1], 'k' + t[2]); }
    else if (b.className === 'pp') { playing = !playing; b.innerHTML = playing ? I.pause : I.play; }
  });
  draw(); return { empty: (x) => { empty = x; page = null; st = {}; draw(); } };
}
