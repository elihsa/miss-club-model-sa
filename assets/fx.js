// Miss Club SA visual layer (1 Dec 2026): mouse spotlight, scroll progress, staggered entrances.
// Visual only. Never changes forms, IDs, links or API calls.
(function () {
  'use strict';
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) return;

  // Scroll progress bar
  var pr = document.createElement('div'); pr.className = 'mc-progress'; pr.setAttribute('aria-hidden', 'true');
  document.body.appendChild(pr);
  var tick = false;
  function upd() {
    var h = document.documentElement, m = h.scrollHeight - h.clientHeight;
    pr.style.transform = 'scaleX(' + (m > 0 ? Math.min(1, h.scrollTop / m) : 0) + ')'; tick = false;
  }
  window.addEventListener('scroll', function () { if (!tick) { tick = true; requestAnimationFrame(upd); } }, { passive: true });

  // Mouse spotlight (desktop only) + per-pane highlight
  if (window.matchMedia('(hover:hover)').matches) {
    var spot = document.createElement('div'); spot.className = 'mc-spot'; spot.setAttribute('aria-hidden', 'true');
    document.body.appendChild(spot);
    var root = document.documentElement.style;
    var PANES = '.event-card, .spotlight-card, .candidate-card, .contact-card, .sponsor-item, .form-section, .venue-form-container, .venue-intro, .profile-card';
    document.addEventListener('pointermove', function (e) {
      root.setProperty('--mx', e.clientX + 'px'); root.setProperty('--my', e.clientY + 'px');
      spot.classList.add('on');
      var c = e.target.closest && e.target.closest(PANES);
      if (c) { var r = c.getBoundingClientRect(); c.style.setProperty('--cx', (e.clientX - r.left) + 'px'); c.style.setProperty('--cy', (e.clientY - r.top) + 'px'); }
    }, { passive: true });
    document.addEventListener('mouseleave', function () { spot.classList.remove('on'); });
  }

  // Staggered entrance for cards. Content loads late (events, candidates, sponsors), so watch new nodes too.
  if ('IntersectionObserver' in window) {
    var SEL = '.event-card, .candidate-card, .spotlight-card, .contact-card, .sponsor-item, .gallery-item, .profile-card';
    var seen = new WeakSet();
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        var el = e.target; io.unobserve(el);
        requestAnimationFrame(function () {
          el.classList.add('mc-in');
          setTimeout(function () { el.classList.remove('mc-reveal', 'mc-in'); el.style.removeProperty('--d'); }, 1300);
        });
      });
    }, { threshold: 0, rootMargin: '0px 0px -5% 0px' });
    var scan = function () {
      var i = 0;
      document.querySelectorAll(SEL).forEach(function (el) {
        if (seen.has(el)) return; seen.add(el);
        if (el.classList.contains('reveal')) return;
        el.style.setProperty('--d', (Math.min(i++, 6) * 0.07) + 's');
        el.classList.add('mc-reveal'); io.observe(el);
      });
    };
    scan();
    var t = null;
    new MutationObserver(function () { clearTimeout(t); t = setTimeout(scan, 60); }).observe(document.body, { childList: true, subtree: true });
  }
})();
