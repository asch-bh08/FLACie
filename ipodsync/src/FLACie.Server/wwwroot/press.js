// ==== A press shows at once (4u1, 28 Dec) ====
// Like, shuffle, repeat and saving a station went to the server and back before the button changed: on a slow line, or with a busy server, a press looked
// lost. Here the button wears its new state in the same frame; the server's own answer takes over when it comes, and when none comes the old state is back.
// Only the look of the pressed button: its label and what is played or kept stay the server's.
(() => {
  const WAIT = 6000;   // no answer after this long: the press did not arrive
  const HEART = /^(Add to|Remove from) liked songs$/;
  const TOGGLE = 'button[aria-label="Shuffle on"], button[aria-label="Shuffle off"], button[title="Shuffle on"], button[title="Shuffle off"], button.tuner-btn[aria-pressed], button.radio-star[aria-pressed]';
  const waiting = new WeakMap();

  /** What the button will be after one press: "on", "off", or null when that is not known here. */
  const next = (b, on) => {
    const label = b.getAttribute("aria-label") || "";
    if (HEART.test(label) || b.matches(TOGGLE)) return on ? "off" : "on";
    if (label === "Repeat off" && !on) return "on";     // then "all", then "one" (its own icon, the server's), then off
    if (label === "Repeat one" && on) return "off";
    return null;
  };
  const wear = (b, state) => { b.classList.toggle("on", state === "on"); if (b.dataset.now !== state) b.dataset.now = state; };
  const over = (b, w) => { clearTimeout(w.timer); w.mo.disconnect(); waiting.delete(b); delete b.dataset.now; };

  addEventListener("click", e => {
    const b = e.target instanceof Element && e.target.closest("button");
    if (!b || b.disabled || b.getAttribute("role") === "menuitem") return;
    let w = waiting.get(b);
    const state = next(b, b.classList.contains("on"));
    if (!state) { if (w) over(b, w); return; }
    if (!w) {
      w = { left: 0, state, said: b.classList.contains("on") };
      // the server's answer writes the class; mine are taken out of the list as they are made
      w.mo = new MutationObserver(() => {
        w.said = b.classList.contains("on");
        if (--w.left > 0) { wear(b, w.state); w.mo.takeRecords(); }   // pressed again meanwhile: the answer to an earlier press does not show
        else over(b, w);
      });
      w.mo.observe(b, { attributes: true, attributeFilter: ["class"] });
      waiting.set(b, w);
    }
    w.left++; w.state = state;
    wear(b, state); w.mo.takeRecords();
    clearTimeout(w.timer);
    w.timer = setTimeout(() => { b.classList.toggle("on", w.said); over(b, w); }, WAIT);
  }, true);
})();
