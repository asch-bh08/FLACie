const none = 'main.content :is(.row-scroll, .mood-cards) > *, main.content .row-scroll > .card .cover { animation: none !important; view-timeline: none !important; }';
const once = 'main.content .row-scroll > .card:nth-child(-n+12) { animation: none !important; }';
const side = 'main.content .row-scroll > .artist-bubble, main.content .mood-cards > .mood-tile { animation: none !important; }';
const shelf = 'main.content .shelf { animation: none !important; }';
const all = "document.querySelectorAll('main.content .row-scroll').forEach(r => r.setAttribute('data-moved', '')); document.body.append(document.createElement('i'))";
export default { before: {}, after: { plain: { trace: true }, 'covers as before': { js: all }, 'no card effects': { css: none, trace: true }, 'cards rise once': { css: once } } };
