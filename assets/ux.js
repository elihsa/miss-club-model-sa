/* Easier navigation (5 Dec 2026): the phone menu closes after a tap, and a Back to top button
   appears on long pages. Loaded on every public page after polish.css. */
(function () {
  var nav = document.querySelector('nav ul');
  if (nav) {
    nav.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('a')) nav.classList.remove('open');
    });
    document.addEventListener('click', function (e) {
      if (nav.classList.contains('open') && !e.target.closest('nav')) nav.classList.remove('open');
    });
  }
  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'mc-top';
  btn.setAttribute('aria-label', 'Back to top');
  btn.textContent = '\u2191';
  btn.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
  document.body.appendChild(btn);
  function toggle() { btn.classList.toggle('show', window.scrollY > 900); }
  window.addEventListener('scroll', toggle, { passive: true });
  toggle();
})();
