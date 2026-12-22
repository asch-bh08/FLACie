// Makes the files in public/vendor again. Needs a scratch folder with: npm i three@0.188.0 d3-force-3d@3.0.9 esbuild@0.28.2,
// and pial_left/right.gii.gz + sulc_left/right.gii.gz from nilearn (nilearn/datasets/data/fsaverage5).
//   node build-vendor.mjs <folder with node_modules> <folder with the .gii.gz files>
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const [mods, data] = process.argv.slice(2), here = path.dirname(fileURLToPath(import.meta.url)), out = path.join(here, '../../public/vendor');
const { buildSync } = createRequire(path.resolve(mods, 'x.js'))('esbuild');
buildSync({ stdin: { contents: fs.readFileSync(path.join(here, 'vendor-entry.js'), 'utf8'), resolveDir: path.resolve(mods) }, bundle: true, minify: true, format: 'esm', target: 'es2022', legalComments: 'inline', outfile: path.join(out, 'three-force.min.js'),
  banner: { js: '/*! three.js 0.188.0 (MIT, three.js authors) and d3-force-3d 3.0.9 with d3-octree, d3-quadtree, d3-binarytree, d3-dispatch, d3-timer (MIT / ISC). Licences: vendor/licences. */' } });

// ---------- the brain. FreeSurfer's space in mm: x right, y front, z up.
const arrays = (f) => {
  const xml = zlib.gunzipSync(fs.readFileSync(path.join(data, f))).toString('latin1');
  return [...xml.matchAll(/<DataArray([\s\S]*?)>[\s\S]*?<Data>([\s\S]*?)<\/Data>/g)].map(([, a, d]) => {
    const get = (k) => new RegExp(`${k}="([^"]*)"`).exec(a)?.[1]; let b = Buffer.from(d.trim(), 'base64'); if (get('Encoding') === 'GZipBase64Binary') b = zlib.inflateSync(b); if (get('Endian') === 'BigEndian') b.swap32();
    const buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.length); return get('DataType') === 'NIFTI_TYPE_INT32' ? new Int32Array(buf) : new Float32Array(buf);
  });
};
const pos = [], shade = [], part = [], tri = [];
const add = (p, s, k) => { pos.push(...p); shade.push(Math.max(0, Math.min(1, s))); part.push(k); };
['left', 'right'].forEach((h, k) => {
  const [p, t] = arrays(`pial_${h}.gii.gz`), [s] = arrays(`sulc_${h}.gii.gz`), at = pos.length / 3, sorted = [...s].sort((a, b) => a - b), lo = sorted[Math.floor(s.length * 0.04)], hi = sorted[Math.floor(s.length * 0.96)];
  for (let i = 0; i < s.length; i++) add([p[i * 3], p[i * 3 + 1], p[i * 3 + 2]], 1 - (s[i] - lo) / (hi - lo), k); // 1 on top of a fold, 0 deep in a groove
  for (const i of t) tri.push(at + i);
});
const range = (k) => { let a = Infinity, b = -Infinity; for (let i = k; i < pos.length; i += 3) { a = Math.min(a, pos[i]); b = Math.max(b, pos[i]); } return [a, b]; };
console.log('cortex mm', range(0), range(1), range(2));
const sheet = (nu, nv, f, k) => { // a closed sheet: u goes round, v from pole to pole
  const at = pos.length / 3; for (let v = 0; v <= nv; v++) for (let u = 0; u < nu; u++) { const [p, s] = f((u / nu) * Math.PI * 2, v / nv); add(p, s, k); }
  for (let v = 0; v < nv; v++) for (let u = 0; u < nu; u++) { const a = at + v * nu + u, b = at + v * nu + ((u + 1) % nu); tri.push(a, a + nu, b, b, a + nu, b + nu); }
};
// The small brain (cerebellum) and the stem are not in that model: made here, sized and placed like in an atlas.
sheet(128, 92, (u, v) => {
  const th = v * Math.PI, d = [Math.sin(th) * Math.cos(u), Math.sin(th) * Math.sin(u), Math.cos(th)], mid = Math.exp(-((d[0] / 0.16) ** 2));
  const wave = 0.5 * Math.sin(u * 3 + th * 2) + 0.35 * Math.sin(u * 7 - th * 5), bands = th * 17 + 1.6 * Math.cos(u * 2) + 1.2 * d[1] + wave, r = Math.pow(Math.abs(Math.sin(bands)), 0.7), k = (0.965 + 0.035 * r + 0.012 * wave) * (1 - 0.13 * mid * (d[1] < 0.2 ? 1 : 0.4));
  return [[d[0] * 53 * k, -63 + d[1] * 30 * k, -43 + d[2] * (d[2] > 0 ? 20 : 25) * k - 4 * Math.abs(d[0])], 0.3 + 0.5 * r * (1 - 0.5 * mid)];
}, 2);
sheet(40, 44, (u, v) => {
  const pons = Math.exp(-(((v - 0.3) / 0.13) ** 2)), end = Math.sqrt(Math.max(0, 1 - Math.max(0, (v - 0.94) / 0.06) ** 2)), r = (12.5 - 6 * v + 4.5 * pons) * end * (v < 0.02 ? 0 : 1);
  return [[Math.cos(u) * r * 1.12, -22 - 23 * v + Math.sin(u) * r + 4 * pons, -8 - 82 * v], 0.35 + 0.4 * pons + 0.25 * Math.abs(Math.sin(v * 40))];
}, 3);

// To the page's space: x to the person's left, y up, z front; the middle of the big brain at 0, 1 = 85 mm.
const n = shade.length, mm = 85, mid = [0, -18, 14], P = new Int16Array(n * 3);
for (let i = 0; i < n; i++) { const [x, y, z] = pos.slice(i * 3, i * 3 + 3); P.set([mid[0] - x, z - mid[2], y - mid[1]].map((v) => Math.round((v / mm) * 16000)), i * 3); }
const T = Uint16Array.from(tri), vol = [0, 0, 0, 0], at = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]; // the volume of each closed part says if its triangles face out
for (let i = 0; i < T.length; i += 3) { const [a, b, c] = [at(T[i]), at(T[i + 1]), at(T[i + 2])]; vol[part[T[i]]] += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]); }
for (let i = 0; i < T.length; i += 3) if (vol[part[T[i]]] < 0) [T[i + 1], T[i + 2]] = [T[i + 2], T[i + 1]];
const head = new Uint32Array([n, tri.length]);
const S = Uint8Array.from(shade, (v) => Math.round(v * 63)).map((v, i) => v | (part[i] << 6)); // 6 bits: fold; 2 bits: which part
const pad = Buffer.alloc((4 - ((8 + P.byteLength + T.byteLength) % 4)) % 4);
fs.writeFileSync(path.join(out, 'brain.bin'), Buffer.concat([Buffer.from(head.buffer), Buffer.from(P.buffer), Buffer.from(T.buffer), pad, Buffer.from(S.buffer)]));
console.log({ points: n, triangles: tri.length / 3 });
