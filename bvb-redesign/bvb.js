/* British Voices Bank redesign. Motion spec: docs/bvb-redesign-plan.md, section 3.
   The inline script in <head> has already swapped no-js for js. */
(function () {
  'use strict';
  var root = document.documentElement;

  /* Run 1 only: colour switch */
  var themeButtons = document.querySelectorAll('[data-set-theme]');
  themeButtons.forEach(function (b) {
    b.addEventListener('click', function () {
      root.dataset.theme = b.dataset.setTheme;
      themeButtons.forEach(function (o) { o.setAttribute('aria-pressed', String(o === b)); });
    });
  });
})();
