// The one icon set (design/icons.json) written out for each platform: the web's Icon component and the Windows app's (IconSet.g.cs), the picture-in-picture player
// (icons.g.js) and the phone (KitIcons.kt). Used by gen.mjs; returns { file: text } so gen.mjs writes or checks them like the tokens.
import fs from 'node:fs';
import path from 'node:path';

const attrs = (s) => Object.fromEntries([...s.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
const n = (v) => +(+v).toFixed(3);

/** Every shape of an icon as SVG path data, for the phone (which draws path data only): circles and rounded rectangles become arcs. */
export function pathData(svg) {
  const out = [];
  for (const m of svg.matchAll(/<(path|circle|rect)\b([^>]*)\/>/g)) {
    const a = attrs(m[2]);
    if (m[1] === 'path') out.push(a.d);
    else if (m[1] === 'circle') {
      const cx = +a.cx, cy = +a.cy, r = +a.r;
      out.push(`M${n(cx - r)} ${n(cy)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0z`);
    } else {
      const x = +a.x, y = +a.y, w = +a.width, h = +a.height, r = Math.min(+(a.rx ?? 0), w / 2, h / 2);
      out.push(r > 0
        ? `M${n(x + r)} ${n(y)}h${n(w - 2 * r)}a${n(r)} ${n(r)} 0 0 1 ${n(r)} ${n(r)}v${n(h - 2 * r)}a${n(r)} ${n(r)} 0 0 1 ${n(-r)} ${n(r)}h${n(-(w - 2 * r))}a${n(r)} ${n(r)} 0 0 1 ${n(-r)} ${n(-r)}v${n(-(h - 2 * r))}a${n(r)} ${n(r)} 0 0 1 ${n(r)} ${n(-r)}z`
        : `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}z`);
    }
  }
  return out;
}

const q = (s) => JSON.stringify(s);

export function iconOutputs(root) {
  const set = JSON.parse(fs.readFileSync(path.join(root, 'design/icons.json'), 'utf8'));
  const names = Object.keys(set.icons).sort();
  const head = 'Made by design/gen.mjs from design/icons.json: edit there, not here';

  const cs = `// ${head}.
namespace FLACie.Icons;

/// <summary>The one icon set (24x24): each icon's SVG shapes, and which are drawn filled rather than stroked.</summary>
public static class IconSet
{
    public const double Weight = ${set.weight};
    public static readonly IReadOnlyDictionary<string, string> Svg = new Dictionary<string, string>
    {
${names.map((k) => `        [${q(k)}] = ${q(set.icons[k].svg)},`).join('\n')}
    };
    public static readonly IReadOnlySet<string> Solid = new HashSet<string> { ${names.filter((k) => set.icons[k].solid).map(q).join(', ')} };
}
`;

  const js = `// ${head}.
// The picture-in-picture player draws its buttons from these, so they are the app's icons and not its own.
window.flacieIcons = {
  weight: ${set.weight},
  svg: {
${names.map((k) => `    ${q(k)}: ${q(set.icons[k].svg)},`).join('\n')}
  },
  solid: [${names.filter((k) => set.icons[k].solid).map(q).join(', ')}],
};
`;

  const kt = `// ${head}.
package com.ipodemu.player

/** The one icon set (24x24) as path data: the same drawings as the web's Icon component and the picture-in-picture player. */
object KitIcons {
    class Icon(val paths: List<String>, val solid: Boolean)
    const val WEIGHT = ${set.weight}f
    val all: Map<String, Icon> = mapOf(
${names.map((k) => `        ${q(k)} to Icon(listOf(${pathData(set.icons[k].svg).map(q).join(', ')}), ${!!set.icons[k].solid}),`).join('\n')}
    )
}
`;
  return {
    // the Windows app's iPod sync window (IpodSync.Shared) draws from the same set
    'ipodsync/src/IpodSync.Shared/Components/IconSet.g.cs': cs.replace('namespace FLACie.Icons;', 'namespace IpodSync.Icons;'),
    'ipodsync/src/FLACie.Retro/Components/Shared/IconSet.g.cs': cs,
    'ipodsync/src/FLACie.Server/wwwroot/icons.g.js': js,
    'android/app/src/main/java/com/ipodemu/player/KitIcons.kt': kt,
  };
}
