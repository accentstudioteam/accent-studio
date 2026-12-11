/* British Voices Bank redesign. Motion spec: docs/bvb-redesign-plan.md, section 3.
   The inline script in <head> has already swapped no-js for js. */
(function () {
  'use strict';
  var root = document.documentElement;

  /* ---------- Menu. Needs no GSAP: the sheet and the links move in CSS. ---------- */
  var burger = document.getElementById('burger'), menu = document.getElementById('menu'), menuX = document.getElementById('menuX');
  function behindMenu(off) {
    Array.prototype.forEach.call(document.body.children, function (el) { if (el !== menu) el.inert = off; });
  }
  function closeMenu() {
    if (!menu.classList.contains('open')) return;
    menu.classList.remove('open'); menu.setAttribute('aria-hidden', 'true'); burger.setAttribute('aria-expanded', 'false'); document.body.style.overflow = '';
    behindMenu(false);
  }
  burger.addEventListener('click', function () {
    var b = burger.getBoundingClientRect();
    menu.style.setProperty('--bx', b.left + b.width / 2 + 'px');
    menu.style.setProperty('--by', b.top + b.height / 2 + 'px');
    menu.classList.add('open'); menu.setAttribute('aria-hidden', 'false'); burger.setAttribute('aria-expanded', 'true'); document.body.style.overflow = 'hidden';
    behindMenu(true);
    menuX.focus({ preventScroll: true });
  });
  function backToBurger() { closeMenu(); burger.focus({ preventScroll: true }); }
  menuX.addEventListener('click', backToBurger);
  menu.addEventListener('keydown', function (e) { if (e.key === 'Escape') backToBurger(); });
  menu.querySelectorAll('a').forEach(function (a) { a.addEventListener('click', closeMenu); });

  /* ---------- Cookie notice. Copied unchanged from the live page: same choices, same storage key. ---------- */
  var cc=document.getElementById('cc');
  try{if(!localStorage.getItem('as-consent')){setTimeout(function(){cc.classList.add('show');},1400);}}catch(e){}
  function setConsent(v){try{localStorage.setItem('as-consent',v);}catch(e){}cc.classList.remove('show');}
  document.getElementById('ccOk').addEventListener('click',function(){setConsent('all');});
  document.getElementById('ccMin').addEventListener('click',function(){setConsent('essential');});

  /* ---------- Hero: the line ---------- */
  var hero = document.querySelector('.hero'), bar = document.querySelector('.top');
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

  /* Mouse drag for the cast row. Touch and trackpads scroll it natively. */
  (function (row) {
    var from = null;
    row.addEventListener('pointerdown', function (e) { if (e.pointerType === 'mouse' && e.button === 0) { from = e.clientX + row.scrollLeft; row.setPointerCapture(e.pointerId); row.classList.add('drag'); } });
    row.addEventListener('pointermove', function (e) { if (from !== null) row.scrollLeft = from - e.clientX; });
    row.addEventListener('lostpointercapture', function () { from = null; row.classList.remove('drag'); });
  })(hero.querySelector('.cast'));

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
      bar.classList.add('ready');
      if (ctx.conditions.reduce) return;
      var undo = [];
      undo.push(header(!introPlayed));
      undo.push(heroTitle(!introPlayed, ctx.conditions.phone));
      introPlayed = true;
      undo.push(heroLoops());
      heroParallax(ctx.conditions.phone);
      undo.push(curvedBand());
      undo.push(lockedText(ctx.conditions.phone));
      return function () { undo.forEach(function (f) { f(); }); };
    });
  });

  /* 3.1 Pills drop in once. The row hides on the way down and returns on the way up, or when the keyboard reaches it. */
  function header(intro) {
    var nav = bar.querySelector('.nav'), hidden = false;
    var items = gsap.utils.toArray('.nav > *, .links > *').filter(function (el) { return !el.matches('.links'); });
    if (intro) gsap.from(items, { translate: '0px -20px', opacity: 0, duration: 0.6, stagger: 0.06, delay: 0.3, clearProps: 'translate,opacity' });
    function hide(on) {
      if (on === hidden) return;
      hidden = on;
      gsap.to(nav, { yPercent: on ? -130 : 0, duration: 0.35, overwrite: true });
    }
    ScrollTrigger.create({ start: 0, end: 'max', onUpdate: function (self) {
      hide(self.direction > 0 && self.scroll() > 200 && !nav.querySelector(':focus-visible'));
    } });
    gsap.to('.progress', { scaleX: 1, ease: 'none', scrollTrigger: { start: 0, end: 'max', scrub: 0.3 } });
    function show() { hide(false); }
    nav.addEventListener('focusin', show);
    return function () { nav.removeEventListener('focusin', show); };
  }

  /* 3.2 The title is a waveform made of letters. It springs up from the baseline once, then keeps talking. */
  var FLASH = ['#FF7BB5', '#FFC21A', '#1F3BFF', '#12A56B', '#8E4BFF', '#FF4A1C'];
  var VOICE = ['#8E4BFF', '#1F3BFF', '#0E7C4A', '#FF4A1C']; /* colours a word may rest in: all reach 3:1 on paper */

  function heroTitle(intro, phone) {
    var h1 = headline.querySelector('h1'), pills = gsap.utils.toArray('.hero-pills .pill');
    var split = new SplitText(h1, { type: 'words,chars', charsClass: 'ch' });
    var loud = split.chars.filter(function (c) { return c.closest('.hl'); });
    var rest = split.chars.filter(function (c) { return !c.closest('.hl'); });
    var ink = getComputedStyle(h1).color, lead = getComputedStyle(h1.querySelector('.hl')).color;
    var running = [], undo = [], visible = true;

    function keep(anim) { running.push(anim); anim.paused(!visible); }

    function talk() {
      /* "languages" never stops talking */
      loud.forEach(function (c) {
        keep(gsap.to(c, { scaleY: gsap.utils.random(0.68, 0.86), duration: gsap.utils.random(0.28, 0.5), repeat: -1, yoyo: true, ease: 'sine.inOut', delay: gsap.utils.random(0, 0.4) }));
      });
      var colours = gsap.timeline({ repeat: -1 });
      VOICE.forEach(function (colour, i) {
        colours.to(loud, { color: colour, duration: 0.25, stagger: 0.06, ease: 'none' }, i * 2.4 + 1);
      });
      keep(colours);
      /* a ripple runs through the other words, in a new colour each time */
      var ripples = gsap.timeline({ repeat: -1 });
      FLASH.forEach(function (colour, i) {
        ripples.to(rest, {
          keyframes: [
            { scaleY: 0.42, color: colour, duration: 0.16, ease: 'power2.out' },
            { scaleY: 1, duration: 0.8, ease: 'elastic.out(1, 0.4)' }
          ], stagger: 0.028
        }, i * 4.5 + 1.5).to(rest, { color: ink, duration: 0.45, ease: 'none', stagger: 0.028 }, i * 4.5 + 1.8);
      });
      ripples.to({}, { duration: 1.5 });
      keep(ripples);
    }

    if (intro) {
      var len = linePath.getTotalLength();
      var tl = gsap.timeline({ onComplete: function () { linePath.removeAttribute('style'); talk(); } })
        .from(split.chars, { scaleY: 0, rotation: 'random(-16, 16)', duration: 1.1, stagger: 0.026, ease: 'elastic.out(1, 0.5)' }, 0)
        .fromTo(split.chars, { color: function (i) { return FLASH[i % FLASH.length]; } },
          { color: function (i, c) { return c.closest('.hl') ? lead : ink; }, duration: 0.45, stagger: 0.026, ease: 'none' }, 0.4)
        .from(pills, { scale: 0, stagger: 0.12, duration: 0.6, ease: 'back.out(2.2)' }, 0.7)
        .fromTo(linePath, { strokeDasharray: len, strokeDashoffset: len }, { strokeDashoffset: 0, duration: 1.4, ease: 'power2.inOut' }, 0.8)
        .from('.hero-copy > *', { y: 24, autoAlpha: 0, duration: 0.7, stagger: 0.08 }, 0.9)
        .from('.cast li', { yPercent: 115, stagger: 0.08, duration: 0.9, ease: 'back.out(1.4)' }, 1);
      undo.push(function () { tl.progress(1, true).kill(); linePath.removeAttribute('style'); });
    } else talk();

    /* Letters hop away from the cursor */
    if (!phone && matchMedia('(hover: hover)').matches) {
      var hops = split.chars.map(function (c) {
        return { el: c, y: gsap.quickTo(c, 'y', { duration: 0.35, ease: 'power3' }), r: gsap.quickTo(c, 'rotation', { duration: 0.35, ease: 'power3' }) };
      });
      var move = function (e) {
        var box = headline.getBoundingClientRect();
        hops.forEach(function (h) {
          var w = h.el.offsetParent, x = h.el.offsetLeft + h.el.offsetWidth / 2, y = h.el.offsetTop + h.el.offsetHeight / 2;
          while (w && w !== headline) { x += w.offsetLeft; y += w.offsetTop; w = w.offsetParent; }
          var dx = x - (e.clientX - box.left), near = Math.max(0, 1 - Math.hypot(dx, y - (e.clientY - box.top)) / 170);
          h.y(-26 * near); h.r(dx / 170 * 14 * near);
        });
      };
      var leave = function () { hops.forEach(function (h) { h.y(0); h.r(0); }); };
      var arm = gsap.delayedCall(intro ? 2.4 : 0, function () {
        headline.addEventListener('pointermove', move);
        headline.addEventListener('pointerleave', leave);
      });
      undo.push(function () { arm.kill(); headline.removeEventListener('pointermove', move); headline.removeEventListener('pointerleave', leave); });
    }

    /* Scrolling pulls the three lines apart, each pill riding its own line */
    var pull = phone ? 24 : 90;
    gsap.utils.toArray('h1 .ln').forEach(function (line, i) {
      gsap.to([line, pills[i]], { x: i % 2 ? pull : -pull, ease: 'none', scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: 0.4 } });
    });

    ScrollTrigger.create({ trigger: hero, start: 'top bottom', end: 'bottom top', onToggle: function (self) {
      visible = self.isActive;
      running.forEach(function (a) { a.paused(!visible); });
    } });

    return function () {
      undo.forEach(function (f) { f(); });
      running.forEach(function (a) { a.kill(); });
      split.revert();
    };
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
    if (!phone) gsap.to('.cast', { yPercent: -17, ease: 'none', scrollTrigger: st });
  }

  /* 3.4 The band. One set of names every 40s. Scrolling down hurries it, scrolling up turns it round, then it eases back. */
  function curvedBand() {
    var run = document.querySelector('.band textPath'), plain = run.textContent;
    var set = plain.split(' ◆ ').map(function (n) { return n + '<tspan class="d" dx="22">◆</tspan><tspan dx="22">​</tspan>'; }).join('');
    run.innerHTML = set;
    var one = run.getComputedTextLength(), path = document.getElementById('bandPath').getTotalLength();
    run.innerHTML = new Array(Math.ceil(path / one) + 2).join(set);
    var pace = { rate: 1 }, at = 0, on = false;
    function tick(time, delta) {
      at = gsap.utils.wrap(-one, 0, at - one / 40 * pace.rate * Math.min(delta, 100) / 1000);
      run.setAttribute('startOffset', at.toFixed(1));
    }
    function go(yes) { if (yes !== on) { on = yes; gsap.ticker[yes ? 'add' : 'remove'](tick); } }
    ScrollTrigger.create({ trigger: '.band', start: 'top bottom', end: 'bottom top',
      onToggle: function (self) { go(self.isActive); },
      onUpdate: function (self) {
        var v = gsap.utils.clamp(-5, 5, self.getVelocity() / 400);
        if (Math.abs(v) < 0.2) return;
        pace.rate = v + (v > 0 ? 1 : -1);
        gsap.to(pace, { rate: 1, duration: 0.6, overwrite: true });
      } });
    return function () { go(false); gsap.killTweensOf(pace); run.textContent = plain; run.removeAttribute('startOffset'); };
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
