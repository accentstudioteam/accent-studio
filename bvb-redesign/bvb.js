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

  /* ---------- Registration form to Supabase. Copied unchanged from the live page. ---------- */
  var SB_URL='https://uazcoxinsnkjjogfovlg.supabase.co',SB_KEY='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVhemNveGluc25rampvZ2ZvdmxnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODgzNDEzMzksImV4cCI6MjEwMzkxNzMzOX0.DDicud2wnq6jhF3qsJy8qZ20NUzme32TI1vpY5MqdrQ';
  var form=document.getElementById('bvbForm'),msg=document.getElementById('bvbMsg'),sbtn=form.querySelector('button[type=submit]');

  form.addEventListener('submit',function(e){
    e.preventDefault();
    var name=form.elements.namedItem('name').value.trim();
    var email=form.elements.namedItem('email').value.trim();
    var org=form.elements.namedItem('org').value.trim();
    var aud=form.elements.namedItem('audience_type').value;
    if(form._gotcha.value){msg.style.color='var(--acc)';msg.textContent='Thank you. We will be in touch.';form.reset();return;}
    if(name.length<2){msg.style.color='var(--coral)';msg.textContent='Please enter your name.';return;}
    if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){msg.style.color='var(--coral)';msg.textContent='Please enter a valid email address.';return;}
    sbtn.disabled=true;msg.style.color='var(--mut)';msg.textContent='Submitting…';
    fetch(SB_URL+'/rest/v1/bvb_registrations',{
      method:'POST',
      headers:{'apikey':SB_KEY,'Authorization':'Bearer '+SB_KEY,'Content-Type':'application/json','Prefer':'return=minimal'},
      body:JSON.stringify({name:name,email:email,organisation:org||null,audience_type:aud||null,user_agent:navigator.userAgent.slice(0,400)})
    })
    .then(function(r){
      if(!r.ok)throw new Error('Could not submit right now. Please try again shortly.');
      msg.style.color='var(--acc)';
      msg.textContent='Thank you, '+name.split(/\s+/)[0]+'. We will notify you when the Bank launches.';
      form.reset();
    })
    .catch(function(err){msg.style.color='var(--coral)';msg.textContent=err.message||'Something went wrong. Please try again.';})
    .then(function(){sbtn.disabled=false;});
  });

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

  /* ---------- 3.6 The drawn line: built from where the stops sit, so the two can never drift apart ---------- */
  var SVG = 'http://www.w3.org/2000/svg';
  function drawnLine(box) {
    var stops = [].slice.call(box.querySelectorAll('.stop')), svg = document.createElementNS(SVG, 'svg');
    function add(tag, name) { var el = document.createElementNS(SVG, tag); el.setAttribute('class', name); svg.append(el); return el; }
    svg.setAttribute('class', 'path-line');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    var ghost = add('path', 'ghost'), solid = add('path', 'solid');
    var nodes = stops.map(function (s) { var c = add('circle', 'node on' + (s.matches('.now') ? ' now' : '')); c.setAttribute('r', 11); return c; });
    var tip = add('circle', 'tip');
    tip.setAttribute('r', 0);
    box.prepend(svg);
    var line = { box: box, stops: stops, solid: solid, nodes: nodes, tip: tip, at: [], len: 0 };
    line.lay = function () {
      var W = box.clientWidth, H = box.clientHeight, phone = window.innerWidth < 760;
      var ys = stops.map(function (s) { var n = s.firstElementChild; return s.offsetTop + n.offsetTop + Math.min(n.offsetHeight, 90) / 2; });
      var d = 'M' + (phone ? 12 : W / 2) + ' 0', x = phone ? 12 : W / 2, y = 0, marks = [];
      /* every join is vertical, so the line swings through the empty half of each row and meets each stop from above */
      function to(nx, ny) { var k = (ny - y) * 0.55; d += 'C' + x + ' ' + (y + k) + ' ' + nx + ' ' + (ny - k) + ' ' + nx + ' ' + ny; x = nx; y = ny; }
      function mark(i) { solid.setAttribute('d', d); marks.push(solid.getTotalLength()); nodes[i].setAttribute('cx', x); nodes[i].setAttribute('cy', y); }
      ys.forEach(function (ny, i) {
        if (phone) { to(12, ny); mark(i); return; }
        to(W * (i % 2 ? 0.54 : 0.46), ny); mark(i);
        if (i === ys.length - 1) return;
        to(W * (i % 2 ? 0.24 : 0.76), (ny + ys[i + 1]) / 2);
        if (i === 1) { var r = Math.min(58, (ys[2] - ny) * 0.2); d += 'a' + r + ' ' + r + ' 0 1 1 ' + -2 * r + ' 0a' + r + ' ' + r + ' 0 1 1 ' + 2 * r + ' 0'; }
      });
      to(phone ? 12 : W / 2, H);
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      ghost.setAttribute('d', d);
      solid.setAttribute('d', d);
      line.len = solid.getTotalLength();
      line.at = marks.map(function (m) { return m / line.len; });
    };
    line.lay();
    new ResizeObserver(function () { line.lay(); if (line.show) line.show(); }).observe(box);
    return line;
  }
  /* Drawings loop only while they can be seen */
  var awake = new IntersectionObserver(function (seen) { seen.forEach(function (e) { e.target.classList.toggle('asleep', !e.isIntersecting); }); });
  document.querySelectorAll('.cast li, .who, .stop, .topic').forEach(function (el) { awake.observe(el); });

  /* ---------- 3.9 Voice clips. A card gets a button only when it has data-clip="/audio/bvb/..." (and data-said, its transcript). ---------- */
  (function () {
    var cards = document.querySelectorAll('.who[data-clip], .spk-card[data-clip]'), sound = null, on = null;
    if (!cards.length) return;
    function icon(play) { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + (play ? 'M7 4l13 8-13 8z' : 'M6 4h4v16H6zM14 4h4v16h-4z') + '"/></svg>'; }
    function stop() {
      if (!on) return;
      sound.pause(); on.classList.remove('speaking');
      var b = on.querySelector('.play'); b.innerHTML = icon(true); b.setAttribute('aria-pressed', 'false'); b.style.removeProperty('--done');
      on = null;
    }
    cards.forEach(function (card) {
      var b = document.createElement('button'), said = document.createElement('span');
      b.type = 'button'; b.className = 'play'; b.innerHTML = icon(true);
      b.setAttribute('aria-label', 'Play a short clip of a ' + card.querySelector('h4, .pill').textContent + ' speaker');
      b.setAttribute('aria-pressed', 'false');
      said.className = 'sr'; said.textContent = card.dataset.said || '';
      card.append(b, said);
      b.addEventListener('click', function () {
        if (on === card) { stop(); return; }
        stop();
        if (!sound) {
          sound = new Audio();
          sound.addEventListener('ended', stop); sound.addEventListener('error', stop);
          sound.addEventListener('timeupdate', function () { if (on) on.querySelector('.play').style.setProperty('--done', sound.currentTime / sound.duration * 360 + 'deg'); });
        }
        on = card; sound.src = card.dataset.clip;
        card.classList.add('speaking'); b.innerHTML = icon(false); b.setAttribute('aria-pressed', 'true');
        sound.play().catch(stop);
      });
    });
  })();

  /* ---------- 3.12 Footer: the name fitted to the full width, and the line with its two loops ---------- */
  var foot = document.querySelector('.foot'), footName = foot.querySelector('.foot-name'), footPath = foot.querySelector('.foot-line path');
  function fitFooter() {
    var text = footName.firstElementChild, size = parseFloat(getComputedStyle(footName).fontSize);
    footName.style.fontSize = size * footName.clientWidth / text.offsetWidth * 0.995 + 'px';
    var W = foot.clientWidth, H = foot.clientHeight, r = W < 760 ? 34 : 74, y = H * 0.4;
    foot.querySelector('.foot-line').setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    function loop(x) { return 'S' + (x - r) + ' ' + y + ' ' + x + ' ' + y + 'a' + r + ' ' + r + ' 0 1 0 -0.1 0'; }
    footPath.setAttribute('d', 'M' + W * 0.9 + ' -20C' + W * 0.9 + ' ' + H * 0.2 + ' ' + W * 0.1 + ' ' + H * 0.02 + ' -30 ' + H * 0.2 + 'M-30 ' + H * 0.3 + 'C' + W * 0.1 + ' ' + H * 0.3 + ' ' + (W * 0.3 - r) + ' ' + y + ' ' + W * 0.3 + ' ' + y + 'a' + r + ' ' + r + ' 0 1 0 -0.1 0' + loop(W * 0.68) + 'S' + W * 0.9 + ' ' + y + ' ' + (W + 30) + ' ' + H * 0.3);
  }
  fitFooter();
  new ResizeObserver(fitFooter).observe(document.body);

  var lines = [].map.call(document.querySelectorAll('.path'), drawnLine);

  if (!window.gsap || !window.ScrollTrigger || !window.SplitText) { root.className = 'no-js'; return; }
  gsap.registerPlugin(ScrollTrigger, SplitText);
  gsap.defaults({ ease: 'power3.out' });

  /* A link such as #register jumps before the pinned sections add their height, so land again once they have. Never after the visitor has moved. */
  var moved = false;
  ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach(function (t) { window.addEventListener(t, function () { moved = true; }, { once: true, passive: true }); });
  function landOnHash() {
    var nav = performance.getEntriesByType('navigation')[0], to = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (to && !moved && (!nav || nav.type === 'navigate')) to.scrollIntoView();
  }

  var fontsReady = Promise.race([
    Promise.all([document.fonts.load('400 1em Anton'), document.fonts.load('600 1em "Instrument Sans"'), document.fonts.ready]),
    new Promise(function (done) { setTimeout(done, 1500); })
  ]).catch(function () {});

  fontsReady.then(function () {
    drawLine();
    fitFooter();
    lines.forEach(function (l) { l.lay(); });
    var mm = gsap.matchMedia(), introPlayed = false, landed = false;
    mm.add({
      motion: '(prefers-reduced-motion: no-preference)',
      reduce: '(prefers-reduced-motion: reduce)',
      phone: '(max-width: 759px)',
      wide: '(min-width: 1000px)'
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
      undo.push(countUp());
      undo.push(rideLine(lines[0]));
      if (ctx.conditions.wide) undo.push(questionPile());
      if (ctx.conditions.wide) document.querySelectorAll('.strip').forEach(function (el) { undo.push(slideStrip(el)); });
      undo.push(rideLine(lines[1]));
      headings();
      undo.push(listener());
      undo.push(closing());
      undo.push(reveals());
      ScrollTrigger.sort();
      ScrollTrigger.refresh();
      if (!landed) { landed = true; landOnHash(); }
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

  /* The live numbers, counted up once and left exactly as written */
  function countUp() {
    var undo = gsap.utils.toArray('.stats .n').map(function (el) {
      var text = el.textContent, m = /^(\D*)([\d,]+)(\D*)$/.exec(text);
      if (!m) return function () {};
      var n = { v: 0 }, end = +m[2].replace(/,/g, '');
      var tween = gsap.to(n, { v: end, duration: 0.9, ease: 'power2.out', scrollTrigger: { trigger: el, start: 'top 85%', once: true },
        onUpdate: function () { el.textContent = m[1] + Math.round(n.v).toLocaleString('en-GB') + m[3]; },
        onComplete: function () { el.textContent = text; } });
      return function () { tween.kill(); el.textContent = text; };
    });
    return function () { undo.forEach(function (f) { f(); }); };
  }

  /* 3.6 Scroll draws the line. A stop plays when the tip reaches it and rewinds when the tip goes back past it. */
  function rideLine(line) {
    var now = { p: 0 }, plays = line.stops.map(function (s, i) {
      var side = window.innerWidth < 760 || i % 2 ? -40 : 40, kids = [].slice.call(s.children);
      return gsap.timeline({ paused: true })
        .from(kids[0], { scale: 0, transformOrigin: '0 100%', duration: 0.55, ease: 'back.out(2)' }, 0)
        .from(kids[1], { x: side, autoAlpha: 0, duration: 0.6 }, 0.08)
        .from(kids.slice(2), { y: 24, autoAlpha: 0, duration: 0.6, stagger: 0.1, clearProps: 'transform' }, 0.2);
    });
    line.show = function () {
      var tip = line.solid.getPointAtLength(line.len * now.p);
      line.solid.style.strokeDasharray = line.len + ' ' + line.len;
      line.solid.style.strokeDashoffset = line.len * (1 - now.p);
      line.tip.setAttribute('cx', tip.x); line.tip.setAttribute('cy', tip.y); line.tip.setAttribute('r', now.p > 0.002 ? 15 : 0);
      line.at.forEach(function (at, i) {
        var on = now.p >= at - 0.004;
        if (line.nodes[i].classList.contains('on') === on) return;
        line.nodes[i].classList.toggle('on', on);
        plays[i][on ? 'play' : 'reverse']();
      });
    };
    line.nodes.forEach(function (n) { n.classList.remove('on'); });
    line.show();
    gsap.to(now, { p: 1, ease: 'none', onUpdate: function () { line.show(); }, scrollTrigger: { trigger: line.box, start: 'top 70%', end: 'bottom 60%', scrub: 1.2 } });
    return function () {
      line.show = null;
      plays.forEach(function (t) { t.progress(1).kill(); });
      line.solid.removeAttribute('style'); line.tip.setAttribute('r', 0);
      line.nodes.forEach(function (n) { n.classList.add('on'); });
    };
  }

  /* 3.7 The pile. Only when the longest card fits the screen whole; otherwise it stays a plain list. */
  function questionPile() {
    var box = document.querySelector('.qs'), cards = gsap.utils.toArray('.q'), rolls = gsap.utils.toArray('.roll span');
    function tooTall() { return cards[0].offsetHeight > window.innerHeight - 70; }
    function plain() { box.classList.remove('stacked', 'tight'); }
    box.classList.add('stacked');
    if (tooTall()) box.classList.add('tight');
    if (tooTall()) { plain(); return plain; }
    var slots = [{ x: 0, y: 0, rotation: 0 }, { x: 12, y: 12, rotation: 2 }, { x: -8, y: 20, rotation: -2.4 }];
    cards.forEach(function (c, i) { gsap.set(c, Object.assign({ zIndex: 3 - i }, slots[i])); });
    gsap.set(rolls.slice(1), { yPercent: 105 });
    var tl = gsap.timeline({ defaults: { ease: 'power1.inOut', duration: 0.5 }, scrollTrigger: { trigger: box, start: 'top top', end: '+=220%', pin: true, scrub: 0.6 } });
    [0, 1].forEach(function (i) {
      var t = 0.8 + i * 2;
      tl.to(cards[i], { x: function () { return -cards[i].offsetWidth * 1.06; }, y: -40, rotation: -8 }, t)
        .set(cards[i], { zIndex: -i }, t + 0.5)
        .to(cards[i], slots[2], t + 0.5)
        .to(cards[i + 1], slots[0], t + 0.5)
        .to(cards[(i + 2) % 3], slots[1], t + 0.5)
        .to(rolls[i], { yPercent: -105 }, t + 0.25)
        .to(rolls[i + 1], { yPercent: 0 }, t + 0.25);
    });
    tl.to({}, { duration: 0.9 }, 3.8);
    /* Keyboard: bring a card to the top when focus lands in it */
    function focus(e) {
      var i = cards.indexOf(e.target.closest('.q')), st = tl.scrollTrigger;
      if (i > -1) st.scroll(st.start + (st.end - st.start) * [0.05, 0.47, 0.95][i]);
    }
    box.addEventListener('focusin', focus);
    return function () { box.removeEventListener('focusin', focus); plain(); };
  }

  /* 3.11 The listener tilts towards whichever row opened last */
  function listener() {
    var ear = document.querySelector('.ear .spk'), fig = document.querySelector('.ear');
    function lean(e) {
      if (!e.target.matches('.acc')) return;
      ear.classList.toggle('loud', e.target.open);
      var a = e.target.getBoundingClientRect(), b = fig.getBoundingClientRect();
      var up = gsap.utils.clamp(-1, 1, (a.top + a.height / 2 - b.top - b.height / 2) / 300);
      gsap.to(fig, { rotation: e.target.open ? 3 + up * 5 : 0, transformOrigin: '50% 100%', duration: 0.9, ease: 'elastic.out(1, 0.5)' });
    }
    document.addEventListener('toggle', lean, true);
    return function () { document.removeEventListener('toggle', lean, true); };
  }

  /* 3.10 and 3.12 Lead-coloured panels wipe in with a round top edge; the footer name rises letter by letter */
  function closing() {
    gsap.utils.toArray('.wipe').forEach(function (p) {
      gsap.fromTo(p, { clipPath: 'inset(90px 5% 0px 5% round 80px 80px 0px 0px)' }, { clipPath: 'inset(0px 0% 0px 0% round 0px 0px 0px 0px)', ease: 'none', scrollTrigger: { trigger: p, start: 'top bottom', end: 'top 45%', scrub: true } });
    });
    gsap.fromTo(footPath, { strokeDasharray: '1 1', strokeDashoffset: 1 }, { strokeDashoffset: 0, ease: 'none', scrollTrigger: { trigger: foot, start: 'top 85%', end: 'max', scrub: 1 } });
    var split = new SplitText(footName.firstElementChild, { type: 'chars', aria: 'none' });
    gsap.from(split.chars, { yPercent: 60, scaleY: 0, transformOrigin: '50% 88%', duration: 1, stagger: 0.025, ease: 'elastic.out(1, 0.55)', scrollTrigger: { trigger: footName, start: 'top 95%', once: true } });
    return function () { split.revert(); };
  }

  /* 3.8 Scrolling down slides the strip sideways; the second one goes the other way. Cards straighten at the centre. */
  function slideStrip(el) {
    var view = el.querySelector('.strip-view'), track = el.querySelector('.track'), cards = [].slice.call(track.children);
    var way = +el.dataset.way;
    function plain() { el.classList.remove('pinned'); view.tabIndex = 0; cards.forEach(function (c) { c.style.rotate = ''; }); }
    function over() { return Math.max(0, track.offsetWidth - document.documentElement.clientWidth); }
    el.classList.add('pinned');
    view.removeAttribute('tabindex');
    if (!over() || el.scrollHeight > window.innerHeight + 4) { plain(); return plain; }
    function straighten() {
      var half = window.innerWidth / 2, x = gsap.getProperty(track, 'x');
      cards.forEach(function (c, i) {
        var off = gsap.utils.clamp(-1, 1, (c.offsetLeft + c.offsetWidth / 2 + x - half) / half);
        c.style.rotate = (i % 2 ? 2.5 : -2.5) * Math.abs(off) + 'deg';
      });
    }
    gsap.fromTo(track, { x: function () { return way > 0 ? 0 : -over(); } }, { x: function () { return way > 0 ? -over() : 0; }, ease: 'none', onUpdate: straighten,
      scrollTrigger: { trigger: el, start: 'top top', end: function () { return '+=' + over(); }, pin: true, scrub: 0.8, invalidateOnRefresh: true } });
    straighten();
    return plain;
  }

  /* 3.10 Section headings rise out of a mask, line by line, then go back to plain text */
  function headings() {
    gsap.utils.toArray('h2.display, .closing').forEach(function (h) {
      var split = new SplitText(h, { type: 'lines', mask: 'lines', aria: 'none' });
      gsap.from(split.lines, { yPercent: 110, duration: 0.9, stagger: 0.08, scrollTrigger: { trigger: h, start: 'top 82%', once: true }, onComplete: function () { split.revert(); } });
    });
  }
  function reveals() {
    var io = new IntersectionObserver(function (seen) {
      seen.filter(function (e) { return e.isIntersecting; }).forEach(function (e, i) {
        e.target.style.setProperty('--i', i);
        e.target.classList.add('in');
        io.unobserve(e.target);
      });
    }, { rootMargin: '0px 0px -10% 0px' });
    document.querySelectorAll('.rise, .fade, .type').forEach(function (el) { io.observe(el); });
    return function () { io.disconnect(); };
  }
})();
