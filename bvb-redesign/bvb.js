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
  /* ---------- Hero: the line ---------- */
  var hero = document.querySelector('.hero');
  var lineSvg = hero.querySelector('.hero-line');
  var linePath = lineSvg.querySelector('path');
  var headline = hero.querySelector('.headline');
  var heroRow = hero.querySelector('.hero-row');
  var PEAKS = [0.25, 0.6, 1, 0.5, 0.85, 0.35, 0.95, 0.65, 0.3, 0.8, 0.45, 0.2];

  /* Layout offset inside the hero, ignoring any transform GSAP has applied. */
  function offsetIn(el) {
    var y = 0;
    while (el && el !== hero) { y += el.offsetTop; el = el.offsetParent; }
    return y;
  }

  /* Waveform in the gap under the headline, one loop, then out at the bottom right. */
  function drawLine() {
    var W = hero.clientWidth, H = hero.clientHeight, phone = W < 760;
    var top = offsetIn(headline) + headline.offsetHeight, bottom = offsetIn(heroRow);
    var y = (top + bottom) / 2, amp = (bottom - top) * 0.42;
    var peaks = phone ? PEAKS.slice(0, 8) : PEAKS;
    var step = W * 0.6 / peaks.length, x = -20, py = y, r = phone ? 16 : 34;
    var edge = W - (phone ? 10 : Math.max(24, (W - 1280) / 4));
    var d = 'M' + x + ' ' + y;
    function to(nx, ny) { d += 'C' + (x + nx) / 2 + ' ' + py + ' ' + (x + nx) / 2 + ' ' + ny + ' ' + nx + ' ' + ny; x = nx; py = ny; }
    peaks.forEach(function (p, i) { to(x + step, y + amp * p * (i % 2 ? 1 : -1)); });
    to(W * 0.76, y + r);
    d += 'a' + r + ' ' + r + ' 0 1 0 -0.1 0';
    d += 'C' + (x + edge) / 2 + ' ' + py + ' ' + edge + ' ' + (py - r) + ' ' + edge + ' ' + (py + r * 4) + 'V' + (H + 30);
    lineSvg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    linePath.setAttribute('d', d);
  }
  drawLine();
  new ResizeObserver(drawLine).observe(hero);

  if (!window.gsap || !window.ScrollTrigger || !window.SplitText) { root.className = 'no-js'; return; }
  gsap.registerPlugin(ScrollTrigger, SplitText);
  gsap.defaults({ ease: 'power3.out' });

  var fontsReady = Promise.race([
    Promise.all([document.fonts.load('400 1em Anton'), document.fonts.load('600 1em "Instrument Sans"'), document.fonts.ready]),
    new Promise(function (done) { setTimeout(done, 1500); })
  ]).catch(function () {});

  fontsReady.then(function () {
    drawLine();
    var mm = gsap.matchMedia(), introPlayed = false;
    mm.add({
      motion: '(prefers-reduced-motion: no-preference)',
      reduce: '(prefers-reduced-motion: reduce)',
      phone: '(max-width: 759px)'
    }, function (ctx) {
      hero.classList.add('ready');
      if (ctx.conditions.reduce) return;
      var undo = [];
      if (!introPlayed) { introPlayed = true; undo.push(heroIntro()); }
      undo.push(heroLoops());
      heroParallax(ctx.conditions.phone);
      undo.push(lockedText(ctx.conditions.phone));
      return function () { undo.forEach(function (f) { f(); }); };
    });
  });

  /* 3.2 Intro, plays once */
  function heroIntro() {
    var split = new SplitText(headline.querySelector('h1'), { type: 'lines,words,chars', mask: 'lines' });
    var len = linePath.getTotalLength();
    function tidy() { split.revert(); linePath.removeAttribute('style'); }
    gsap.timeline({ onComplete: tidy })
      .from(split.chars, { yPercent: 110, rotation: 6, stagger: 0.018, duration: 0.9, ease: 'power4.out' }, 0)
      .from('.hero-pills .pill', { scale: 0, stagger: 0.12, duration: 0.6, ease: 'back.out(2.2)' }, 0.7)
      .fromTo(linePath, { strokeDasharray: len, strokeDashoffset: len }, { strokeDashoffset: 0, duration: 1.4, ease: 'power2.inOut' }, 0.8)
      .from('.hero-copy > *', { y: 24, autoAlpha: 0, duration: 0.7, stagger: 0.08 }, 0.9)
      .from('.cast li', { yPercent: 115, stagger: 0.08, duration: 0.9, ease: 'back.out(1.4)' }, 1);
    return tidy;
  }

  /* 3.3 Idle loops are CSS. This only moves the loud voice along the row. */
  function heroLoops() {
    var cast = gsap.utils.toArray('.cast .spk'), i = 0;
    cast.forEach(function (s) {
      s.style.setProperty('--blink', gsap.utils.random(4, 7, 0.1) + 's');
      s.style.setProperty('--wait', gsap.utils.random(-3.2, 0, 0.1) + 's');
    });
    function next() { cast.forEach(function (s, n) { s.classList.toggle('loud', n === i); }); i = (i + 1) % cast.length; }
    next();
    var timer = setInterval(next, 2500);
    return function () { clearInterval(timer); };
  }

  function heroParallax(phone) {
    var st = { trigger: hero, start: 'top top', end: 'bottom top', scrub: true };
    gsap.to(headline, { yPercent: -12, ease: 'none', scrollTrigger: st });
    if (!phone) gsap.to('.cast', { yPercent: -30, ease: 'none', scrollTrigger: st });
  }

  /* 3.5 The locked paragraph. One timeline: each word goes faint lead, full lead, then ink. */
  function lockedText(phone) {
    var lock = document.querySelector('.lock'), text = lock.querySelector('.lock-text');
    var pills = lock.querySelectorAll('.pill'), READING = 3.5;

    /* Screen readers get the sentence whole, not word by word. */
    var spoken = document.createElement('p');
    spoken.className = 'sr';
    spoken.textContent = text.textContent;
    text.before(spoken);
    text.setAttribute('aria-hidden', 'true');

    var split = new SplitText(text, { type: 'words', wordsClass: 'word', aria: 'none' });
    var tl = gsap.timeline({
      defaults: { ease: 'none', duration: 1 },
      scrollTrigger: { trigger: lock, start: 'top top', end: phone ? '+=110%' : '+=220%', pin: true, scrub: 0.8, invalidateOnRefresh: true }
    });
    tl.fromTo(split.words, { '--seen': 0.35 }, { '--seen': 1, stagger: 1 }, 0)
      .fromTo(split.words, { '--read': '0%' }, { '--read': '100%', stagger: 1 }, READING);
    var total = tl.duration();
    tl.to({}, { duration: 2 }); /* hold on the finished sentence before letting go */
    [0.3, 0.55, 0.8].forEach(function (at, i) {
      tl.from(pills[i], { scale: 0, duration: total * 0.06, ease: 'back.out(2)' }, total * at);
    });

    return function () { split.revert(); spoken.remove(); text.removeAttribute('aria-hidden'); };
  }
})();
