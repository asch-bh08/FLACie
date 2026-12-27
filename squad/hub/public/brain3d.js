// The Brain in real 3D: the accounts at work, or the notes and their links, inside the shape of a real brain.
// mountBrain(host, api) -> { update(), setMode('agents' | 'notes'), select(id), unmount() }. Throws when there is no WebGL.
// Drawing: three.js. Placing the dots: d3-force-3d. The brain: FreeSurfer's fsaverage5 surface (vendor/README.md).
import {
  BufferAttribute, BufferGeometry, CanvasTexture, CustomBlending, DoubleSide, EffectComposer, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry, LinearSRGBColorSpace, Mesh, OneFactor, OneMinusSrcAlphaFactor,
  OrbitControls, PerspectiveCamera, PlaneGeometry, Points, RenderPass, Scene, ShaderMaterial, UnrealBloomPass, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget, forceCollide, forceLink, forceManyBody, forceSimulation,
} from './vendor/three-force.min.js';
import { atLimit } from './ui.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t, mix3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const len = (v) => Math.hypot(v[0], v[1], v[2]), unit = (v) => { const l = len(v) || 1; return v.map((x) => x / l); };
const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
const seeded = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255), WHITE = [1, 1, 1];

// ---------- pictures: the same strokes on the dots, in the legend and in the lists (24 x 24)
const ICONS = {
  shield: 'M12 3 20 6V11.500Q20 18 12 21 4 18 4 11.500V6Z', pencil: 'M4 20 5 15.500 15.500 5 19 8.500 8.500 19Z M13.500 7 17 10.500', swap: 'M4 8.500H19M15 4.500 19 8.500 15 12.500M20 15.500H5M9 11.500 5 15.500 9 19.500', plan: 'M4 6 5.500 7.500 8.500 4.500M4 13 5.500 14.500 8.500 11.500M12 6H20M12 13H20M5 20H20',
  people: 'M9 11A3.500 3.500 0 1 0 8.990 11M3 20Q3 14.500 9 14.500 15 14.500 15 20M16 4.500A3.300 3.300 0 0 1 16 11M17.500 14.800Q21 15.800 21 20', page: 'M6 3H14L19 8V21H6ZM14 3V8H19M9 13H16M9 17H14', folder: 'M3 19V5H9.500L12 8H21V19Z',
  spark: 'M12 3 14 10 21 12 14 14 12 21 10 14 3 12 10 10Z', target: 'M12 4A8 8 0 1 0 12.010 4M12 9A3 3 0 1 0 12.010 9', say: 'M4 5H20V16H11L6.500 20V16H4Z', read: 'M2 12Q7 5.500 12 5.500 17 5.500 22 12 17 18.500 12 18.500 7 18.500 2 12M12 9.300A2.700 2.700 0 1 0 12.010 9.300', edit: 'M4 20 5 15.500 15.500 5 19 8.500 8.500 19Z M13.500 7 17 10.500',
  run: 'M4 6 10 12 4 18M12 18H20', web: 'M12 3A9 9 0 1 0 12.010 3M3 12H21M12 3Q7 8 7 12 7 16 12 21 17 16 17 12 17 8 12 3', done: 'M4 12.500 9.500 18 20 6.500', star: 'M12 3 14.700 9 21 9.700 16.300 14 17.600 20.500 12 17.200 6.400 20.500 7.700 14 3 9.700 9.300 9Z',
  hex: 'M12 2.500 20.500 7.200V16.800L12 21.500 3.500 16.800V7.200Z', circle: 'M12 4A8 8 0 1 0 12.010 4', diamond: 'M12 3 21 12 12 21 3 12Z', search: 'M10.500 4A6.500 6.500 0 1 0 10.510 4M15.500 15.500 20.500 20.500', close: 'M5 5 19 19M19 5 5 19', whole: 'M4 9V4H9M15 4H20V9M20 15V20H15M9 20H4V15', open: 'M13 4H20V11M20 4 11 13M18 14V20H4V6H10', link: 'M10 14 14 10M8 11 5.500 13.500A3.500 3.500 0 0 0 10.500 18.500L13 16M11 8 13.500 5.500A3.500 3.500 0 0 1 18.500 10.500L16 13', tree: 'M12 4V9M12 9 5 15M12 9V15M12 9 19 15M12 2.500A1.500 1.500 0 1 0 12.010 2.500M5 15.500A2 2 0 1 0 5.010 15.500M12 15.500A2 2 0 1 0 12.010 15.500M19 15.500A2 2 0 1 0 19.010 15.500', send: 'M4 12 20 4 15 20 11.500 13Z',
};
const GLYPH = Object.fromEntries(Object.keys(ICONS).slice(0, 16).map((k, i) => [k, i + 1])), LETTERS = 20; // cells of the picture sheet: 0 empty, 1-16 icons, 20-31 the accounts' own letters
const SVG = 'http://www.w3.org/2000/svg';
const svg = (n, p = {}, ...kids) => { const e = document.createElementNS(SVG, n); for (const [k, v] of Object.entries(p)) e.setAttribute(k, v); e.append(...kids); return e; };
const icon = (k) => svg('svg', { viewBox: '0 0 24 24', class: 'b3-ic', 'aria-hidden': 'true' }, svg('path', { d: ICONS[k] }));
const el = (n, p = {}, ...kids) => { const e = document.createElement(n); for (const [k, v] of Object.entries(p)) { if (k === 'c') e.style.setProperty('--c', v); else if (k in e) e[k] = v; else e.setAttribute(k, v); } e.append(...kids.filter((x) => x !== null && x !== undefined && x !== false && x !== '')); return e; };

// ---------- what things are, in words
const KINDS = [
  { name: 'Rules', icon: 'shield', colour: '#ff7d8e', what: 'How we work', at: [0.35, 0.95, 0.35], is: (p) => /^(CLAUDE|docs\/RULES)/i.test(p) }, { name: 'My notes', icon: 'pencil', colour: '#5aa9ff', what: 'Notes written in the Hub', at: [0.75, 0.5, 0.75], is: (p) => p.startsWith('docs/private/notes/') },
  { name: 'Handoffs', icon: 'swap', colour: '#ff9a5c', what: 'Where a session stopped', at: [0.35, 0.5, -0.9], is: (p) => /handoff/i.test(p) }, { name: 'Plans', icon: 'plan', colour: '#b691ff', what: 'Plans, prompts and lists', at: [0.3, 0.35, 1], is: (p) => /plan|prompt|queue|board/i.test(p) && p.startsWith('docs/') },
  { name: 'Squad', icon: 'people', colour: '#ffd15c', what: 'The accounts and their tools', at: [0.8, -0.35, 0.45], is: (p) => /^squad\/|^docs\/waves\//.test(p) }, { name: 'Notes', icon: 'page', colour: '#4fd8c4', what: 'Everything else', at: [0.4, -0.25, -0.8], is: () => true },
];
const MORE = ['#8be36b', '#f48fd6', '#6fd3ff', '#e0c9a0'], PLACES = [[-0.7, 0.4, 0.5], [-0.7, 0.3, -0.5], [-0.7, -0.4, 0.3], [0.8, 0.25, -0.1]];
const COLOURS = ['#4fd8ff', '#ff9a5c', '#b691ff', '#5fe39a', '#ff86b5', '#ffd15c', '#7fa4ff', '#e2f06a'];
const SEATS = [[0.5, 0.5, 0.85], [0.45, 0.62, -0.72], [0.85, -0.5, 0.42], [0.45, -0.1, -1], [0.45, 1, 0.12], [0.5, -0.75, -0.75], [0.4, -0.05, 1], [0.9, 0.12, -0.2]];
const STATES = { working: ['Working', '#4ee0a1'], idle: ['Free', '#8fc7ff'], limit: ['At its limit', '#ffc857'], stopped: ['Stopped', '#8b95a5'], error: ['Problem', '#ff6b78'], 'signed-out': ['Signed out', '#8b95a5'], offline: ['PC offline', '#8b95a5'] };
const ENERGY = { working: 1, idle: 0.55, error: 0.6, limit: 0.34, stopped: 0.16, 'signed-out': 0.12, offline: 0.1 };
const STEPS = { say: 'Says', read: 'Reads', edit: 'Edits', run: 'Runs', web: 'Web', done: 'Finished' };
const stateOf = (a) => (a.offline ? 'offline' : STATES[a.state] ? a.state : 'idle');
const nameOf = (label) => { const s = String(label ?? '').replace(/[\s(:,-]*[^\s()<>]+@[^\s()<>]+\)?/, '').trim(); return s || 'Account'; };
const letter = (name) => (/\d+/.exec(name)?.[0] ?? name[0] ?? '?').slice(0, 2).toUpperCase();
// Shorter without dots at the end: it stops where a part of the sentence ends, else after a whole word.
const brief = (t, n) => {
  t = String(t ?? '').replace(/\s+/g, ' ').trim(); if (t.length <= n) return t; const c = t.slice(0, n + 1), at = Math.max(...['. ', '; ', ': ', ', ', ' (', ' - ', ' because ', ' so ', ' and ', ' which ', ' then '].map((x) => c.lastIndexOf(x)));
  let s = at > n * 0.4 ? c.slice(0, at) : c.slice(0, Math.max(c.lastIndexOf(' '), 1)); const o = s.lastIndexOf('('); if (o > 6 && s.indexOf(')', o) < 0) s = s.slice(0, o); // never half a bracket
  return s.replace(/[\s,;:.(-]+$/, '');
};
const ago = (at) => { const m = (Date.now() - Date.parse(at)) / 60000; return !Number.isFinite(m) ? '' : m < 1 ? 'just now' : m < 60 ? `${Math.round(m)} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : Math.round(m / 1440) === 1 ? 'yesterday' : `${Math.round(m / 1440)} days ago`; };
const left = (at) => { const m = Math.max(0, (Date.parse(at) - Date.now()) / 60000); return m < 60 ? `${Math.ceil(m)} min` : `${Math.floor(m / 60)}\u00a0h\u00a0${Math.floor(m % 60)}\u00a0min`; };
const many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// ---------- shaders
const REGIONS = 10;
const FAR = 'uniform float uNear,uDeep;float far(float d){return mix(1.,.2,smoothstep(uNear,uDeep,d));}';
const REGION = `uniform vec4 uReg[${REGIONS}];uniform vec3 uCol[${REGIONS}];uniform float uTight;
vec4 region(vec3 p){vec3 s=vec3(0.);float w=1e-5,e=0.,top=0.;for(int i=0;i<${REGIONS};i++){vec3 q=p-uReg[i].xyz;float k=uReg[i].w<0.?0.:exp(-dot(q,q)*uTight);s+=uCol[i]*k;e+=uReg[i].w*k;w+=k;top=max(top,k*uReg[i].w);}return vec4(s/w,e/w*.75+top*.6);}`;
const SURFACE_V = `attribute float shade;varying vec3 vC;varying float vS,vD;varying vec3 vN,vP;${FAR}${REGION}
void main(){vec4 m=modelViewMatrix*vec4(position,1.);vN=normalMatrix*normal;vP=-m.xyz;vec4 r=region(position);vC=r.rgb*r.a;vS=shade;vD=far(-m.z);gl_Position=projectionMatrix*m;}`;
const SURFACE_F = `varying vec3 vC,vN,vP;varying float vS,vD;uniform float uGlow;void main(){vec3 n=normalize(vN),v=normalize(vP);float f=1.-abs(dot(n,v));float rim=f*f*f;float top=smoothstep(.35,.95,vS);
vec3 l=normalize(vec3(-.45,.75,.5));float d=max(0.,dot(n,l));vec3 c=vC*(top*(.05+.17*d)+rim*(.1+.42*top))*vD*uGlow;gl_FragColor=vec4(c,.0);}`;
const DUST_V = `attribute vec4 rnd;varying vec3 vC;uniform float uPx,uTime,uGlow;${FAR}${REGION}
void main(){vec4 m=modelViewMatrix*vec4(position,1.);vec3 n=normalize(normalMatrix*normal);float face=rnd.w>.5?.75:smoothstep(-.35,.6,dot(n,normalize(-m.xyz)));vec4 r=region(position);float big=step(.965,rnd.x);
float tw=.74+.26*sin(uTime*(.4+rnd.y*1.3)+rnd.z*6.283);float white=big>0.?.62:.1+.3*rnd.y*rnd.y;vC=mix(r.rgb,vec3(.9,.95,1.),white)*(.22+r.a)*mix(.16,1.,face)*tw*far(-m.z)*uGlow*(big>0.?1.5:.85);
gl_Position=projectionMatrix*m;gl_PointSize=clamp((big>0.?.0155+.01*rnd.y:.0068+.0045*rnd.z)*uPx/-m.z,1.4,40.);}`;
const DUST_F = 'varying vec3 vC;void main(){float r=length(gl_PointCoord-.5)*2.;float k=smoothstep(1.,.05,r);gl_FragColor=vec4(vC*k*k,0.);}';
// A dot. look = (size, how lit, picture, shape: 0 ball, 1 six sides, 2 round badge, 3 diamond), more = (halo, beat, ring on, chosen)
const NODE_V = `attribute vec3 tone,ring;attribute vec4 look,more;varying vec3 vC,vR;varying vec4 vL,vM;varying float vPx,vF;uniform float uPx,uTime;${FAR}
void main(){vec4 m=modelViewMatrix*vec4(position,1.);float beat=more.y>0.?1.+.05*sin(uTime*2.6*more.y+position.x*9.):1.;float px=look.x*beat*uPx/-m.z;vPx=px;vC=tone;vR=ring;vL=look;vM=more;vF=mix(1.,far(-m.z),.75);gl_Position=projectionMatrix*m;gl_PointSize=clamp(px*2.*4.,2.,1000.);}`;
const NODE_F = `varying vec3 vC,vR;varying vec4 vL,vM;varying float vPx,vF;uniform sampler2D uSheet;uniform float uTime;
float hexa(vec2 p){p=abs(p);return max(p.y*.5+p.x*.866,p.y);}
void main(){vec2 q=(gl_PointCoord-.5)*8.;float r=length(q);if(r>4.||vL.y<.01)discard;float aa=1.6/max(vPx,1.);int s=int(vL.w+.5);
float d=s==1?length(q)*.32+hexa(q.yx)*.72:s==3?(abs(q.x)+abs(q.y))*.8:r;float core=1.-smoothstep(1.-aa,1.+aa*.3,d);float beat=vM.y>0.?.5+.5*sin(uTime*2.6*vM.y+vC.r*7.):.5;
float h=max(0.,1.-r/4.);vec3 halo=vC*(h*h*h*.7+exp(-r*r*.7)*.4)*vM.x*(.75+.5*beat);vec3 c;float a=core;
vec2 g=q*(s==0?.72:s==3?.8:.86)*.5+.5;float cell=floor(vL.z+.5);float ink=0.;if(cell>.5&&all(greaterThan(g,vec2(0.)))&&all(lessThan(g,vec2(1.)))){vec2 at=(vec2(mod(cell,8.),floor(cell/8.))+g)/vec2(8.,4.);ink=texture2D(uSheet,at).a*smoothstep(7.,12.,vPx);}
if(s==0){vec3 n=vec3(q.x,-q.y,sqrt(max(0.,1.-r*r)));float l=max(0.,dot(n,normalize(vec3(-.45,.65,.62))));float sp=pow(l,22.);c=vC*(.36+.74*l)+vec3(sp*.45)+vC*pow(1.-n.z,2.)*.3;c=mix(c,vec3(.01,.02,.05),ink*.92);}
else{float edge=smoothstep(.8-aa,.86,d)*core;float in1=smoothstep(1.,.1,d);c=mix(vec3(.01,.018,.04),vC*.42,.3+.35*in1*(.5+.5*beat));c=mix(c,mix(vC,vec3(1.),.25),edge);c=mix(c,mix(vC,vec3(1.),.72),ink);}
vec3 o=vec3(0.);if(vM.z>0.){float k=1.27+.05*beat*step(.01,vM.y);float w=.07;float e=1.-smoothstep(w,w+aa+.03,abs(d-k));o+=vR*e*(.75+.45*beat);a=max(a,e*.6);if(vM.y>0.){float t=fract(uTime*.42+vC.g);float e2=1.-smoothstep(.02,.1,abs(d-1.3-t*1.5));o+=vR*e2*(1.-t)*.5;}}
if(vM.w>0.){float e=1.-smoothstep(.04,.1+aa,abs(r-(s==0?1.45:1.62)));o+=vec3(1.)*e*(s==1?.4:.8)*vM.w;}
float lit=vL.y*vF;gl_FragColor=vec4((c*core+halo*(1.-core*.85)+o)*lit,a*clamp(vL.y*1.15,0.,1.));}`;
// A link: a thin curved ribbon. look = (how lit, width, light: speed or 0, its offset), kick = when one strong light started
const LINK_V = `attribute vec3 a,b,mid,ca,cb;attribute vec4 look;attribute vec2 kick;varying vec3 vC;varying float vT,vS,vF,vW;varying vec4 vL;varying vec2 vK;uniform vec2 uSize;uniform float uPx;${FAR}
vec3 bez(float t){float u=1.-t;return a*u*u+mid*2.*u*t+b*t*t;}
void main(){float t=position.x;vec4 m=modelViewMatrix*vec4(bez(t),1.),p=projectionMatrix*m,q=projectionMatrix*modelViewMatrix*vec4(bez(t+.02),1.);vec2 d=(q.xy/q.w-p.xy/p.w)*uSize;vec2 n=normalize(vec2(-d.y,d.x)+1e-6);
float w=look.y*uPx/-m.z;vW=min(1.,w/1.1);w=max(w,1.1)+1.;p.xy+=n*position.y*w/uSize*2.*p.w*.5;gl_Position=p;vC=mix(ca,cb,t);vT=t;vS=position.y;vF=far(-m.z);vL=look;vK=kick;}`;
const LINK_F = `varying vec3 vC;varying float vT,vS,vF,vW;varying vec4 vL;varying vec2 vK;uniform float uTime;void main(){float k=1.-vS*vS;float v=vL.x*vW*mix(.22,1.,smoothstep(0.,.22,min(vT,1.-vT)));vec3 c=vC*v;
if(vL.z!=0.){float p=fract(vL.z>0.?vT-uTime*vL.z+vL.w:-vT-uTime*-vL.z+vL.w);float g=pow(p,14.);c+=mix(vC,vec3(1.),.55)*g*clamp(vL.x*2.2,.0,1.3);}
float s=(uTime-vK.x)*.8;if(s>0.&&s<1.25){float x=(vK.y>0.?vT:1.-vT)-s;c+=mix(vC,vec3(1.),.7)*(exp(-x*x*160.)*2.4+(x<0.?exp(x*5.)*.7:0.))*(1.-smoothstep(.95,1.25,s));}
gl_FragColor=vec4(c*k*vF,0.);}`;
const SKY_V = 'varying vec2 v;void main(){v=position.xy;gl_Position=vec4(position.xy,1.,1.);}';
const SKY_F = 'varying vec2 v;uniform vec3 uIn,uOut;uniform vec2 uAt;uniform float uWide;void main(){vec2 q=(v-uAt)*vec2(uWide,1.);float k=exp(-dot(q,q)*1.15);vec3 c=mix(uOut,uIn,k);float n=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);gl_FragColor=vec4(c+(n-.5)/255.,1.);}';
const SKIES = { agents: [[0.038, 0.052, 0.085], [0.01, 0.013, 0.022]], notes: [[0.06, 0.105, 0.31], [0.013, 0.02, 0.068]] };

// ---------- the outline of the brain as "how far is the edge in this direction", to keep things inside it
class Hull {
  constructor() { this.a = new Float32Array(20 * 40).fill(0); }
  static ball(x = 0.68, y = 0.62, z = 0.95) { const h = new Hull(); for (let i = 0; i < 20; i++) for (let j = 0; j < 40; j++) { const th = ((i + 0.5) / 20) * Math.PI, f = (j / 40) * Math.PI * 2, d = [Math.sin(th) * Math.cos(f), Math.cos(th), Math.sin(th) * Math.sin(f)]; h.a[i * 40 + j] = 1 / Math.hypot(d[0] / x, d[1] / y, d[2] / z); } return h; }
  static of(pos, use) {
    const h = new Hull(); for (let i = 0; i < pos.length / 3; i++) if (use(i)) { const p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], l = len(p), k = h.cell(p, l); if (l > h.a[k]) h.a[k] = l; }
    for (let n = 0; n < 6; n++) for (let i = 0; i < 20; i++) for (let j = 0; j < 40; j++) if (!h.a[i * 40 + j]) h.a[i * 40 + j] = Math.max(h.a[i * 40 + ((j + 1) % 40)], h.a[i * 40 + ((j + 39) % 40)], h.a[Math.max(0, i - 1) * 40 + j], h.a[Math.min(19, i + 1) * 40 + j]);
    return h;
  }
  cell(p, l) { return Math.min(19, Math.floor((Math.acos(clamp(p[1] / (l || 1), -1, 1)) / Math.PI) * 20)) * 40 + (Math.round(((Math.atan2(p[2], p[0]) / Math.PI) * 0.5 + 1) * 40) % 40); }
  edge(p) { // smooth between the cells
    const l = len(p) || 1, u = clamp((Math.acos(clamp(p[1] / l, -1, 1)) / Math.PI) * 20 - 0.5, 0, 18.999), v = (((Math.atan2(p[2], p[0]) / Math.PI) * 0.5 + 1) * 40) % 40, i = Math.floor(u), j = Math.floor(v), a = this.a, at = (y, x) => a[y * 40 + (x % 40)];
    return mix(mix(at(i, j), at(i, j + 1), v - j), mix(at(i + 1, j), at(i + 1, j + 1), v - j), u - i);
  }
  on(dir, k = 1) { const d = unit(dir), r = this.edge(d) * k; return d.map((v) => v * r); }
}

// ---------- the brain itself: read once, shared by later mounts
let shapeJob = null;
const loadShape = () => (shapeJob ??= fetch(new URL('./vendor/brain.bin', import.meta.url)).then((r) => { if (!r.ok) throw new Error(`brain.bin: ${r.status}`); return r.arrayBuffer(); }).then((buf) => {
  const [n, t] = new Uint32Array(buf, 0, 2), raw = new Int16Array(buf, 8, n * 3), index = new Uint16Array(buf, 8 + n * 6, t), bits = new Uint8Array(buf, Math.ceil((8 + n * 6 + t * 2) / 4) * 4, n);
  const pos = Float32Array.from(raw, (v) => v / 16000), shade = Float32Array.from(bits, (v) => (v & 63) / 63), part = Uint8Array.from(bits, (v) => v >> 6);
  return { n, pos, index, shade, part, inside: Hull.of(pos, (i) => part[i] < 2), all: Hull.of(pos, () => true) };
}).catch((e) => { shapeJob = null; throw e; }));

// Points spread over the folds, more on top of a fold than in a groove, and some loose ones inside.
function dust(shape, normal, count) {
  const r = seeded(11), { pos, index, shade, part } = shape, tris = index.length / 3, sum = new Float32Array(tris); let all = 0;
  const v = (i, k) => pos[i * 3 + k];
  for (let i = 0; i < tris; i++) {
    const [a, b, c] = [index[i * 3], index[i * 3 + 1], index[i * 3 + 2]], x = [0, 1, 2].map((k) => v(b, k) - v(a, k)), y = [0, 1, 2].map((k) => v(c, k) - v(a, k)), s = (shade[a] + shade[b] + shade[c]) / 3;
    all += Math.hypot(x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]) * (0.06 + s ** 2.2) * (part[a] === 3 ? 1.5 : part[a] === 2 ? 0.8 : 1); sum[i] = all;
  }
  const p = new Float32Array(count * 3), n = new Float32Array(count * 3), q = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const want = r() * all; let lo = 0, hi = tris - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (sum[m] < want) lo = m + 1; else hi = m; }
    let u = r(), w = r(); if (u + w > 1) { u = 1 - u; w = 1 - w; } const [a, b, c] = [index[lo * 3], index[lo * 3 + 1], index[lo * 3 + 2]], loose = r() < 0.045 && part[a] < 2, k = loose ? 0.25 + 0.7 * Math.cbrt(r()) : 1;
    for (let m = 0; m < 3; m++) { p[i * 3 + m] = (v(a, m) * (1 - u - w) + v(b, m) * u + v(c, m) * w) * k; n[i * 3 + m] = normal[a * 3 + m] * (1 - u - w) + normal[b * 3 + m] * u + normal[c * 3 + m] * w; }
    q.set([r(), r(), r(), loose ? 1 : 0], i * 4);
  }
  return { p, n, q };
}

const sheetOf = () => {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d'); g.strokeStyle = g.fillStyle = '#fff'; g.lineCap = g.lineJoin = 'round'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const [k, i] of Object.entries(GLYPH)) { g.save(); g.translate((i % 8) * 128 + 16, Math.floor(i / 8) * 128 + 16); g.scale(4, 4); g.lineWidth = 2.1; g.stroke(new Path2D(ICONS[k])); g.restore(); }
  const t = new CanvasTexture(c); t.flipY = false; t.premultiplyAlpha = false; t.generateMipmaps = true; const had = [];
  return { t, letter(i, s) { if (had[i] === s) return LETTERS + i; had[i] = s; const n = LETTERS + i, x = (n % 8) * 128, y = Math.floor(n / 8) * 128; g.clearRect(x, y, 128, 128); g.font = `800 ${s.length > 1 ? 70 : 88}px system-ui, sans-serif`; g.fillText(s, x + 64, y + 69); t.needsUpdate = true; return n; } };
};

let styled = false;
const style = () => { if (styled || [...document.querySelectorAll('link[rel=stylesheet]')].some((l) => l.href.includes('brain3d.css'))) return; styled = true; document.head.append(el('link', { rel: 'stylesheet', href: new URL('./brain3d.css', import.meta.url).href })); };

export function mountBrain(host, api) {
  const canvas = el('canvas', { className: 'b3-canvas' }); canvas.setAttribute('aria-hidden', 'true');
  const gl = new WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' }); // throws when there is no WebGL
  style();
  const calmQ = matchMedia('(prefers-reduced-motion: reduce)'), calm = () => calmQ.matches, off = new AbortController(), on = (t, n, f, o) => t.addEventListener(n, f, { signal: off.signal, ...o });
  const small = () => W < 640; let W = 0, H = 0, dead = false;

  // ---------- the page around it
  const labels = el('div', { className: 'b3-labels' }), wires = svg('svg', { class: 'b3-wires', 'aria-hidden': 'true' }); labels.setAttribute('aria-hidden', 'true');
  const tab = (m, i, t) => el('button', { type: 'button', className: 'b3-seg', onclick: () => setMode(m) }, icon(i), el('span', {}, t)), tabs = { agents: tab('agents', 'people', 'Agents'), notes: tab('notes', 'page', 'Notes') };
  const search = el('input', { type: 'search', placeholder: 'Search the notes', autocomplete: 'off', spellcheck: false, oninput: () => { query = search.value.trim().toLowerCase(); found(); } }); search.setAttribute('aria-label', 'Search the notes');
  const shapeBtn = (t, i, w) => el('button', { type: 'button', className: 'b3-seg', onclick: () => setShape(t) }, icon(i), el('span', {}, w)), shapes = { web: shapeBtn('web', 'link', 'Links'), tree: shapeBtn('tree', 'tree', 'Tree') };
  const whole = el('button', { type: 'button', className: 'b3-btn b3-whole', onclick: () => reset() }, icon('whole'), el('span', {}, 'Whole brain'));
  const seg = (label, ...kids) => { const s = el('div', { className: 'b3-segs' }, ...kids); s.setAttribute('role', 'group'); s.setAttribute('aria-label', label); return s; };
  const find = el('label', { className: 'b3-find' }, icon('search'), search), shapeSeg = seg('How the notes are placed', shapes.web, shapes.tree);
  const top = el('div', { className: 'b3-top' }, seg('What to show', tabs.agents, tabs.notes), find, shapeSeg, whole);
  const legend = el('div', { className: 'b3-legend' }), how = el('p', { className: 'b3-how' }, matchMedia('(pointer: coarse)').matches ? 'Drag to turn, pinch to zoom, tap a dot to see what it is' : 'Drag to turn, scroll to zoom, click a dot to see what it is'), foot = el('div', { className: 'b3-foot' }, legend, how);
  const card = el('div', { className: 'b3-card', hidden: true }); card.setAttribute('role', 'region'); card.setAttribute('aria-label', 'What this is');
  const stage = el('div', { className: 'b3-stage', tabIndex: 0 }, canvas, wires, labels, top, foot, card); stage.setAttribute('role', 'group'); stage.setAttribute('aria-label', 'Brain in 3D. Arrow keys turn it, plus and minus zoom, Escape shows the whole brain. The same things are in the list next to it.');
  const list = el('div', { className: 'b3-list' }), side = el('section', { className: 'b3-side' }, list); side.setAttribute('aria-label', 'The same as a list');
  const root = el('div', { className: 'b3' }, stage, side); host.append(root);

  // ---------- the scene
  gl.outputColorSpace = LinearSRGBColorSpace; gl.autoClear = false; gl.setClearColor(0x03050a, 1);
  const scene = new Scene(), camera = new PerspectiveCamera(30, 1, 0.1, 40), turn = new OrbitControls(camera, canvas), sheet = sheetOf();
  Object.assign(turn, { enableDamping: true, dampingFactor: 0.06, enablePan: false, rotateSpeed: 0.75, zoomSpeed: 0.8, minPolarAngle: 0.35, maxPolarAngle: 2.6, enabled: false });
  const U = { uTime: { value: 0 }, uPx: { value: 1 }, uNear: { value: 1 }, uDeep: { value: 9 }, uSize: { value: new Vector2(1, 1) }, uReg: { value: new Float32Array(REGIONS * 4).fill(-1) }, uCol: { value: new Float32Array(REGIONS * 3) }, uTight: { value: 4 }, uGlow: { value: 0 }, uSheet: { value: sheet.t } };
  const make = (v, f, more = {}) => new ShaderMaterial({ vertexShader: v, fragmentShader: f, uniforms: U, transparent: true, depthTest: false, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneMinusSrcAlphaFactor, side: DoubleSide, ...more });
  const put = (o, order) => { o.frustumCulled = false; o.renderOrder = order; scene.add(o); return o; }, trash = [];
  const skyU = { uIn: { value: new Vector3(...SKIES.agents[0]) }, uOut: { value: new Vector3(...SKIES.agents[1]) }, uAt: { value: new Vector2() }, uWide: { value: 1 } };
  put(new Mesh(new PlaneGeometry(2, 2), make(SKY_V, SKY_F, { uniforms: skyU, transparent: false })), -10);
  let surface = null, specks = null, shape = null, inside = Hull.ball(), all = Hull.ball();

  const strip = new Float32Array(17 * 2 * 3), stripIx = []; for (let i = 0; i < 17; i++) { strip.set([i / 16, -1, 0, i / 16, 1, 0], i * 6); if (i < 16) stripIx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
  const LINK = { a: 3, b: 3, mid: 3, ca: 3, cb: 3, look: 4, kick: 2 }, NODE = { position: 3, tone: 3, ring: 3, look: 4, more: 4 };
  const lines = put(new Mesh(new BufferGeometry(), make(LINK_V, LINK_F)), 3), dots = put(new Points(new BufferGeometry(), make(NODE_V, NODE_F)), 4); let roomL = 0, roomN = 0;
  function room(nl, nn) {
    if (nl > roomL || !roomL) { roomL = Math.max(64, Math.ceil(nl * 1.3)); lines.geometry.dispose(); const g = lines.geometry = new InstancedBufferGeometry(); g.setAttribute('position', new BufferAttribute(strip, 3)); g.setIndex(stripIx); for (const [k, n] of Object.entries(LINK)) g.setAttribute(k, new InstancedBufferAttribute(new Float32Array(roomL * n), n).setUsage(35048)); }
    if (nn > roomN || !roomN) { roomN = Math.max(64, Math.ceil(nn * 1.3)); dots.geometry.dispose(); const g = dots.geometry = new BufferGeometry(); for (const [k, n] of Object.entries(NODE)) g.setAttribute(k, new BufferAttribute(new Float32Array(roomN * n), n).setUsage(35048)); }
  }

  // ---------- how much this machine can draw: starts from a guess, steps down when frames take too long
  const weak = matchMedia('(pointer: coarse)').matches || (navigator.deviceMemory ?? 8) <= 4 || Math.min(screen.width, innerWidth) < 640;
  let level = api.quality ?? (weak ? 2 : 3), composer = null, slow = [];
  const LEVELS = [{ dpr: 1, n: 0.3 }, { dpr: 1.25, n: 0.4 }, { dpr: 2, n: 0.55 }, { dpr: 2, n: 1, bloom: true }];
  function quality() {
    const q = LEVELS[level], d = Math.min(q.dpr, devicePixelRatio || 1); composer?.dispose(); composer?.passes.forEach((p) => p.dispose?.()); composer = null; gl.setPixelRatio(d); gl.setSize(W, H, false);
    if (q.bloom) { composer = new EffectComposer(gl, new WebGLRenderTarget(W * d, H * d, { type: HalfFloatType })); composer.addPass(new RenderPass(scene, camera)); composer.addPass(new UnrealBloomPass(new Vector2(W / 2, H / 2), 0.34, 0.5, 0.6)); }
    if (specks) specks.geometry.setDrawRange(0, Math.floor(specks.geometry.attributes.position.count * q.n)); if (surface) surface.visible = level > 0; U.uSize.value.set(W, H); root.dataset.level = level;
  }
  loadShape().then((s) => {
    if (dead) return; shape = s; const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(s.pos, 3)); g.setAttribute('shade', new BufferAttribute(s.shade, 1)); g.setIndex(new BufferAttribute(s.index, 1)); g.computeVertexNormals();
    const pre = put(new Mesh(g, make('void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', 'void main(){gl_FragColor=vec4(0.);}', { depthTest: true, depthWrite: true, colorWrite: false, transparent: true })), 0);
    surface = put(new Mesh(g, make(SURFACE_V, SURFACE_F, { depthTest: true })), 1); surface.add(pre); // the first pass keeps only the front of the folds
    const d = dust(s, g.attributes.normal.array, weak ? 26000 : 42000), dg = new BufferGeometry(); dg.setAttribute('position', new BufferAttribute(d.p, 3)); dg.setAttribute('normal', new BufferAttribute(d.n, 3)); dg.setAttribute('rnd', new BufferAttribute(d.q, 4)); specks = put(new Points(dg, make(DUST_V, DUST_F)), 2);
    inside = s.inside; all = s.all; quality(); layAgents(); layNotes(); root.dataset.shape = 'real'; wake(4);
  }, (e) => { console.warn(String(e.message ?? e)); });

  // ---------- both worlds: nodes {id, kind, p (where it is drawn), x y z (where it wants to be), r, c, glyph, form} and links {a, b}
  let mode = 'agents', how2 = 'web', query = '', hits = null, marked = null, told = '', only = null, group = null, hot = null, chosen = null, notesKey = '', agentsKey = '';
  const A = { nodes: [], links: [], by: new Map(), sim: null }, N = { nodes: [], links: [], by: new Map(), sim: null, groups: [], folders: [], treeLinks: [] };
  const world = () => (mode === 'agents' ? A : N), accounts = () => { const s = api.getState?.(), l = s?.lead; return [...(s?.accounts ?? []), ...(l ? [{ id: 'lead', lead: true, label: 'Managing chat', state: l.helpers.some((h) => !h.done) || Date.now() - Date.parse(l.at) < 600000 ? 'working' : 'idle', task: 'Runs the squad and the releases', helpers: l.helpers }] : [])]; }, rawNotes = () => { const n = api.getNotes?.(); return Array.isArray(n) ? n : n?.notes ?? []; };
  const least = (r, px) => Math.max(r, px / Math.max(1, unitPx)); let unitPx = 300; // so a dot never gets too small to see or tap
  const colourOf = (a, i) => (typeof a.colour === 'string' && /^#[0-9a-f]{6}$/i.test(a.colour) ? a.colour : api.colour?.(a.id) ?? COLOURS[i % COLOURS.length]);

  function keep(w, id, make) { let n = w.by.get(id); if (!n) { n = { id, p: null, lit: 0, size: 0, near: new Set(), ...make }; w.by.set(id, n); } return Object.assign(n, make); }

  // Everyone where they belong, and nobody on top of someone else.
  function settle(w, sim, hull, limit) {
    const keepIn = () => { for (const n of w.nodes) if (n.fx === undefined && !n.free) { const l = len([n.x, n.y, n.z]), e = hull.edge([n.x, n.y, n.z]) * limit(n); if (l > e) { const k = e / l; n.x *= k; n.y *= k; n.z *= k; } } };
    const apart = () => { let bad = 0; const ns = w.nodes; for (let i = 0; i < ns.length; i++) for (let j = i + 1; j < ns.length; j++) { const a = ns[i], b = ns[j], gap = (a.r + b.r) * 1.35; let x = a.x - b.x, y = a.y - b.y, z = a.z - b.z, d = Math.hypot(x, y, z); if (d >= gap) continue; if (d < 1e-6) { x = 0.01; y = (i % 3) * 0.01; z = 0.01; d = 0.015; } bad++; const k = ((gap - d) / d) * 0.52, fa = a.fx !== undefined, fb = b.fx !== undefined; if (!fa) { const s = fb ? k * 2 : k; a.x += x * s; a.y += y * s; a.z += z * s; } if (!fb) { const s = fa ? k * 2 : k; b.x -= x * s; b.y -= y * s; b.z -= z * s; } } return bad; };
    w.sim?.stop(); w.sim = sim.stop().alpha(1).alphaDecay(0.022).velocityDecay(0.45); w.tick = () => { sim.tick(); keepIn(); if (sim.alpha() < 0.03) { for (let i = 0; i < 30 && apart(); i++) keepIn(); while (apart() && w.tries++ < 40); w.sim = null; } }; w.tries = 0;
    if (calm() || w.first === undefined) { w.first = true; for (let i = 0; w.sim && i < (calm() ? 400 : 60); i++) w.tick(); } wake(3);
  }

  // ---------- accounts
  function readAgents() {
    const list = accounts(), key = JSON.stringify(list.map((a) => [a.id, a.label, a.name, a.colour, stateOf(a), a.item, a.task, a.lastText, a.helpers, a.feed, a.usage, a.waiting])); if (key === agentsKey) return; const first = !agentsKey; agentsKey = key;
    const had = new Set(A.by.keys()), nodes = [], links = [], t = U.uTime.value;
    const tie = (a, b, look) => { const id = `${a.id}>${b.id}`, old = A.links.find((l) => l.id === id); links.push(Object.assign(old ?? { id, kick: -9, dir: 1, v: 0 }, { a, b, ...look })); a.near.add(b); b.near.add(a); return links.at(-1); };
    for (const n of A.by.values()) n.near = new Set();
    list.forEach((a, i) => {
      const st = stateOf(a), e = ENERGY[st], c = mix3(rgb(colourOf(a, i)), [0.5, 0.56, 0.65], e < 0.2 ? 0.8 : 0), name = nameOf(a.name || a.label), work = st === 'working', ring = rgb(STATES[st][1]);
      const me = keep(A, a.id, { kind: 'account', a, i, name, c, e, st, ring, glyph: sheet.letter(i % 12, letter(name)), form: 1, base: 0.086, px: 19, beat: work ? 1 : 0, live: work, halo: 0.2 + 0.6 * e }); nodes.push(me);
      (a.helpers ?? []).filter((h) => !h.done || Date.now() - Date.parse(h.at ?? 0) < 600000).slice(-6).forEach((h) => {
        const id = `${a.id}/${h.id}`, was = A.by.get(id), n = keep(A, id, { kind: 'helper', a, h, name: h.name, c: mix3(c, WHITE, 0.18), e: h.done ? 0.3 : e, st: h.done ? 'done' : st, glyph: GLYPH.spark, form: 2, base: 0.05, px: 12, beat: work && !h.done ? 1.3 : 0, live: work && !h.done, halo: h.done ? 0.2 : 0.2 + 0.5 * e }); nodes.push(n);
        const l = tie(me, n, { v: 0.75, w: 0.011, len: 0.27, flow: n.live ? 0.35 : 0 }); if (!first && (!was || was.said !== h.last)) { l.kick = t; l.dir = was ? -1 : 1; } n.said = h.last;
      });
      let from = me; if (a.item) { const it = keep(A, `${a.id}#item`, { kind: 'item', a, name: `Item ${a.item}`, c: mix3(c, WHITE, 0.3), e, glyph: GLYPH.target, form: 3, base: 0.04, px: 10, halo: 0.2 + 0.4 * e }); nodes.push(it); tie(me, it, { v: 0.75, w: 0.009, len: 0.24, flow: work ? 0.3 : 0 }); }
      const feed = (a.feed ?? []).slice(-6).reverse(); feed.forEach((f, k) => {
        const id = `${a.id}#${f.at}|${f.kind}|${f.text}`, isNew = !had.has(id), n = keep(A, id, { kind: 'step', a, f, name: STEPS[f.kind] ?? 'Step', c: mix3(c, WHITE, 0.12), e: e * (1 - k * 0.11), glyph: GLYPH[f.kind] ?? GLYPH.say, form: 0, base: 0.029 - k * 0.0017, px: 6.5, halo: (0.3 + 0.35 * e) * (1 - k * 0.12) }); nodes.push(n);
        const l = tie(from, n, { v: 0.62 - k * 0.06, w: 0.007, len: k ? 0.13 : 0.2, flow: 0 }); if (isNew && !first) l.kick = t; from = n; // a trail: the newest step next to the account
      });
      const asked = (a.waiting ?? []).includes('prompt'); if (asked && !me.asked) me.flash = t; me.asked = asked;
      if (!first && !had.has(a.id)) me.flash = t;
    });
    const live = new Set(nodes.map((n) => n.id)), changed = nodes.length !== A.nodes.length || nodes.some((n) => !had.has(n.id)); for (const id of A.by.keys()) if (!live.has(id)) A.by.delete(id);
    A.nodes = nodes; A.links = links; if (changed) layAgents(); if (mode === 'agents') { drawLegend(); drawList(); if (chosen && !A.by.has(chosen)) choose(null); else if (chosen && !card.contains(document.activeElement)) drawCard(); }
  }
  function layAgents() {
    const seats = new Map(); let i = 0;
    for (const n of A.nodes) { n.r = least(n.base, n.px); if (n.kind === 'account') { const s = all.on(SEATS[n.i % SEATS.length], 1.0); seats.set(n.a.id, s); [n.fx, n.fy, n.fz] = s; [n.x, n.y, n.z] = s; } }
    for (const n of A.nodes) if (n.x === undefined || Number.isNaN(n.x)) { const s = seats.get(n.a.id), r = seeded(hash(n.id)), k = n.kind === 'helper' ? 1 : 0.8; n.x = s[0] * k + (r() - 0.5) * 0.4; n.y = s[1] * k + (r() - 0.5) * 0.4; n.z = s[2] * k + (r() - 0.5) * 0.4; i++; }
    const pull = (alpha) => { for (const n of A.nodes) { if (n.kind === 'account') continue; const p = [n.x, n.y, n.z], l = len(p) || 1, e = all.edge(p) * (n.kind === 'helper' ? 1.02 : n.kind === 'item' ? 0.97 : 0.86), k = ((e - l) / l) * 0.5 * alpha; n.vx += n.x * k; n.vy += n.y * k; n.vz += n.z * k; n.vx += 0.03 * alpha * Math.sign(seats.get(n.a.id)[0] || 1); } };
    settle(A, forceSimulation(A.nodes, 3).force('link', forceLink(A.links.map((l) => ({ source: l.a, target: l.b, len: l.len }))).distance((l) => l.len + l.source.r + l.target.r - 0.1).strength(0.9)).force('charge', forceManyBody().strength(-0.012).distanceMax(0.7)).force('hit', forceCollide((n) => n.r * 1.5 + 0.012).strength(0.9).iterations(2)).force('pull', pull), all, () => 1.06);
  }

  // ---------- notes
  function readNotes() {
    const raw = rawNotes(), key = `${raw.length}|${hash(raw.map((n) => `${n.path}${n.at}${n.title}${n.links?.length}${n.saving ?? ''}`).join('\n'))}`; if (key === notesKey) return; notesKey = key;
    const custom = [...new Set(raw.map((n) => n.group).filter((g) => typeof g === 'string' && g))].map((g, i) => KINDS.find((k) => k.name.toLowerCase() === g.toLowerCase()) ?? { name: g, icon: ['folder', 'star', 'say', 'web'][i % 4], colour: MORE[i % 4], what: `The group ${g}`, at: PLACES[i % 4] }).slice(0, REGIONS - KINDS.length);
    const kindOf = (n) => custom.find((k) => k.name.toLowerCase() === n.group?.toLowerCase()) ?? KINDS.find((k) => k.is(n.path)), nodes = [], links = [], size = Math.min(1.15, Math.cbrt(150 / Math.max(40, raw.length)));
    for (const n of N.by.values()) n.near = new Set(); const kids = new Map(); let fresh = false;
    const folder = (path) => { let f = kids.get(path); if (f) return f; const name = path ? path.split('/').pop() : 'All notes'; f = keep(N, `folder:${path}`, { kind: 'folder', name, path, c: [0.72, 0.8, 0.95], glyph: GLYPH.folder, form: 2, base: path ? 0.04 : 0.055, px: 8, halo: 0.35, e: 1, count: 0, deep: path ? path.split('/').length : 0, kids: [] }); f.kids = []; f.tnear = new Set(); kids.set(path, f); if (path) { const up = folder(path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''); f.up = up; up.kids.push(f); } return f; };
    for (const n of raw) { fresh ||= !N.by.has(n.path); const k = kindOf(n), m = keep(N, n.path, { kind: 'note', n, k, name: n.title || n.path.split('/').pop().replace(/\.md$/, ''), c: rgb(k.colour), glyph: GLYPH[k.icon], form: 0, e: 1, beat: n.saving ? 2 : 0 }); nodes.push(m); m.tnear = new Set(); m.up = folder(n.path.includes('/') ? n.path.slice(0, n.path.lastIndexOf('/')) : ''); m.up.kids.push(m); m.deep = m.up.deep + 1; for (let f = m.up; f; f = f.up) f.count++; }
    for (const n of raw) for (const to of n.links ?? []) { const a = N.by.get(n.path), b = N.by.get(to); if (b && a !== b && !a.near.has(b)) { a.near.add(b); b.near.add(a); links.push({ id: `${a.id}>${b.id}`, a, b, kick: -9, dir: 1, phase: (hash(n.path + to) % 100) / 100 }); } }
    for (const n of nodes) { n.deg = n.near.size; n.base = (0.0165 + Math.min(0.034, Math.sqrt(n.deg) * 0.0078)) * size; n.px = 3.6; n.halo = 0.3 + Math.min(0.55, n.deg * 0.04); }
    const live = new Set([...nodes.map((n) => n.id), ...[...kids.values()].map((f) => f.id)]); for (const id of N.by.keys()) if (!live.has(id)) { N.by.delete(id); fresh = true; }
    N.folders = [...kids.values()]; for (const f of N.folders) if (f.deep > 1 && N.folders.some((g) => g !== f && g.name === f.name)) f.name = f.path.split('/').slice(-2).join('/'); N.notes = nodes; N.links = links; N.treeLinks = [...N.folders, ...nodes].filter((n) => n.up).map((n) => { n.tnear.add(n.up); n.up.tnear.add(n); return { id: `t${n.id}`, a: n.up, b: n, tree: true, kick: -9, dir: 1, phase: 0 }; });
    N.groups = [...KINDS, ...custom.filter((c) => !KINDS.includes(c))].map((k) => ({ k, nodes: nodes.filter((n) => n.k === k) })).filter((g) => g.nodes.length); N.deg = Math.max(6, ...nodes.map((n) => n.deg));
    if (group && !N.groups.some((g) => g.k.name === group)) group = null; if (only && !N.by.has(only)) only = null;
    layNotes(); found(); if (mode === 'notes') { if (chosen && !N.by.has(chosen)) choose(null); drawLegend(); }
  }
  function layNotes() {
    if (!N.notes) return; const tree = how2 === 'tree'; N.nodes = tree ? [...N.folders, ...N.notes] : N.notes; const dense = Math.min(1, Math.cbrt(150 / Math.max(1, N.nodes.length)));
    for (const n of N.nodes) { n.r = least(n.base, n.px * dense); delete n.fx; delete n.fy; delete n.fz; if (n.x === undefined || Number.isNaN(n.x)) { const r = seeded(hash(n.id)), h = n.k?.at ?? [0, 0, 0.01], d = unit(h.map((v) => v + (r() - 0.5) * 1.6)), e = inside.edge(d) * (0.35 + 0.5 * r()); [n.x, n.y, n.z] = d.map((v) => v * e); } n.vx = n.vy = n.vz = 0; }
    const deepest = Math.max(1, ...N.folders.map((f) => f.deep + 1)), homes = new Map(N.groups.map((g) => [g.k, inside.on(g.k.at, 0.6)]));
    if (tree) { const c = N.by.get('folder:'); if (c) { c.fx = 0; c.fy = 0.02; c.fz = 0; c.x = c.z = 0; c.y = 0.02; } }
    const pull = (alpha) => {
      for (const n of N.nodes) {
        if (n.fx !== undefined) continue; const p = [n.x, n.y, n.z], l = len(p) || 1, e = inside.edge(p);
        if (tree) { const want = e * (n.kind === 'folder' ? 0.2 + 0.36 * (n.deep / deepest) + (n.deep > 1 ? 0.12 : 0.05) : n.deep === 1 ? 0.42 : 0.74 + 0.16 * (hash(n.id) % 100) / 100), k = ((want - l) / l) * 0.42 * alpha; n.vx += n.x * k; n.vy += n.y * k; n.vz += n.z * k; continue; }
        const want = e * mix(0.9, 0.28, Math.sqrt(Math.min(1, n.deg / N.deg))), k = ((want - l) / l) * 0.22 * alpha, h = homes.get(n.k), s = 0.13 * alpha; n.vx += n.x * k + (h[0] - n.x) * s; n.vy += n.y * k + (h[1] - n.y) * s; n.vz += n.z * k + (h[2] - n.z) * s; // busy notes sit deep, so their links fan out to the edge
      }
    };
    settle(N, forceSimulation(N.nodes, 3).force('link', tree ? forceLink(N.treeLinks.map((l) => ({ source: l.a, target: l.b }))).distance((l) => (l.target.kind === 'folder' ? 0.38 : 0.3)).strength(0.5) : forceLink(N.links.map((l) => ({ source: l.a, target: l.b }))).distance(0.3).strength((l) => 0.12 / Math.sqrt(Math.min(l.source.deg, l.target.deg) || 1))).force('charge', forceManyBody().strength(-0.034 * dense).distanceMax(0.8)).force('hit', forceCollide((n) => n.r * 1.7 + 0.022 * dense).strength(0.8).iterations(2)).force('pull', pull), inside, (n) => (tree && n.kind === 'folder' ? 0.2 + (0.4 * n.deep) / deepest : 0.93));
  }

  // ---------- what shows, what is dimmed
  const nearOf = (n) => (mode === 'notes' && how2 === 'tree' ? n.tnear : n.near);
  const visible = (n) => { if (mode === 'agents') return true; if (only) { const o = N.by.get(only); return n === o || o.near.has(n); } if (group) return n.kind === 'folder' ? n.kids.length > 0 && n.count > 0 && hasGroup(n) : n.k.name === group; return true; };
  const hasGroup = (f) => f.kids.some((k) => (k.kind === 'folder' ? hasGroup(k) : k.k.name === group));
  function litOf(n, f) {
    if (!visible(n)) return 0; if (mode === 'agents') { const own = f && (n.a.id === f.a.id); return f && !own ? 0.3 : Math.max(0.42, 0.5 + 0.5 * n.e); }
    if (f) return n === f || nearOf(f).has(n) || f.near.has(n) ? 1 : 0.13; if (hits) return hits.has(n.id) ? 1 : 0.1; return 0.94;
  }
  const focus = () => world().by.get(hot ?? chosen) ?? null;
  function found() {
    hits = marked ? new Set((N.notes ?? []).filter((n) => marked.has(n.id)).map((n) => n.id)) : query ? new Set((N.notes ?? []).filter((n) => { const s = `${n.name} ${n.id} ${n.n.first ?? n.n.bit ?? ''}`.toLowerCase(); return query.split(/\s+/).every((w) => s.includes(w)); }).map((n) => n.id)) : null;
    if (mode === 'notes') { drawList(); if (hits?.size && hits.size < 40) { const c = [0, 1, 2].map((i) => [...hits].reduce((s, id) => s + (N.by.get(id).p ?? [0, 0, 0])[i], 0) / hits.size); if (len(c) > 0.1) fly(c, 0.92, 0.35); } } wake(1.5);
  }

  // ---------- the camera
  const HOME = { agents: [0.95, 0.2, 0.2], notes: [0.92, 0.26, 0.4] }, MID = new Vector3(0, -0.13, 0); let fit = 6, tween = null, inset = [0, 0, 0, 0], shift = [0, 0], sway = 1, spin = 0, held = 0, awakeTill = 0, touched = -1e9, uiDirty = true, blocks = [];
  function frameBox() {
    if (!W || !H) return centre;
    const box = stage.getBoundingClientRect(), rel = (e) => { const r = e.getBoundingClientRect(); return [r.left - box.left, r.top - box.top, r.right - box.left, r.bottom - box.top]; };
    blocks = [...top.children, ...legend.children, how].filter((e) => e.offsetParent).map(rel); if (card.offsetWidth) blocks.push(rel(card)); const t = rel(top), f = rel(foot); let l = 0, r = 0, b = H - f[1]; if (card.offsetWidth) { const c = rel(card); if (small()) b = Math.max(b, H - c[1]); else r = W - c[0]; }
    if (!small() && f[2] < W * 0.4) b = Math.min(b, 70); inset = [t[3], r, b, l]; const pad = mode === 'agents' ? (small() ? [96, 0, 84, 0] : [40, 150, 34, 150]) : small() ? [62, 0, 30, 0] : [26, 60, 26, 60];
    const w = Math.max(120, W - inset[1] - inset[3] - pad[1] - pad[3]), h = Math.max(120, H - inset[0] - inset[2] - pad[0] - pad[2]), tan = Math.tan((camera.fov * Math.PI) / 360); fit = Math.max((1.03 * H) / h, (1.08 * H) / w) / tan; uiDirty = false;
    const was = unitPx; unitPx = H / 2 / tan / fit; if (Math.abs(was / unitPx - 1) > 0.2) { layAgents(); layNotes(); } turn.minDistance = 1.5; turn.maxDistance = fit * 1.7;
    return [inset[3] + (W - inset[1] - inset[3]) / 2, inset[0] + (H - inset[0] - inset[2]) / 2];
  }
  let centre = [0, 0]; const unitZoom = () => H / 2 / Math.tan((camera.fov * Math.PI) / 360) / camera.position.distanceTo(turn.target);
  const ball = (v) => { const r = v.length(); return [r, Math.acos(clamp(v.y / r, -1, 1)), Math.atan2(v.x, v.z)]; }, V = new Vector3();
  function moveTo(target, dir, dist, secs = 1) {
    const from = ball(V.copy(camera.position).sub(turn.target)), to = ball(new Vector3(...dir)); to[1] = clamp(to[1], 0.5, 2.2); while (to[2] - from[2] > Math.PI) to[2] -= 2 * Math.PI; while (to[2] - from[2] < -Math.PI) to[2] += 2 * Math.PI;
    tween = { t: calm() ? 1 : 0, secs, a: turn.target.clone(), b: target.clone(), from, to: [dist, to[1], to[2]] }; turn.enabled = false; wake(secs + 0.5);
  }
  function fly(p, close, lean = 0.45) { const d = unit([p[0] + Math.sign(p[0] || 1) * 0.35, p[1] * 0.6 + 0.12, p[2]]); moveTo(MID.clone().lerp(new Vector3(...p), lean), d, fit * close, 1.05); }
  function reset() { only = group = null; search.value = query = ''; marked = hits = null; choose(null, false); drawLegend(); drawList(); moveTo(MID, HOME[mode], fit, 1); }

  function choose(id, go = true) {
    chosen = id && world().by.has(id) ? id : null; hot = null; const n = world().by.get(chosen); drawCard(); uiDirty = true; for (const b of list.querySelectorAll('[data-id]')) b.setAttribute('aria-pressed', String(b.dataset.id === chosen));
    if (n && go) { centre = frameBox(); fly([n.x, n.y, n.z], n.kind === 'account' || nearOf(n).size > 12 ? 0.84 : small() ? 0.64 : 0.6, n.kind === 'account' ? 0.3 : 0.62); } else if (!n && go) { centre = frameBox(); moveTo(MID, V.copy(camera.position).sub(turn.target).toArray(), fit, 0.8); } wake(2);
  }
  function setMode(m, id) {
    if (m !== 'agents' && m !== 'notes') return; if (m !== mode) { mode = m; chosen = hot = null; tags.clear(); drawCard(); }
    root.dataset.mode = m; for (const [k, b] of Object.entries(tabs)) b.setAttribute('aria-pressed', String(k === m)); find.hidden = shapeSeg.hidden = m !== 'notes'; drawLegend(); drawList(); centre = frameBox(); if (id) choose(id); else moveTo(MID, HOME[m], fit, 1.1);
  }
  function setShape(s) { how2 = s; root.dataset.shape2 = s; for (const [k, b] of Object.entries(shapes)) b.setAttribute('aria-pressed', String(k === s)); if (chosen?.startsWith('folder:')) choose(null, false); layNotes(); drawLegend(); wake(4); }
  const openIt = (n) => { if (!n) return; if (n.kind === 'note') api.openNote?.(n.id); else if (n.kind === 'helper') n.a.lead || api.openHelper?.(n.a.id, n.h.id); else if (n.a && !n.a.lead) api.openAccount?.(n.a.id); };

  // ---------- the card: what this is
  const act = (i, t, f, main) => el('button', { type: 'button', className: `b3-btn ${main ? 'main' : ''}`, onclick: f }, icon(i), el('span', {}, t));
  const stepRow = (f) => el('li', {}, icon(ICONS[f.kind] ? f.kind : 'say'), el('span', {}, el('b', {}, STEPS[f.kind] ?? 'Step'), ` ${brief(f.text, 110)}`));
  function doing(a, n = 90) { const st = stateOf(a); if (st === 'working') return brief(a.task || a.lastText || (a.item ? `Working on item ${a.item}` : 'Working'), n); if (st === 'limit') return atLimit(a); return st === 'idle' ? 'Free, waiting for work' : STATES[st][0]; }
  function drawCard() {
    const n = world().by.get(chosen); card.hidden = !n; if (!n) { card.replaceChildren(); return; } const c = `#${n.c.map((v) => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0')).join('')}`; card.style.setProperty('--c', c);
    const head = (i, kind, title) => [el('div', { className: 'b3-kind' }, icon(i), el('span', {}, kind)), el('button', { type: 'button', className: 'b3-x', title: 'Close', ariaLabel: 'Close', onclick: () => { choose(null); stage.focus({ preventScroll: true }); } }, icon('close')), el('h3', {}, title)]; let kids;
    if (n.kind === 'note') kids = [...head(n.k.icon, `${n.k.name}: ${n.k.what.toLowerCase()}`, n.name), (n.n.first || n.n.bit) && el('p', {}, brief(n.n.first || n.n.bit, 170)), el('p', { className: 'b3-soft' }, [many(n.deg, 'link'), n.n.at && `changed ${ago(n.n.at)}`, n.n.saving && 'being saved'].filter(Boolean).join(', ')), el('p', { className: 'b3-path' }, n.id), el('div', { className: 'b3-row' }, act('open', 'Open', () => openIt(n), true), only === n.id ? act('whole', 'Show all notes', () => { only = null; drawCard(); drawList(); wake(1); }) : act('link', 'Show only this and its links', () => { only = n.id; group = null; drawLegend(); drawCard(); drawList(); uiDirty = true; wake(1); }))];
    else if (n.kind === 'folder') kids = [...head('folder', 'Folder', n.name), el('p', {}, `${many(n.count, 'note')} inside`), n.path && el('p', { className: 'b3-path' }, n.path)];
    else if (n.kind === 'account') {
      const say = el('input', { type: 'text', placeholder: `Tell ${n.name} something`, autocomplete: 'off', maxLength: 4000 }); say.setAttribute('aria-label', `Message to ${n.name}`); const u = n.a.usage ?? {};
      kids = [...head('hex', `${n.a.lead ? 'Not an account' : 'Account'}, ${STATES[n.st][0].toLowerCase()}`, n.name), el('p', {}, brief(doing(n.a, 160), 160)), el('p', { className: 'b3-soft' }, [n.a.item && `Item ${n.a.item}`, Number.isFinite(u.fiveHour) && `5 hours ${u.fiveHour}%`, Number.isFinite(u.weekly) && `week ${u.weekly}%`, n.a.helpers?.length && many(n.a.helpers.length, 'helper')].filter(Boolean).join(', ')), (n.a.feed ?? []).length > 0 && el('ul', { className: 'b3-steps' }, ...n.a.feed.slice(-3).reverse().map(stepRow)), !n.a.lead && el('div', { className: 'b3-row' }, act('say', 'Open chat', () => openIt(n), true)),
        !n.a.lead && api.send && el('form', { className: 'b3-say', onsubmit: (e) => { e.preventDefault(); const t = say.value.trim(); if (!t) return; api.send(n.a.id, t); say.value = ''; n.flash = U.uTime.value; wake(2); } }, say, el('button', { type: 'submit', className: 'b3-btn', title: 'Send', ariaLabel: 'Send' }, icon('send')))];
    } else if (n.kind === 'helper') kids = [...head('spark', `Helper of ${nameOf(n.a.name || n.a.label)}${n.h.done ? ', finished' : ''}`, n.name), n.h.last && el('p', {}, brief(n.h.last, 180)), n.h.at && el('p', { className: 'b3-soft' }, ago(n.h.at)), !n.a.lead && el('div', { className: 'b3-row' }, act('say', 'Open its chat', () => openIt(n), true))];
    else kids = [...head(n.kind === 'item' ? 'target' : ICONS[n.f.kind] ? n.f.kind : 'say', n.kind === 'item' ? `What ${nameOf(n.a.name || n.a.label)} is working on` : `A step of ${nameOf(n.a.name || n.a.label)}`, n.name), el('p', {}, n.kind === 'item' ? brief(n.a.task || 'From the open list', 180) : brief(n.f.text, 180)), n.f && el('p', { className: 'b3-soft' }, ago(n.f.at)), el('div', { className: 'b3-row' }, act('say', 'Open chat', () => openIt(n), true))];
    card.replaceChildren(...kids.filter(Boolean)); uiDirty = true;
  }

  // ---------- the legend, and the same things as a list
  function drawLegend() {
    const row = (i, w, c, cls = '') => el('span', { className: `b3-key ${cls}`, c }, icon(i), el('span', {}, w)); let kids;
    if (mode === 'agents') { const st = new Set([...A.nodes.filter((n) => n.kind === 'account').map((n) => n.st), 'working', 'idle', 'limit', 'stopped']); kids = [row('hex', 'Account', '#eaf2ff'), row('spark', 'Helper', '#eaf2ff'), row('target', 'Its item', '#eaf2ff'), ...Object.keys(STEPS).map((k) => row(k, STEPS[k], '#9fb0c8', 'step')), ...Object.keys(STATES).filter((s) => st.has(s)).map((s) => row('circle', STATES[s][0], STATES[s][1], 'ring'))]; }
    else kids = [...N.groups.map((g) => { const b = el('button', { type: 'button', className: 'b3-key b3-pick', c: g.k.colour, title: g.k.what, onclick: () => { group = group === g.k.name ? null : g.k.name; only = null; if (chosen) choose(null, false); drawLegend(); drawList(); if (group) fly(inside.on(g.k.at, 0.6), 0.9, 0.3); else moveTo(MID, V.copy(camera.position).sub(turn.target).toArray(), fit, 0.8); } }, icon(g.k.icon), el('span', {}, g.k.name), el('b', {}, String(g.nodes.length))); b.setAttribute('aria-pressed', String(group === g.k.name)); b.setAttribute('aria-label', `${g.k.name}, ${many(g.nodes.length, 'note')}. Show only these`); return b; }), how2 === 'tree' && row('folder', 'Folder', '#b8ccf2'), row('link', 'Bigger dot = more links', '#9fb0c8')];
    legend.replaceChildren(...kids.filter(Boolean)); uiDirty = true;
  }
  const item = (n, i, a, b, cls = '') => { const e = el('button', { type: 'button', className: `b3-it ${cls}`, onclick: () => choose(n.id), onfocus: () => { hot = n.id; wake(0.6); }, onblur: () => { hot = null; wake(0.6); } }, i, el('span', {}, el('b', {}, a), b && el('small', {}, b))); e.dataset.id = n.id; e.style.setProperty('--c', `rgb(${n.c.map((v) => Math.round(v * 255)).join(' ')})`); e.setAttribute('aria-pressed', String(n.id === chosen)); return e; };
  const more = new Set();
  // The page's own list of notes follows what is shown here.
  function tell() { const o = mode === 'notes' && only ? N.by.get(only) : null, name = mode !== 'notes' ? null : o ? o.name : group, key = `${name}`; if (key === told) return; told = key; api.onShow?.(name, name === null ? null : (N.notes ?? []).filter(visible).map((n) => n.id)); }
  function drawList() {
    tell();
    const at = list.contains(document.activeElement) ? document.activeElement.dataset.id : null, y = side.scrollTop; let kids;
    if (mode === 'agents') { kids = A.nodes.filter((n) => n.kind === 'account').map((n) => el('li', {}, item(n, el('i', { className: 'b3-dot', c: STATES[n.st][1] }), n.name, `${STATES[n.st][0]}. ${n.st === 'working' || n.st === 'limit' ? doing(n.a, 80) : ''}`.trim()), el('ul', {}, ...A.nodes.filter((h) => h.kind === 'helper' && h.a.id === n.a.id).map((h) => el('li', {}, item(h, icon(h.h.done ? 'done' : 'spark'), h.name, brief(h.h.last, 70), 'sub')))))); if (!kids.length) kids = [el('li', { className: 'b3-soft' }, 'No account has reported yet.')]; }
    else {
      const seen = (N.notes ?? []).filter((n) => visible(n) && (!hits || hits.has(n.id)));
      kids = N.groups.map((g) => { const ns = seen.filter((n) => n.k === g.k).sort((a, b) => b.deg - a.deg); if (!ns.length) return null; const show = hits || more.has(g.k.name) ? ns : ns.slice(0, 8), d = el('details', { open: !!hits || !!only || group === g.k.name || more.has(g.k.name), c: g.k.colour }, el('summary', {}, icon(g.k.icon), el('span', {}, g.k.name), el('b', {}, String(ns.length))), el('ul', {}, ...show.map((n) => el('li', {}, item(n, icon(g.k.icon), n.name, many(n.deg, 'link')))), show.length < ns.length && el('li', {}, el('button', { type: 'button', className: 'b3-it sub', onclick: () => { more.add(g.k.name); drawList(); } }, el('span', {}, `Show ${ns.length - show.length} more`))))); return el('li', {}, d); }).filter(Boolean);
      if (!kids.length) kids = [el('li', { className: 'b3-soft' }, hits ? 'No note has those words.' : 'No notes yet.')];
    }
    list.replaceChildren(el('h3', {}, mode === 'agents' ? 'Who is here' : 'All notes'), el('ul', {}, ...kids)); side.scrollTop = y; if (at) [...list.querySelectorAll('[data-id]')].find((b) => b.dataset.id === at)?.focus({ preventScroll: true });
  }

  // ---------- names. Placed anew in every frame: never on top of each other, the important ones first; one that has no room waits.
  const ANGLES = [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4, 1.95, -1.95], REACH = [1, 1.6, 2.4, 3.5, 5, 6.8, 9];
  const snug = (e) => { const s = [...e.querySelectorAll('span')].filter((x) => !x.childElementCount).at(-1); if (!s) return; const g = document.createRange(); g.selectNodeContents(s); const w = g.getBoundingClientRect().width; if (w) s.style.width = `${Math.ceil(w) + 1}px`; s.style.display = 'block'; }; // a wrapped line leaves an empty edge: take it off
  const tags = {
    all: new Map(), clear() { for (const t of this.all.values()) { t.e.remove(); t.w?.remove(); } this.all.clear(); },
    place(want, big = []) {
      const kept = [], legs = [], live = new Set(), cut = (l, r) => { for (let i = 1; i < 12; i++) { const x = l[0] + ((l[2] - l[0]) * i) / 12, y = l[1] + ((l[3] - l[1]) * i) / 12; if (x > r[0] && x < r[2] && y > r[1] && y < r[3]) return true; } return false; }, cross = (a, b) => { const s = (p, q, x, y) => Math.sign((a_(q, p, 0)) * (y - p[1]) - (a_(q, p, 1)) * (x - p[0])), a_ = (q, p, i) => q[i] - p[i], A1 = [a[0], a[1]], A2 = [a[2], a[3]], B1 = [b[0], b[1]], B2 = [b[2], b[3]]; return s(A1, A2, ...B1) !== s(A1, A2, ...B2) && s(B1, B2, ...A1) !== s(B1, B2, ...A2); }, hit = (r) => kept.some((k) => r[0] < k[2] && r[2] > k[0] && r[1] < k[3] && r[3] > k[1]) || blocks.some((k) => r[0] < k[2] + 5 && r[2] > k[0] - 5 && r[1] < k[3] + 5 && r[3] > k[1] - 5), round = (r) => { const k = 0.94 * unitZoom(), y = camera.position.clone().sub(turn.target).normalize(), rx = k * Math.hypot(1.02 * y.x, 0.8 * y.z), ry = k * 0.78, x = clamp(centre[0], r[0], r[2]) - centre[0], q = clamp(centre[1] - 12, r[1], r[3]) - centre[1] + 12; return (x / rx) ** 2 + (q / ry) ** 2 < 1; }, out = (r) => r[0] < 6 || r[1] < (small() ? inset[0] + 4 : 6) || r[2] > W - 6 || r[3] > H - 6;
      const discs = [...want.filter((w) => w.solid), ...big].map((w) => [w.x - w.r, w.y - w.r, w.x + w.r, w.y + w.r, w.id]), over = (r, id) => discs.some((k) => k[4] !== id && r[0] < k[2] && r[2] > k[0] && r[1] < k[3] && r[3] > k[1]);
      for (const w of want) {
        let t = this.all.get(w.id); if (!t || t.key !== w.key) { t?.e.remove(); t?.w?.remove(); const e = w.make(); e.className = `b3-tag ${w.cls}`; e.style.setProperty('--c', w.c); labels.append(e); t = { e, key: w.key, w: w.lead ? svg('path') : null, slot: null, h1: 0, bw: 0, bh: 0, side: 0, op: -1 }; if (t.w) { t.w.style.setProperty('--c', w.c); wires.append(t.w); } this.all.set(w.id, t); snug(e); t.bw = Math.ceil(e.offsetWidth); t.bh = Math.ceil(e.offsetHeight); t.h1 = e.firstChild.offsetHeight ?? 0; e.style.opacity = 0; on(e, 'click', () => choose(w.id)); }
        if (!t.bw) continue; let ox = w.x - centre[0], oy = w.y - centre[1]; if (!t.side || Math.abs(ox) > 26) t.side = ox < 0 ? -1 : 1;
        const base = w.lead ? Math.atan2(clamp(oy, -Math.abs(ox) * 1.6 - 14, Math.abs(ox) * 1.6 + 14), Math.abs(ox) + 1) : 0;
        const spot = (s) => {
          const sd = s.flip ? -t.side : t.side; if (w.lead) { const a = base * 0.8 + ANGLES[s.a], l = (w.r + (small() ? 16 : 34)) * REACH[s.d], x = w.x + sd * Math.max(w.r * 1.25 + 12, Math.cos(a) * l), y = w.y + Math.sin(a) * l; return { x, y, sd, r: [sd > 0 ? x : x - t.bw, y - t.h1, sd > 0 ? x + t.bw : x, y - t.h1 + t.bh] }; }
          const g = w.r + 5, q = s.a === 0 ? [g, -t.bh / 2] : s.a === 1 ? [-g - t.bw, -t.bh / 2] : s.a === 2 ? [-t.bw / 2, -g - t.bh] : [-t.bw / 2, g]; return { x: w.x, y: w.y, sd, r: [w.x + q[0], w.y + q[1], w.x + q[0] + t.bw, w.y + q[1] + t.bh] };
        };
        const okAt = (s, stay) => { const p = spot(s); if (stay) return out(p.r) || hit(p.r) || over(p.r, w.id) || legs.some((l) => cut(l, p.r)) ? null : p; if (out(p.r) || (s.o && round(p.r)) || hit(p.r) || over(p.r, w.id) || legs.some((l) => cut(l, p.r)) || (w.lead && (kept.some((k) => cut([w.x, w.y, p.x, p.y], k)) || legs.some((l) => cross(l, [w.x, w.y, p.x, p.y]))))) return null; return p; }; let got = t.slot && okAt(t.slot, true), moved = false;
        if (!got || (t.slot.n > 0 && clock - t.since > 7)) { const was = got; let n = 0, best = null, bs = null; if (w.lead) { for (const o of w.outer ? [true, false] : [false]) for (const flip of o && !small() ? [false] : [false, true]) for (let d = 0; d < (o ? (w.must || w.cls === 'region' ? REACH.length : 5) : 4) && !best; d++) for (let a = 0; a < ANGLES.length; a++) { const s = { a, d, flip, o, n: n++ }; if ((best = okAt(s))) { bs = s; break; } } } else for (let a = 0; a < 4; a++) { const s = { a, d: 0, n: a }; if ((best = okAt(s))) { bs = s; break; } }
          if (best && (!was || bs.n < t.slot.n - 5)) { got = best; t.slot = bs; moved = true; } t.since = clock; }
        if (!got && w.must) { let best = null, bd = 1e9; for (let y = 8 + t.h1; y < H - t.bh; y += 12) for (let x = 8; x < W - t.bw - 6; x += 16) { const r = [x, y - t.h1, x + t.bw, y - t.h1 + t.bh], d = Math.hypot(x + t.bw / 2 - w.x, y - w.y); if (d < bd && !hit(r) && !over(r, w.id)) { bd = d; const sd = x + t.bw / 2 > w.x ? 1 : -1; best = { x: sd > 0 ? x : x + t.bw, y, sd, r }; } } got = best; t.slot = null; }
        if (!got) { t.slot = null; continue; } live.add(w.id); kept.push([got.r[0] - 5, got.r[1] - 3, got.r[2] + 5, got.r[3] + 3]); if (w.lead) legs.push([w.x, w.y, got.x, got.y]);
        t.e.style.transform = `translate(${got.r[0].toFixed(1)}px,${got.r[1].toFixed(1)}px)`; t.e.classList.toggle('left', got.sd < 0); if (moved && !calm() && t.op > 0) { t.e.animate([{ opacity: 0 }, { opacity: w.light }], 260); t.w?.animate([{ opacity: 0 }, { opacity: 1 }], 260); } if (Math.abs(t.op - w.light) > 0.02) { t.e.style.opacity = t.op = w.light; if (t.w) t.w.style.opacity = w.light; }
        if (t.w) { const dx = got.x - w.x, dy = got.y - w.y, l = Math.hypot(dx, dy) || 1, k = Math.min(1, (w.r * 1.42) / l); t.w.setAttribute('d', `M${(w.x + dx * k).toFixed(1)} ${(w.y + dy * k).toFixed(1)}L${got.x.toFixed(1)} ${got.y.toFixed(1)}H${(got.sd > 0 ? got.r[2] : got.r[0]).toFixed(1)}`); }
      }
      for (const [id, t] of this.all) if (!live.has(id)) { if (t.op !== 0) { t.e.style.opacity = t.op = 0; if (t.w) t.w.style.opacity = 0; } t.e.style.visibility = 'hidden'; if (!want.some((w) => w.id === id)) { t.e.remove(); t.w?.remove(); this.all.delete(id); } } else if (t.e.style.visibility) t.e.style.visibility = '';
    },
  };
  function names(see) {
    const want = [], big = [], f = focus();
    if (mode === 'agents') for (const n of A.nodes) {
      const s = n.s; if (!s) continue; const big = n.kind === 'account', helper = n.kind === 'helper', mine = f && f.a.id === n.a.id, close = camera.position.distanceTo(turn.target) < fit * 0.75; if (!big && !helper && n !== f && !(mine && chosen && !small()) && !close) { if (n.kind !== 'item' || small()) continue; } if (chosen && !big && !mine) continue;
      if (small() && helper && f && !mine) continue; const line = big ? doing(n.a, small() ? 46 : 74) : helper ? brief(n.h.done ? 'Finished' : n.h.last || 'Helper', small() ? 26 : 44) : n.kind === 'item' ? '' : brief(n.f.text, 46);
      want.push({ id: n.id, key: `${n.name}|${line}|${n.st}`, cls: big ? 'big' : helper ? 'mid' : 'low', c: `rgb(${n.c.map((v) => Math.round(v * 255)).join(' ')})`, x: s[0], y: s[1], r: Math.max(5, s[3]), solid: big || helper, lead: true, outer: big || helper, must: big, light: (f && !mine ? 0.35 : 1) * mix(big ? 0.9 : 0.7, 1, s[2]), pri: (n === f ? 1e4 : 0) + (big ? 1e3 : helper ? 1e2 : n.kind === 'item' ? 50 : 10) + s[2] * 5, make: () => el('div', {}, el('b', {}, n.name), line && el('span', { className: 'b3-box' }, big && el('i', { className: 'b3-dot', c: STATES[n.st][1] }), el('span', {}, line))) });
    } else {
      const room = small() ? 4 : 8, zoomed = fit / camera.position.distanceTo(turn.target);
      if (!f && !only && how2 === 'web' && zoomed < 1.3) for (const g of N.groups) { if (group && g.k.name !== group) continue; const p = all.on(g.k.at, 1.0), s = see(p); want.push({ id: `group:${g.k.name}`, key: `${g.nodes.length}`, cls: 'region', outer: true, c: g.k.colour, x: s[0], y: s[1], r: 4, lead: true, must: false, light: (hits ? 0.4 : 1) * mix(0.75, 1, s[2]), pri: 500 + s[2] * 100, make: () => el('div', {}, el('b', {}, icon(g.k.icon), g.k.name), !small() && el('span', { className: 'b3-box' }, el('span', {}, many(g.nodes.length, 'note')))) }); }
      const near = f && nearOf(f), pool = [];
      for (const n of N.nodes) { const s = n.s; if (!s || !visible(n) || n.lit < 0.3) continue; const must = n === f, part = near?.has(n) || f?.near.has(n), hit = hits?.has(n.id); if (f && !must && !part) continue; const v = (must ? 1e5 : 0) + (hit ? 1e3 : 0) + (n.kind === 'folder' ? 300 - n.deep * 20 : 0) + (n.deg ?? 0) * 6 * (0.4 + 0.6 * s[2]) + s[2] * 10; if (!f && !hit && n.kind !== 'folder' && (v < (small() ? 62 : 44) / zoomed ** 2 || s[2] < 0.35)) continue; pool.push([v, n, s]); }
      for (const n of N.nodes) if (n.s && n.s[3] > 7 && n.s[2] > 0.2 && n.lit > 0.3) big.push({ id: n.id, x: n.s[0], y: n.s[1], r: n.s[3] }); // a name never lies on another big dot
      big.sort((a, b) => b.r - a.r).splice(60); pool.sort((a, b) => b[0] - a[0]); for (const [v, n, s] of pool.slice(0, f || hits ? room * 1.6 : room * clamp(zoomed ** 2, 1, 5))) { const full = n === f, name = brief(n.name, small() ? 28 : full ? 44 : 38); want.push({ id: n.id, key: `${full}|${name}`, cls: `note ${full ? 'on' : ''}`, c: `rgb(${n.c.map((x) => Math.round(x * 255)).join(' ')})`, x: s[0], y: s[1], r: Math.max(4, s[3]), solid: full, lead: false, must: false, light: mix(0.72, 1, s[2]), pri: v, make: () => el('div', {}, el('span', {}, name)) }); }
    }
    want.sort((a, b) => b.pri - a.pri); tags.place(want, big);
  }

  // ---------- one frame
  let frame = 0, clock = 0, last = 0, drawnAt = 0, seenOn = true; const regs = Array.from({ length: REGIONS }, () => ({ at: [0, 0, 0], c: [0.4, 0.55, 0.8], e: -1 })), glowTo = () => (mode === 'agents' ? 1.12 : 0.9);
  function regions() {
    const f = focus(); let to;
    if (mode === 'agents') to = A.nodes.filter((n) => n.kind === 'account').slice(0, REGIONS).map((n) => ({ at: [n.x * 0.95, n.y * 0.95, n.z * 0.95], c: mix3(n.c, [0.55, 0.68, 0.9], 0.12), e: (0.16 + 0.62 * n.e) * (f && f.a.id !== n.a.id ? 0.45 : 1) }));
    else to = N.groups.slice(0, REGIONS).map((g) => ({ at: inside.on(g.k.at, 0.72), c: mix3(rgb(g.k.colour), [0.35, 0.55, 1], 0.42), e: group === g.k.name ? 0.85 : group || f || hits ? 0.2 : 0.5 }));
    if (!to.length) to = [{ at: [0, 0, 0], c: [0.4, 0.58, 0.9], e: 0.45 }]; return to;
  }
  function draw(now) {
    frame = 0; if (dead) return; if (document.hidden || !seenOn || !W) { last = 0; return; }
    const dt0 = last ? (now - last) / 1000 : 0.016, active = clock < awakeTill || !!tween || held > 0 || !!world().sim, still = calm() || held > 0 || !!hot || !!chosen || clock - touched < 5, moves = !calm();
    const gap = active ? 0 : now - touched0 > 45000 ? 48 : 31; if (gap && now - drawnAt < gap) { frame = requestAnimationFrame(draw); return; }
    const dt = Math.min(0.1, dt0); last = now; if (active && drawnAt && now - drawnAt < 250) { slow.push(now - drawnAt); if (slow.length >= 50) { const m = [...slow].sort((a, b) => a - b)[25]; root.dataset.ms = m.toFixed(1); slow = []; if (m > 27 && level > 0 && api.quality === undefined) { level--; quality(); } } } drawnAt = now; clock += dt; if (moves) U.uTime.value = clock; else U.uTime.value = 100; const k = calm() ? 1 : 1 - Math.exp(-dt * 7), w = world(); let busy = false;
    if (uiDirty) { const c = frameBox(), d = Math.hypot(c[0] - centre[0], c[1] - centre[1]); if (d > 1) centre = c; }
    if (w.sim) { const t0 = performance.now(); do w.tick(); while (w.sim && performance.now() - t0 < 6); busy = true; }

    // the camera: a flight, a hand, or its own slow turn
    if (tween) { tween.t = Math.min(1, tween.t + dt / tween.secs); const e = ease(tween.t), [r, p, y] = [0, 1, 2].map((i) => mix(tween.from[i], tween.to[i], e)); turn.target.lerpVectors(tween.a, tween.b, e); camera.position.set(r * Math.sin(p) * Math.sin(y), r * Math.cos(p), r * Math.sin(p) * Math.cos(y)).add(turn.target); camera.lookAt(turn.target); if (tween.t >= 1) { tween = null; turn.enabled = true; turn.update(); } busy = true; }
    else {
      const want = still ? 0 : 1; spin += (want - spin) * (1 - Math.exp(-dt * 2)); if (spin > 0.01) { let sp = 0.075; if (mode === 'agents') { const yaw = Math.atan2(camera.position.x - turn.target.x, camera.position.z - turn.target.z), h = Math.atan2(HOME.agents[0], HOME.agents[2]); let o = yaw - h; o = Math.atan2(Math.sin(o), Math.cos(o)); if (o > 0.42) sway = -1; if (o < -0.42) sway = 1; swaying += (sway - swaying) * (1 - Math.exp(-dt * 1.2)); sp = 0.06 * swaying; } V.copy(camera.position).sub(turn.target).applyAxisAngle(UP, sp * spin * dt); camera.position.copy(V).add(turn.target); } // to and fro with the accounts, so their names stay on your side
      if (turn.update()) busy = true;
    }
    for (const i of [0, 1]) { const to = centre[i] - [W, H][i] / 2; if (Math.abs(to - shift[i]) > 0.3) { shift[i] += (to - shift[i]) * k; busy = true; } } camera.setViewOffset(W, H, -shift[0], -shift[1], W, H); camera.updateMatrixWorld(); skyU.uAt.value.set((centre[0] / W) * 2 - 1, 1 - (centre[1] / H) * 2); skyU.uWide.value = Math.min(1.6, W / H);
    const dist = camera.position.distanceTo(turn.target), tan = Math.tan((camera.fov * Math.PI) / 360), px = H / 2 / tan; U.uPx.value = px * gl.getPixelRatio(); U.uSize.value.set(W * gl.getPixelRatio(), H * gl.getPixelRatio()); U.uNear.value = dist - 0.75; U.uDeep.value = dist + 1.05;
    const see = (p) => { V.set(p[0], p[1], p[2]).applyMatrix4(camera.matrixWorldInverse); const d = -V.z; V.applyMatrix4(camera.projectionMatrix); return [((V.x + 1) / 2) * W, ((1 - V.y) / 2) * H, clamp(1 - (d - dist + 0.8) / 1.8, 0, 1), 0, d]; };

    // colours of the brain
    const to = regions(); regs.forEach((r, i) => { const t = to[i]; if (t) { if (r.e < 0) Object.assign(r, { at: [...t.at], c: [...t.c], e: 0 }); r.at = mix3(r.at, t.at, k * 0.5); r.c = mix3(r.c, t.c, k * 0.5); r.e = mix(r.e, t.e, k * 0.5); } else r.e = r.e > 0.02 ? mix(r.e, 0, k) : -1; U.uReg.value.set([...r.at, r.e], i * 4); U.uCol.value.set(r.c, i * 3); });
    U.uTight.value = mix(U.uTight.value, mode === 'agents' ? 3.4 : 5.5, k); U.uGlow.value = mix(U.uGlow.value, (shape ? 1 : 0) * (mode === 'notes' && (chosen || only) ? 0.5 : glowTo()), k * 0.6); SKIES[mode].forEach((c, i) => { const v = i ? skyU.uOut.value : skyU.uIn.value; v.lerp(V.set(...c), k * 0.6); });

    // dots, far ones first
    const f = focus(), ns = w.nodes; if (f !== lastFocus) { lastFocus = f; busy = true; }
    for (const n of ns) { const lit = litOf(n, f); if (!n.p) n.p = n.up?.p && how2 === 'tree' ? [...n.up.p] : [n.x * 0.5, n.y * 0.5, n.z * 0.5]; const m = Math.abs(n.x - n.p[0]) + Math.abs(n.y - n.p[1]) + Math.abs(n.z - n.p[2]); if (m > 0.002) busy = true; const q = calm() ? 1 : k * 0.8; n.p[0] += (n.x - n.p[0]) * q; n.p[1] += (n.y - n.p[1]) * q; n.p[2] += (n.z - n.p[2]) * q; if (Math.abs(lit - n.lit) > 0.01) busy = true; n.lit += (lit - n.lit) * k; n.size += (1 - n.size) * k; n.s = see(n.p); n.s[3] = (n.r * n.size * px) / n.s[4]; }
    const order = [...ns].sort((a, b) => b.s[4] - a.s[4]), ls = mode === 'agents' ? A.links : how2 === 'tree' ? [...N.treeLinks, ...(f ? N.links.filter((l) => l.a === f || l.b === f) : [])] : N.links; room(ls.length, order.length); const g = dots.geometry.attributes, h = lines.geometry.attributes;
    order.forEach((n, i) => { const me = n === f, fl = n.flash !== undefined && clock - n.flash < 1.6 ? 1 - (clock - n.flash) / 1.6 : 0; if (fl) busy = true; g.position.array.set(n.p, i * 3); g.tone.array.set(n.c, i * 3); g.ring.array.set(n.ring ?? n.c, i * 3); g.look.array.set([n.r * n.size * (me ? 1.18 : 1) * (1 + 0.25 * fl), n.lit, n.glyph, n.form], i * 4); g.more.array.set([(n.halo ?? 0.4) * (me ? (n.kind === 'account' ? 0.45 : 1) : 1) + fl * 1.2, calm() ? 0 : n.beat ?? 0, n.ring ? 1 : 0, me ? 1 : 0], i * 4); });
    ls.forEach((l, i) => {
      const a = l.a.p, b = l.b.p, on = f && (l.a === f || l.b === f); let v, wd, flow, bow; if (mode === 'agents') { v = l.v * Math.min(l.a.lit, l.b.lit); wd = l.w; flow = l.flow; bow = 0.93; } else { v = Math.min(l.a.lit, l.b.lit); v = on ? (0.95 * v) / Math.max(1, Math.sqrt(nearOf(f).size / 9)) : v * v * (l.tree ? 0.5 : 0.4); wd = on ? 0.0085 : l.tree ? 0.006 : 0.0045; flow = on && !calm() ? 0.32 * (l.a === f ? 1 : -1) : 0; bow = l.tree ? 0.96 : 0.8; }
      h.a.array.set(a, i * 3); h.b.array.set(b, i * 3); h.mid.array.set([((a[0] + b[0]) / 2) * bow, ((a[1] + b[1]) / 2) * bow, ((a[2] + b[2]) / 2) * bow], i * 3); h.ca.array.set(on ? mix3(l.a.c, WHITE, 0.3) : l.a.c, i * 3); h.cb.array.set(on ? mix3(l.b.c, WHITE, 0.3) : l.b.c, i * 3); h.look.array.set([v, wd, calm() ? 0 : flow, l.phase ?? (hash(l.id) % 100) / 100], i * 4); h.kick.array.set([calm() ? -9 : l.kick, l.dir], i * 2);
    });
    for (const a of [...Object.keys(NODE).map((x) => g[x]), ...Object.keys(LINK).map((x) => h[x])]) a.needsUpdate = true; dots.geometry.setDrawRange(0, order.length); lines.geometry.instanceCount = ls.length;
    names(see); if (composer) composer.render(dt); else { gl.clear(); gl.render(scene, camera); }
    if (busy) awakeTill = Math.max(awakeTill, clock + 0.25); root.dataset.ready = shape && !w.sim && !tween && !busy ? '1' : '';
    if (moves || busy || active) frame = requestAnimationFrame(draw); else last = 0;
  }
  const UP = new Vector3(0, 1, 0); let swaying = 1, lastFocus = null, touched0 = performance.now();
  function wake(s = 0.5) { awakeTill = Math.max(awakeTill, clock + s); if (!frame && !dead) frame = requestAnimationFrame(draw); }

  // ---------- hands and keys
  const at = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function pick([x, y], finger) { let best = null, most = 1e9; for (const n of world().nodes) { if (!n.s || !visible(n) || n.lit < 0.08) continue; const d = Math.max(0, Math.hypot(n.s[0] - x, n.s[1] - y) - n.s[3]), v = d - n.s[2] * 6 - n.s[3] * 0.15 + (n.lit < 0.3 ? 8 : 0); if (d < (finger ? 18 : 9) && v < most) { most = v; best = n; } } return best; }
  let down = null; const free = (e) => e.target === canvas || e.target === stage;
  on(stage, 'pointerdown', (e) => { touched = clock; touched0 = performance.now(); if (!free(e)) return; held++; if (tween) { tween = null; turn.enabled = true; } down = held === 1 ? [e.clientX, e.clientY, performance.now()] : null; stage.focus({ preventScroll: true }); wake(1); }, { capture: true });
  const lift = (e) => { if (!held) return; held = 0; touched = clock; wake(1.5); if (e.type === 'pointerup' && down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 7 && performance.now() - down[2] < 600) { const n = pick(at(e), e.pointerType !== 'mouse'); if (n) choose(n.id); else if (chosen) choose(null); } down = null; };
  on(window, 'pointerup', lift); on(window, 'pointercancel', lift);
  on(stage, 'dblclick', (e) => { if (free(e)) openIt(pick(at(e), true)); });
  on(stage, 'pointermove', (e) => { if (e.pointerType !== 'mouse' || held) return; const n = free(e) ? pick(at(e)) : null, id = n?.id ?? null; if (id !== hot) { hot = id; canvas.style.cursor = stage.style.cursor = id ? 'pointer' : ''; wake(0.6); } });
  on(stage, 'pointerleave', () => { if (hot) { hot = null; wake(0.6); } });
  on(stage, 'wheel', (e) => { touched = clock; touched0 = performance.now(); if (tween) { tween = null; turn.enabled = true; } wake(1.5); if (!free(e)) e.stopPropagation(); }, { capture: true, passive: true });
  on(stage, 'keydown', (e) => {
    if (e.key === 'Escape') { if (chosen) choose(null); else reset(); return; } if (e.target !== stage) return; const step = { ArrowLeft: [-0.22, 0, 1], ArrowRight: [0.22, 0, 1], ArrowUp: [0, -0.16, 1], ArrowDown: [0, 0.16, 1], '+': [0, 0, 0.82], '=': [0, 0, 0.82], '-': [0, 0, 1.22] }[e.key]; if (!step) { if (e.key === 'Enter' && chosen) openIt(world().by.get(chosen)); return; }
    e.preventDefault(); touched = clock; const [r, p, y] = ball(V.copy(camera.position).sub(turn.target)), th = y + step[0], ph = clamp(p + step[1], 0.4, 2.5); moveTo(turn.target.clone(), [Math.sin(ph) * Math.sin(th), Math.cos(ph), Math.sin(ph) * Math.cos(th)], clamp(r * step[2], turn.minDistance, turn.maxDistance), 0.3);
  });
  on(document, 'visibilitychange', () => wake(1)); on(calmQ, 'change', () => wake(1)); on(canvas, 'webglcontextlost', (e) => { e.preventDefault(); cancelAnimationFrame(frame); frame = 0; }); on(canvas, 'webglcontextrestored', () => wake(1));
  const size = () => { const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h || (w === W && h === H)) return; const first = !W; W = w; H = h; camera.aspect = W / H; camera.updateProjectionMatrix(); wires.setAttribute('viewBox', `0 0 ${W} ${H}`); quality(); centre = frameBox(); if (first) { shift = [centre[0] - W / 2, centre[1] - H / 2]; camera.position.set(...unit(HOME[mode])).multiplyScalar(fit * (calm() ? 1 : 1.5)).add(MID); turn.target.copy(MID); moveTo(MID, HOME[mode], fit, 1.6); } else if (chosen) choose(chosen); else if (!hits) moveTo(MID, V.copy(camera.position).sub(turn.target).toArray(), fit, 0.4); wake(3); };
  const ro = new ResizeObserver(size); ro.observe(stage); const ui = new ResizeObserver(() => { uiDirty = true; wake(0.3); }); for (const e of [top, foot, card]) ui.observe(e);
  const io = new IntersectionObserver((es) => { seenOn = es.at(-1).isIntersecting; if (seenOn) wake(0.5); }); io.observe(stage);

  function update() { if (dead) return; readAgents(); readNotes(); wake(0.5); }
  setShape('web'); setMode('agents'); update(); size();
  return {
    update, setMode, mark(ids) { if (dead) return; marked = ids && new Set(ids); found(); }, select(id) { if (dead) return; if (!id) return choose(null); if (id === chosen) return; update(); const m = A.by.has(id) ? 'agents' : N.by.has(id) ? 'notes' : null; if (!m) return; if (m !== mode) setMode(m, id); else choose(id); },
    unmount() {
      if (dead) return; dead = true; cancelAnimationFrame(frame); off.abort(); ro.disconnect(); ui.disconnect(); io.disconnect(); A.sim?.stop(); N.sim?.stop(); turn.dispose(); tags.clear();
      scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); sheet.t.dispose(); composer?.passes.forEach((p) => p.dispose?.()); composer?.dispose(); gl.dispose(); gl.forceContextLoss(); root.remove();
    },
    look: () => ({ mode, level, chosen, ms: Number(root.dataset.ms) || null, nodes: world().nodes.map((n) => ({ id: n.id, kind: n.kind, x: n.s?.[0], y: n.s?.[1], r: n.r, p: [n.x, n.y, n.z] })) }), // for the tests
  };
}
