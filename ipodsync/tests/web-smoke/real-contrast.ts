import { Page } from '@playwright/test';

type Node = { target: any[]; any: { message: string; data: any; relatedNodes?: { target: any[] }[] }[] };
type Violation = { id: string; impact?: string | null; nodes: Node[] };

// axe reads a background from the styles and takes a picture that fades out (a CSS mask) for solid all the way down.
// Words over such a fade are judged by the pixels really behind them instead: the words are made see-through, that spot is
// photographed, and the WORST pixel has to meet the very limit axe asked for. Every other finding stays as axe gave it.
export async function judgeFades<T extends Violation>(page: Page, violations: T[]): Promise<T[]> {
  const out: T[] = [];
  for (const v of violations) {
    if (v.id !== 'color-contrast') { out.push(v); continue; }
    const nodes: Node[] = [];
    for (const n of v.nodes) if (!(await readsOverFade(page, n))) nodes.push(n);
    if (nodes.length) out.push({ ...v, nodes });
  }
  return out;
}

async function readsOverFade(page: Page, n: Node): Promise<boolean> {
  const d = n.any[0]?.data, behind = n.any[0]?.relatedNodes?.[0]?.target[0], words = n.target[0];
  if (!d?.fgColor || typeof behind !== 'string' || typeof words !== 'string') return false;
  const masked = await page.evaluate((s) => {
    for (let e = document.querySelector(s); e; e = e.parentElement) if (getComputedStyle(e).maskImage.includes('gradient')) return true;
    return false;
  }, behind);
  if (!masked) return false;
  const el = page.locator(words).first();
  await el.scrollIntoViewIfNeeded();
  const clip = await el.evaluate((e) => {
    const r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect();
    return { x: b.x, y: b.y, width: b.width, height: b.height };
  });
  if (clip.width < 1 || clip.height < 1) return false;
  const kept = await el.getAttribute('style');
  await el.evaluate((e) => { for (const x of [e, ...e.querySelectorAll('*')] as HTMLElement[]) x.style.setProperty('color', 'transparent', 'important'); });
  const shot = await page.screenshot({ clip, scale: 'css' });
  await el.evaluate((e, k) => { for (const x of e.querySelectorAll<HTMLElement>('*')) x.style.removeProperty('color'); k === null ? e.removeAttribute('style') : e.setAttribute('style', k); }, kept);
  const worst = await page.evaluate(async ({ b64, fg }) => {
    const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'image/png' }));
    const c = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d')!; c.drawImage(bmp, 0, 0);
    const px = c.getImageData(0, 0, bmp.width, bmp.height).data;
    const lin = (x: number) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
    const lum = (r: number, g: number, b: number) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    const f = lum(parseInt(fg.slice(1, 3), 16), parseInt(fg.slice(3, 5), 16), parseInt(fg.slice(5, 7), 16));
    let w = 21;
    for (let i = 0; i < px.length; i += 4) { const p = lum(px[i], px[i + 1], px[i + 2]); w = Math.min(w, (Math.max(f, p) + 0.05) / (Math.min(f, p) + 0.05)); }
    return w;
  }, { b64: shot.toString('base64'), fg: d.fgColor as string });
  n.any[0].message += ` (measured over the fade: ${worst.toFixed(2)})`;
  return worst >= parseFloat(d.expectedContrastRatio);
}

/** Waits until nothing on the page has been moving for half a second. One look is not enough: a page just opened starts its landing a moment later. */
export async function landed(page: Page) {
  await page.evaluate(async () => {
    // the first-time hint over the player bar goes by itself after 5 s: judged as it faded, its ink read as too pale
    const busy = () => !!document.querySelector('.bar-swipe-hint') || document.getAnimations().some((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity && a.timeline instanceof DocumentTimeline);
    for (let still = 0, end = performance.now() + 10_000; still < 500 && performance.now() < end; ) { await new Promise((r) => setTimeout(r, 50)); still = busy() ? 0 : still + 50; }
  });
}
