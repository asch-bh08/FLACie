const none = 'main.content :is(.row-scroll, .mood-cards) > *, main.content .row-scroll > .card .cover { animation: none !important; view-timeline: none !important; }';
const once = 'main.content .row-scroll > .card:nth-child(-n+12) { animation: none !important; }';
const side = 'main.content .row-scroll > .artist-bubble, main.content .mood-cards > .mood-tile { animation: none !important; }';
const shelf = 'main.content .shelf { animation: none !important; }';
export default { before: {}, after: { plain: { trace: true }, 'no card effects': { css: none, trace: true }, 'cards rise once': { css: once }, 'no bubbles and moods': { css: side }, 'no shelf reveal': { css: shelf },
  'lazy off': { js: "document.querySelectorAll('img[loading=lazy]').forEach(i => i.loading = 'eager')" } } };
