// Writes design/tokens.json into the web's kit.css (between the tokens markers) and the phone's KitTokens.kt, so both apps draw from one set of
// numbers (owner, 29 Nov: "one app"). `--check`: exit 1 when either file is not what tokens.json makes (nothing is written).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const all = JSON.parse(fs.readFileSync(path.join(root, 'design/tokens.json'), 'utf8'));
// the same look and feel on both, each the best for its platform (owner, 29 Nov): "web" / "phone" may change a number for that side only
const merge = (a, b) => { if (!b) return a; const o = Array.isArray(a) ? [...a] : { ...a }; for (const [k, v] of Object.entries(b)) o[k] = v && typeof v === 'object' && !Array.isArray(v) ? merge(a?.[k] ?? {}, v) : v; return o; };
const forSide = (side) => merge(all, all[side]);
let t = forSide('web');
const CSS = path.join(root, 'ipodsync/src/FLACie.Server/wwwroot/kit.css');
const KT = path.join(root, 'android/app/src/main/java/com/ipodemu/player/KitTokens.kt');
const START = '/* tokens: start (made by design/gen.mjs from design/tokens.json: edit there) */', END = '/* tokens: end */';

// the one type hierarchy (tokens.json "type"): a size and a family per role, for each side
const roles = () => Object.entries(all.type).filter(([k, v]) => v && typeof v === 'object' && k !== 'families');
const typeVars = (side) => roles().map(([k, v]) => `--k-type-${k}: ${v[side]}px; --k-type-${k}-family: '${all.type.families[v.family]}';${v.weight ? ` --k-type-${k}-weight: ${v.weight};` : ''}`).join(' ');
const typeKt = () => '/** The type hierarchy (phone sizes in sp): ' + roles().map(([k]) => k).join(', ') + '. */\n    ' + roles().map(([k, v]) => `const val TYPE_${k.toUpperCase()} = ${v.phone}f`).join('; ');

function css() {
  const r = t.radius, b = t.sizes.big, g = t.sizes.tight, tb = t.transport.big, tt = t.transport.tight, tr = t.transport.radius;
  const trow = (x) => `--t-toggle-w: ${x.toggle[0]}px; --t-toggle-h: ${x.toggle[1]}px; --t-skip-w: ${x.skip[0]}px; --t-skip-h: ${x.skip[1]}px; --t-play-w: ${x.play[0]}px; --t-play-h: ${x.play[1]}px; --t-icon: ${x.icon}px; --t-play-icon: ${x.playIcon}px;`;
  const sizes = (s, x) => `--k-btn: ${s.main}px; --k-btn-sm: ${s.small}px; --k-slot: ${s.slot}px; --k-icon: ${s.icon}px; --k-row: ${s.row}px; --k-row-cover: ${s.cover}px;\n` +
    `    --t-toggle-w: ${x.toggle[0]}px; --t-toggle-h: ${x.toggle[1]}px; --t-skip-w: ${x.skip[0]}px; --t-skip-h: ${x.skip[1]}px; --t-play-w: ${x.play[0]}px; --t-play-h: ${x.play[1]}px; --t-icon: ${x.icon}px; --t-play-icon: ${x.playIcon}px;`;
  return [START,
    ':root {',
    `  --k-r-btn: ${r.button}px; --k-r-btn-sm: ${r.buttonSmall}px; --k-r-slot: ${r.slot}px; --k-r-card: ${r.card}px; --k-r-fmt: ${r.format}px; --k-r-cover: ${r.cover}px; --k-r-in-card: ${r.inCard}px; --k-r-cover-in-row: ${r.coverInRow}px;`,
    `  ${typeVars('web')}`,
    `  --k-space-page: ${all.space.page.web}px; --k-space-section: ${all.space.section.web}px; --k-space-card: ${all.space.card}px; ${all.space.gaps.map((v, i) => `--k-gap-${i + 1}: ${v}px;`).join(' ')}`,
    `  --k-touch: ${t.touch}px; --k-press: ${t.state.press}; --k-press-icon: ${t.state.pressIcon}; --k-disabled: ${t.state.disabled}; --k-title-size: ${t.text.title}px; --k-section-size: ${t.text.section}px; --k-body: ${t.text.body}px; --k-small: ${t.text.small}px; --k-label-size: ${t.text.label}px; --k-label-track: ${t.text.labelTracking}em;`,
    `  --m-quick: ${all.motion.quick}ms; --m-open: ${all.motion.open}ms; --m-page: ${all.motion.page}ms; --m-ease: cubic-bezier(${all.motion.ease.join(', ')}); --m-out: cubic-bezier(${all.motion.exit.join(', ')});`,
    `  --k-chip-px: ${t.chip.padX}px; --k-chip-gap: ${t.chip.gap}px; --k-chip-text: ${t.chip.text}px; --k-chip-icon: ${t.chip.icon}px; --k-row-gap: ${t.row.gap}px; --k-r-row: ${t.row.radius}px; --k-row-px: ${t.row.padX}px; --k-glass: ${t.glass.fill}; --k-rim: ${t.glass.rim};`,
    `  --k-fmt-hires: ${all.formatColour.hires}; --k-fmt-lossless: ${all.formatColour.lossless}; --k-fmt-lossy: ${all.formatColour.lossy};`,
    `  --t-r-toggle: ${tr.toggle}px; --t-r-skip: ${tr.skip}px; --t-r-play: ${tr.play}px; --t-on-tint: ${Math.round(t.transport.onTint * 100)}%;`,
    `  ${sizes(b, tb)}`,
    '}',
    `@media (max-width: ${t.tight.belowWidth - 1}px), (max-height: ${t.tight.belowHeight - 1}px) {`,
    `  :root { ${sizes(g, tt)} }`,
    '}',
    `@media (max-height: ${t.tight.shortBelowHeight - 1}px) {`,
    `  :root { ${trow(t.transport.short)} }`,
    '}',
    END].join('\n');
}

// "#rrggbbaa" -> 0xAARRGGBB for Kotlin's Color
const argb = (h) => { const x = h.replace('#', ''); const a = x.length === 8 ? x.slice(6) : 'ff'; return '0x' + (a + x.slice(0, 6)).toUpperCase(); };
function kotlin() {
  t = forSide('phone');
  const r = t.radius, tr = t.transport.radius;
  const sz = (s) => `KitSizes(main = ${s.main}.dp, small = ${s.small}.dp, slot = ${s.slot}.dp, icon = ${s.icon}.dp, row = ${s.row}.dp, cover = ${s.cover}.dp, coverR = ${r.coverInRow}.dp)`;
  const tp = (x) => `TransportSizes(toggleW = ${x.toggle[0]}.dp, toggleH = ${x.toggle[1]}.dp, skipW = ${x.skip[0]}.dp, skipH = ${x.skip[1]}.dp, playW = ${x.play[0]}.dp, playH = ${x.play[1]}.dp, icon = ${x.icon}.dp, playIcon = ${x.playIcon}.dp)`;
  return `// Made by design/gen.mjs from design/tokens.json: edit there, not here (the web's kit.css takes the same numbers).
package com.ipodemu.player

import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/** The play row's pieces at one size step (fixed sizes: never stretched to fill the row). */
class TransportSizes(val toggleW: Dp, val toggleH: Dp, val skipW: Dp, val skipH: Dp, val playW: Dp, val playH: Dp, val icon: Dp, val playIcon: Dp)

object KitTokens {
    val rButton = ${r.button}.dp; val rButtonSmall = ${r.buttonSmall}.dp; val rSlot = ${r.slot}.dp; val rCard = ${r.card}.dp; val rFormat = ${r.format}.dp; val rCover = ${r.cover}.dp; val rInCard = ${r.inCard}.dp; val rCoverInRow = ${r.coverInRow}.dp
    val touch = ${t.touch}.dp
    const val PRESS = ${t.state.press}f
    const val PRESS_ICON = ${t.state.pressIcon}f
    const val DISABLED = ${t.state.disabled}f
    /** The everyday moves in ms, as the web's --m-quick, --m-open and --m-page: going away or answering a press; a menu or pop-up; a page, sheet or list's rows. */
    const val MOTION_QUICK_MS = ${all.motion.quick}; const val MOTION_OPEN_MS = ${all.motion.open}; const val MOTION_PAGE_MS = ${all.motion.page}
    const val TIGHT_BELOW_W = ${t.tight.belowWidth}f; const val TIGHT_BELOW_H = ${t.tight.belowHeight}f
    val big = ${sz(t.sizes.big)}
    val tight = ${sz(t.sizes.tight)}
    val transportBig = ${tp(t.transport.big)}
    val transportTight = ${tp(t.transport.tight)}
    /** A phone on its side (shorter than ${t.tight.shortBelowHeight} dp). */
    val transportShort = ${tp(t.transport.short)}
    const val SHORT_BELOW_H = ${t.tight.shortBelowHeight}f
    val rToggle = ${tr.toggle}.dp; val rSkip = ${tr.skip}.dp; val rPlay = ${tr.play}.dp
    const val ON_TINT = ${t.transport.onTint}f
    val chipPadX = ${t.chip.padX}.dp; val chipGap = ${t.chip.gap}.dp; const val CHIP_TEXT = ${t.chip.text}f; val chipIcon = ${t.chip.icon}.dp
    val rowGap = ${t.row.gap}.dp; val rRow = ${t.row.radius}.dp; val rowPadX = ${t.row.padX}.dp
    /** The library mark's colour per format: Hi-Res, lossless, lossy (the web's --k-fmt-*). */
    val fmtHiRes = androidx.compose.ui.graphics.Color(${argb(all.formatColour.hires)}); val fmtLossless = androidx.compose.ui.graphics.Color(${argb(all.formatColour.lossless)}); val fmtLossy = androidx.compose.ui.graphics.Color(${argb(all.formatColour.lossy)})
    /** The glass under cards, slots and chips (ARGB). */
    val glassFill = androidx.compose.ui.graphics.Color(${argb(t.glass.fill)}); val glassRim = androidx.compose.ui.graphics.Color(${argb(t.glass.rim)})
    /** The five text styles (sp): title and section serif, body and small sans, label mono caps. */
    ${typeKt()}
    /** Spacing (dp): the page's side margin, between sections, inside a card, and the gaps 1-5. */
    val spacePage = ${all.space.page.phone}.dp; val spaceSection = ${all.space.section.phone}.dp; val spaceCard = ${all.space.card}.dp
    val gaps = listOf(${all.space.gaps.map((v) => v + '.dp').join(', ')})
    const val TITLE = ${t.text.title}f; const val SECTION = ${t.text.section}f; const val BODY = ${t.text.body}f; const val SMALL = ${t.text.small}f; const val LABEL = ${t.text.label}f; const val LABEL_TRACK = ${t.text.labelTracking}f
}
`;
}

t = forSide('web'); const cssText = css();
const cssNow = fs.readFileSync(CSS, 'utf8').replace(/\r\n/g, '\n');
const a = cssNow.indexOf(START), z = cssNow.indexOf(END);
if (a < 0 || z < a) { console.error('kit.css has no tokens markers'); process.exit(2); }
const cssNext = cssNow.slice(0, a) + cssText + cssNow.slice(z + END.length);
const ktNow = fs.existsSync(KT) ? fs.readFileSync(KT, 'utf8').replace(/\r\n/g, '\n') : '';
const ktNext = kotlin();
// the files design/icons.json makes (gen-icons.mjs), written or checked like the two above
const { iconOutputs } = await import('./gen-icons.mjs');
const extra = Object.entries(iconOutputs(root)).map(([rel, next]) => {
  const file = path.join(root, rel);
  return { rel, file, now: fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : '', next };
});
if (process.argv.includes('--check')) {
  const stale = [cssNow !== cssNext && 'kit.css', ktNow !== ktNext && 'KitTokens.kt', ...extra.filter((x) => x.now !== x.next).map((x) => path.basename(x.rel))].filter(Boolean);
  if (stale.length) { console.error('out of date with design/: ' + stale.join(', ') + ' (run node design/gen.mjs)'); process.exit(1); }
  console.log('design: web and phone match tokens.json and icons.json');
} else {
  fs.writeFileSync(CSS, cssNext); fs.writeFileSync(KT, ktNext);
  for (const x of extra) fs.writeFileSync(x.file, x.next);
  console.log('wrote kit.css tokens, KitTokens.kt and ' + extra.map((x) => path.basename(x.rel)).join(', '));
}
