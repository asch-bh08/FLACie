// A made-up song for the graphs (the mock library's are silent): used by 1z-viz-picked.spec.ts and squad/shots/viz-shot.mjs.
/** Runs in the page: every analyser hears two beats a second, a tune and a hat, by the clock. window.__quiet = true: a soft passage without beats. */
export const beatSound = () => {
  const now = () => performance.now() / 1000;
  AnalyserNode.prototype.getByteFrequencyData = function (d) {
    const t = now(), q = window.__quiet, kick = q ? 0 : Math.exp(-(t * 2 % 1) * 3.4), hat = q ? 0 : Math.exp(-((t * 4 + .5) % 1) * 5), n = d.length, ny = this.context.sampleRate / 2;
    for (let i = 0; i < n; i++) { const hz = (i + .5) / n * ny, o = Math.log2(hz / 35) / 9; let v = q ? .3 - o * .2 : .5 * (1 - o) + .1; if (hz < 170) v += .42 * kick; v += Math.max(0, Math.sin(o * 38 + t * 1.7)) * (q ? .03 : .26) * Math.max(0, 1 - Math.abs(o - .5) * 2); if (hz > 3000) v += .4 * hat; d[i] = Math.max(0, Math.min(255, v * 255)); }
  };
  const wave = (i, t, side) => .5 * Math.sin(i * .031 + t * 9) * (window.__quiet ? .1 : Math.exp(-(t * 2 % 1) * 2)) + .2 * Math.sin(i * .11 + side);
  AnalyserNode.prototype.getByteTimeDomainData = function (d) { const t = now(); for (let i = 0; i < d.length; i++) d[i] = 128 + 120 * wave(i, t, 0); };
  let side = 0; AnalyserNode.prototype.getFloatTimeDomainData = function (d) { const t = now(); side ^= 1; for (let i = 0; i < d.length; i++) d[i] = wave(i, t, side); };
};
