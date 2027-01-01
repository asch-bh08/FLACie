// The feature list is true: every entry is whole, there is one of each, and what it names is still in the code.
//   node --test squad/demo/features.test.mjs         check
//   node squad/demo/features.test.mjs --write        after a change in features.json: make features.js (what the page reads) again
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../..'), WEB = 'ipodsync/src';
const AT = { app: `${WEB}/FLACie.App/Components`, server: `${WEB}/FLACie.Server`, wwwroot: `${WEB}/FLACie.Server/wwwroot`, core: `${WEB}/FLACie.Core`, retro: `${WEB}/FLACie.Retro/Components`, phone: 'android/app/src/main/java/com/ipodemu' };
const list = JSON.parse(fs.readFileSync(path.join(HERE, 'features.json'), 'utf8'));
// a page opened from a folder may not read a .json file, so the page gets the same list as a script
const script = `// Made from features.json by features.test.mjs --write: edit there, not here.\nwindow.FEATURES = ${JSON.stringify(list.map(({ code, ...f }) => f)).replaceAll('},{', '},\n{')};\n`;

if (process.argv.includes('--write')) fs.writeFileSync(path.join(HERE, 'features.js'), script);
else {
  const seen = new Map(), read = (f) => seen.get(f) ?? seen.set(f, fs.readFileSync(path.join(ROOT, f), 'utf8')).get(f);
  const pages = (dir) => fs.readdirSync(path.join(ROOT, dir), { recursive: true }).filter((f) => f.endsWith('.razor')).flatMap((f) => [...read(path.join(dir, f)).matchAll(/^@page "([^"]+)"/gm)].map((m) => m[1]));

  test('every entry has all its fields, and nothing else', () => {
    for (const f of list) {
      for (const k of ['category', 'name', 'text', 'where']) assert.ok(typeof f[k] === 'string' && f[k].trim() === f[k] && f[k], `${f.name}: ${k} is empty`);
      assert.match(f.text, /[.?]$/, `${f.name}: the sentence has no end`);
      assert.ok(typeof f.web === 'boolean' && typeof f.phone === 'boolean' && (f.web || f.phone), `${f.name}: on the web, the phone or both?`);
      assert.deepEqual(Object.keys(f).filter((k) => !['category', 'name', 'text', 'web', 'phone', 'where', 'route', 'code'].includes(k)), []);
    }
  });
  test('no feature is there twice', () => {
    for (const k of ['name', 'text']) { const all = list.map((f) => f[k].toLowerCase()); assert.deepEqual(all.filter((x, i) => all.indexOf(x) !== i), []); }
  });
  test('a category stands in one piece', () => {
    const runs = list.map((f) => f.category).filter((c, i, a) => c !== a[i - 1]); assert.equal(new Set(runs).size, runs.length);
  });
  test('the pages it names exist', () => {
    const real = new Set([AT.app, `${AT.server}/Components`, AT.retro].flatMap(pages));
    assert.deepEqual(list.filter((f) => f.route && !real.has(f.route)).map((f) => `${f.name}: ${f.route}`), []);
  });
  test('the code it points to is there, on the web and on the phone', () => {
    const gone = [];
    for (const f of list) for (const side of ['web', 'phone']) {
      const at = f.code[side]; assert.equal(f[side], at !== undefined, `${f.name}: ${side} says ${f[side]}, its code says otherwise`);
      if (!at) continue;
      const [, root, file, words] = /^(\w+):([^#]+)#(.+)$/.exec(at); assert.equal(root === 'phone', side === 'phone', `${f.name}: ${at}`);
      if (!fs.existsSync(path.join(ROOT, AT[root], file)) || !read(path.join(AT[root], file)).includes(words)) gone.push(`${f.name}: ${at}`);
    }
    assert.deepEqual(gone, []);
  });
  test('the page reads the same list', () => assert.equal(fs.readFileSync(path.join(HERE, 'features.js'), 'utf8').replaceAll('\r\n', '\n'), script, 'run: node squad/demo/features.test.mjs --write'));
}
