/* Twinkling gold stars (Eli, 6 Dec 2026): individual stars flicker on their own
   clocks instead of the whole field breathing at once. JS spawns one tiny dot per
   star, each with its own duration, delay and minimum brightness (CSS in
   polish.css / admin-polish.css). Static for prefers-reduced-motion; fewer stars
   on phones. Loaded with defer on every polished page. */
(function () {
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var count = window.innerWidth < 768 ? 26 : 60;
  var box = document.createElement('div');
  box.id = 'mc-stars';
  box.setAttribute('aria-hidden', 'true');
  for (var i = 0; i < count; i++) {
    var s = document.createElement('span');
    s.className = 'mc-star';
    var size = (1 + Math.random() * 1.3).toFixed(1);
    s.style.left = (Math.random() * 100).toFixed(2) + '%';
    s.style.top = (Math.random() * 100).toFixed(2) + '%';
    s.style.width = size + 'px';
    s.style.height = size + 'px';
    s.style.setProperty('--tw-d', (2.2 + Math.random() * 4.5).toFixed(2) + 's');
    s.style.setProperty('--tw-delay', (-Math.random() * 7).toFixed(2) + 's');
    s.style.setProperty('--tw-min', (0.04 + Math.random() * 0.3).toFixed(2));
    box.appendChild(s);
  }
  document.body.appendChild(box);
})();
