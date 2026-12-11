/* Kinetic hover and click for every button (a.pill, .btn, .play) and accordion row (details.acc).
   Without GSAP, or with reduced motion, both fall back to plain CSS and native behaviour. */
(function () {
  'use strict';
  if (!window.gsap || !window.SplitText) return;
  gsap.registerPlugin(SplitText);
  var INK = '#17130E';
  var HOT = ['#FFC21A', '#FF7BB5', '#00B8C4', '#FF8A1F', '#12A56B', '#BFD4FF']; /* ink text passes 4.5:1 on all of these */
  var turn = 0;
  function hot() { return HOT[turn++ % HOT.length]; }

  /* Letters duck and spring back in a wave, like the title */
  function ripple(chars) {
    gsap.to(chars, { keyframes: [
      { scaleY: 0.35, duration: 0.1, ease: 'power2.out' },
      { scaleY: 1, duration: 0.7, ease: 'elastic.out(1.2, 0.4)' }
    ], stagger: 0.016, overwrite: true });
  }
  /* Sound bars thrown out from a point */
  function burst(x, y) {
    for (var i = 0; i < 12; i++) {
      var bar = document.createElement('i'), angle = i / 12 * Math.PI * 2 + gsap.utils.random(-0.2, 0.2), far = gsap.utils.random(50, 105);
      bar.className = 'burst';
      bar.setAttribute('aria-hidden', 'true');
      document.body.append(bar);
      gsap.set(bar, { x: x, y: y, xPercent: -50, yPercent: -50, height: gsap.utils.random(14, 34), backgroundColor: i % 3 ? HOT[i % HOT.length] : '#FF4A1C', rotation: angle * 180 / Math.PI + 90 });
      gsap.timeline({ onComplete: bar.remove.bind(bar) })
        .from(bar, { scaleY: 0, duration: 0.12 }, 0)
        .to(bar, { x: x + Math.cos(angle) * far, y: y + Math.sin(angle) * far, duration: 0.6, ease: 'power3.out' }, 0)
        .to(bar, { scaleY: 0, duration: 0.25, ease: 'power2.in' }, 0.38);
    }
  }
  function burstFrom(e, el) {
    if (!el.isConnected) return; /* the button removed itself, like the banner's */
    var b = el.getBoundingClientRect(), mouse = e.detail > 0; /* 0 means the keyboard pressed it */
    burst(mouse ? e.clientX : b.left + b.width / 2, mouse ? e.clientY : b.top + b.height / 2);
  }
  /* Same lift for a mouse and for keyboard focus. Touch only gets the press. */
  function onHover(el, enter, leave, signal) {
    el.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') enter(); }, { signal: signal });
    el.addEventListener('pointerleave', function () { if (!el.matches(':focus-visible')) leave(); }, { signal: signal });
    el.addEventListener('focus', function () { if (el.matches(':focus-visible')) enter(); }, { signal: signal });
    el.addEventListener('blur', leave, { signal: signal });
  }
  /* The name is set on the control, so a screen reader never hears single letters */
  function splitLabel(el, control) {
    if (!control.hasAttribute('aria-label')) control.setAttribute('aria-label', el.textContent.trim());
    return new SplitText(el, { type: 'words,chars', charsClass: 'kch', aria: 'none' });
  }

  /* Every clickable button: a.pill, .btn (label in span.t, optional span.arrow) and the round .play */
  function button(el, signal) {
    var icon = el.querySelector('.arrow, svg');
    var label = el.matches('.play') ? null : el.querySelector('.t') || el;
    var named = el.hasAttribute('aria-label');
    var css = getComputedStyle(el), tilt = parseFloat(css.getPropertyValue('--tilt')) || 0, bg = css.backgroundColor, text = css.color;
    var split = label && splitLabel(label, el);
    function wave() { if (split) ripple(split.chars); }
    function rest() { gsap.to(el, { scaleX: 1, scaleY: 1, duration: 0.7, ease: 'elastic.out(1.2, 0.4)', overwrite: 'auto' }); }
    onHover(el, function () {
      gsap.to(el, { rotation: tilt > 0 ? -2 * tilt - 2 : -2 * tilt + 2, scaleX: 1.08, scaleY: 1.08, duration: 0.8, ease: 'elastic.out(1.1, 0.4)', overwrite: 'auto' });
      gsap.to(el, { backgroundColor: hot(), color: INK, duration: 0.15 });
      if (icon) gsap.fromTo(icon, { rotation: label ? -360 : -30, scale: 0.7 }, { rotation: 0, scale: 1.12, duration: 0.9, ease: 'elastic.out(1, 0.55)', overwrite: true });
      wave();
    }, function () {
      /* GSAP folds the CSS tilt into its own rotation, so rest means the tilt, not 0 */
      gsap.to(el, { rotation: tilt, scaleX: 1, scaleY: 1, duration: 0.7, ease: 'elastic.out(1, 0.5)', overwrite: 'auto' });
      gsap.to(el, { backgroundColor: bg, color: text, duration: 0.25, onComplete: function () { gsap.set(el, { clearProps: 'backgroundColor,color' }); } });
      if (icon) gsap.to(icon, { rotation: 0, scale: 1, duration: 0.4, overwrite: true });
    }, signal);
    el.addEventListener('pointerdown', function () { gsap.to(el, { scaleX: 1.14, scaleY: 0.78, duration: 0.1, overwrite: 'auto' }); }, { signal: signal });
    el.addEventListener('pointerup', rest, { signal: signal });
    el.addEventListener('pointercancel', rest, { signal: signal });
    el.addEventListener('click', function (e) { burstFrom(e, el); wave(); }, { signal: signal });
    return function () {
      if (split) split.revert();
      if (!named) el.removeAttribute('aria-label');
      gsap.killTweensOf([el, icon]);
      gsap.set([el, icon].filter(Boolean), { clearProps: 'transform,backgroundColor,color' });
    };
  }

  function accordion(row, signal) {
    var bar = row.querySelector('summary'), plus = bar.querySelector('.plus'), body = row.querySelector('.a');
    var split = splitLabel(bar.querySelector('.q'), bar), words = null, move = null;

    onHover(bar, function () {
      ripple(split.chars);
      gsap.to(split.elements, { x: 10, duration: 0.5, ease: 'back.out(3)' });
      gsap.to(plus, { rotation: '+=90', scale: 1.25, duration: 0.8, ease: 'elastic.out(1.1, 0.45)', overwrite: 'auto' });
      gsap.to(plus, { backgroundColor: hot(), color: INK, duration: 0.15 });
    }, function () {
      gsap.to(split.elements, { x: 0, duration: 0.4 });
      gsap.to(plus, { scale: 1, duration: 0.6, ease: 'elastic.out(1, 0.5)', overwrite: 'auto' });
      gsap.to(plus, { backgroundColor: INK, color: '#FFF4E4', duration: 0.25 });
    }, signal);

    function settle() {
      if (words) { words.revert(); words = null; }
      gsap.set(body, { clearProps: 'height,paddingBottom,overflow' });
      if (window.ScrollTrigger) ScrollTrigger.refresh();
    }
    bar.addEventListener('click', function (e) {
      e.preventDefault();
      var opening = !row.open || row.classList.contains('closing');
      var from = row.open ? body.offsetHeight : 0;
      if (move) move.kill();
      if (words) { words.revert(); words = null; }
      burst.apply(null, (function (b) { return [b.left + b.width / 2, b.top + b.height / 2]; })(plus.getBoundingClientRect()));
      ripple(split.chars);
      gsap.fromTo(row, { scaleX: 0.975, scaleY: 0.94 }, { scaleX: 1, scaleY: 1, duration: 0.8, ease: 'elastic.out(1.1, 0.4)', clearProps: 'transform', overwrite: true });
      gsap.set(body, { clearProps: 'height,paddingBottom' });
      row.classList.toggle('closing', !opening);
      if (opening) {
        row.open = true;
        words = new SplitText(body, { type: 'words', aria: 'none' });
        move = gsap.timeline({ onComplete: settle })
          .fromTo(body, { height: from, paddingBottom: 0, overflow: 'hidden' }, { height: body.offsetHeight, paddingBottom: getComputedStyle(body).paddingBottom, duration: 0.45, ease: 'power2.out' }, 0)
          .from(words.words, { y: 22, scaleY: 0.3, autoAlpha: 0, duration: 0.5, ease: 'back.out(2)', stagger: { amount: 0.35 } }, 0.08);
      } else {
        move = gsap.fromTo(body, { height: from, overflow: 'hidden' }, { height: 0, paddingBottom: 0, duration: 0.35, ease: 'power2.inOut', onComplete: function () { row.open = false; row.classList.remove('closing'); settle(); } });
      }
    }, { signal: signal });

    return function () {
      if (move) move.kill();
      if (row.classList.contains('closing')) { row.open = false; row.classList.remove('closing'); }
      split.revert(); settle(); bar.removeAttribute('aria-label');
      gsap.set([row, plus], { clearProps: 'all' });
    };
  }

  gsap.matchMedia().add('(prefers-reduced-motion: no-preference)', function () {
    var stop = new AbortController(), undo = [];
    document.querySelectorAll('a.pill, .btn, .play').forEach(function (el) { undo.push(button(el, stop.signal)); });
    document.querySelectorAll('details.acc').forEach(function (el) { undo.push(accordion(el, stop.signal)); });
    return function () { stop.abort(); undo.forEach(function (f) { f(); }); };
  });
})();
