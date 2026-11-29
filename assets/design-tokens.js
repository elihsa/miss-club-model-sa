/* Live design-token loader.
 * Fetches the design tokens saved by the Site Builder (/api/settings?key=design_tokens)
 * and applies them to :root so every page reflects the published design immediately.
 * Safe to include on any page — fails silently if the API is unreachable or there's no
 * saved design (the page keeps its hardcoded defaults).
 */
(function () {
  function setVar(name, value) {
    if (value === undefined || value === null || value === '') return;
    document.documentElement.style.setProperty(name, value);
  }

  // Map builder state keys -> the CSS custom properties the live pages actually use.
  var MAP = {
    colorGold: '--gold',
    colorGoldLight: '--gold-light',
    colorGoldDark: '--gold-dark',
    colorBlack: '--black',
    colorDark: '--dark',
    colorDarker: '--darker',
    colorCream: '--cream',
    colorCardBg: '--card-bg',
    colorBorder: '--border',
    fontHeading: '--font-heading',
    fontBody: '--font-body',
    fontButton: '--font-button',
    containerMax: '--container-max',
    sectionPy: '--section-py',
    sectionPx: '--section-px',
    radiusBtn: '--radius-btn',
    radiusCard: '--radius-card',
    transitionNormal: '--transition-normal',
    shadowMd: '--shadow-md',
    shadowGold: '--shadow-gold',
    animFadeIn: '--anim-fade-in',
    animSlideUp: '--anim-slide-up'
  };

  fetch('/api/settings?key=design_tokens', { cache: 'no-store' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (res) {
      if (!res || !res.data || typeof res.data !== 'object') return;
      var tokens = res.data;
      Object.keys(MAP).forEach(function (key) {
        if (tokens[key] !== undefined) setVar(MAP[key], tokens[key]);
      });
    })
    .catch(function () { /* keep page defaults */ });
})();