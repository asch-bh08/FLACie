// The Android app plays the music, not this page. window.FLACieAndroid is the app's interface (RetroBridge.kt): call(name, arg) answers at once.
// The visualisers (the desk's earbuds and preamp, the scenes' meters) read flacie.vizFrame(); here its frames come from the app's player, made
// from the decoded sound, in the same shape: freq (1024 bins, 0-255), rate, playing. The song's clock (the journal's lyrics) comes from the app too.
(() => {
  const app = window.FLACieAndroid;
  window.flacieAndroid = {
    call: (name, arg) => { try { return app ? String(app.call(name, arg == null ? "" : String(arg))) : ""; } catch (e) { return ""; } },
    close: (path) => { try { if (app) app.call("close", path || "/"); else history.back(); } catch (e) { } },
  };
  const f = window.flacie;
  if (!f) return;
  // the EQ is the app's own (3t9): what an iPod, the desk or a scene sets is heard, and shows in the app's Equaliser. "a,b,c,d,e" in dB, both ways
  const bands = (set) => { const r = window.flacieAndroid.call("eq", set || "").split(",").map(Number); return r.length === 5 && r.every(Number.isFinite) ? r : [0, 0, 0, 0, 0]; };
  f.eq = (b) => bands([0, 1, 2, 3, 4].map((i) => Math.max(-12, Math.min(12, Math.round(Number(b && b[i]) || 0)))).join(","));
  f.eqGet = () => bands();
  f.tone = (low, high) => { const b = bands(); b[0] = low; b[4] = high; const r = f.eq(b); return [r[0], r[4]]; };
  f.toneGet = () => { const b = bands(); return [b[0], b[4]]; };
  const frame = { freq: new Uint8Array(1024), playing: false, rate: 44100, fileRate: 44100 };
  const clock = [0, 0, true];
  let at = 0, have = false;
  function pull() {
    const now = performance.now();
    if (now - at < 30) return;
    at = now;
    const s = window.flacieAndroid.call("frame", "");
    if (!s) return;
    // "rate|playing|pos|dur|b0,b1,..."
    const parts = s.split("|");
    if (parts.length < 5) return;
    frame.rate = frame.fileRate = +parts[0] || 44100;
    frame.playing = parts[1] === "1";
    clock[0] = (+parts[2] || 0) / 1000; clock[1] = (+parts[3] || 0) / 1000; clock[2] = !frame.playing;
    const bins = parts[4].length ? parts[4].split(",") : [];
    for (let i = 0; i < frame.freq.length; i++) frame.freq[i] = i < bins.length ? +bins[i] : 0;
    have = true;
  }
  f.vizFrame = () => { pull(); return have ? frame : null; };
  f.clock = () => { pull(); return clock; };
  f.viz = () => false;
  f.vizStop = () => { };
  f.vizRelease = () => { };
})();
