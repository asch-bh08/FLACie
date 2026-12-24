const shelf = "scrollTo(0, document.querySelector('.home-hero ~ .shelf').getBoundingClientRect().top + scrollY - 100)";
const none = 'main.content :is(.row-scroll, .mood-cards) > *, main.content .row-scroll > .card .cover { animation: none !important; view-timeline: none !important; }';
const noio = "(() => { const O = IntersectionObserver; window.IntersectionObserver = class extends O { constructor(f, o) { super(o?.scrollMargin ? () => {} : f, o); } }; })()";
export default {
  before: { plain: { trace: true }, 'from first row': { from: shelf }, 'no card effects': { css: none }, 'no aura': { css: '.home-aura{display:none!important}' } },
  after: {
    plain: { trace: true }, 'from first row': { from: shelf }, 'no card effects': { css: none }, 'no aura': { css: '.home-aura{display:none!important}' },
    'no home-cover': { css: '.home-cover{display:none!important}' }, 'cover no blend': { css: '.home-cover::before{mix-blend-mode:normal!important;opacity:.3}' },
    'cover no mask': { css: '.home-cover{mask-image:none!important;-webkit-mask-image:none!important}' },
    'no card watcher': { init: noio }, 'inset auto': { css: 'main.content .row-scroll > .card { view-timeline-inset: auto !important; }' },
    'no cover, no card effects': { css: none + '.home-cover{display:none!important}', trace: true } },
};
