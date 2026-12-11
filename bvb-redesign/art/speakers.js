/* The cast, drawn by hand: ink brush over loose paint, on a 240 x 300 grid.
   Every speaker is their own drawing. What they share is the hand: the same brush, the same
   off-register colour, the same waveform voice.
   Usage: <div data-speaker="glaswegian"></div>. The art is decorative, the label lives in the HTML.
   Appearance is deliberately not tied to group: mix tone, age, hair and dress across the whole cast.
   Bodies run on past y=300 so a speaker can bob or hop without showing a cut edge. */
(function () {
  'use strict';
  var INK = '#17130E', PAPER = '#FFF4E4';

  /* Six skin tones, each with its painted shadow. The darkest still holds 3:1 against the ink. */
  var TONES = [['#F9D8BC', '#F0B994'], ['#EFBE94', '#DC9C6C'], ['#D99B6C', '#C07B4B'],
               ['#BD7A4A', '#9C5C34'], ['#A0603A', '#804628'], ['#8C5233', '#6E3D24']];

  /* ---------- The hand ---------- */
  function rng(seed) {
    return function () {
      seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function pts(s) {
    return typeof s !== 'string' ? s : s.trim().split(/\s+/).map(function (p) { return p.split(',').map(Number); });
  }
  /* Curve through the points (Catmull-Rom), sampled about every 3 units. */
  function curve(p, closed) {
    var out = [], n = p.length, last = closed ? n : n - 1;
    function at(i) { return closed ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))]; }
    for (var i = 0; i < last; i++) {
      var a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
      var steps = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 3));
      for (var s = 0; s < steps; s++) {
        var t = s / steps, t2 = t * t, t3 = t2 * t;
        out.push([0, 1].map(function (k) {
          return 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3);
        }));
      }
    }
    if (!closed) out.push(p[n - 1]);
    return out;
  }
  function poly(p) {
    return 'M' + p.map(function (q) { return q[0].toFixed(1) + ' ' + q[1].toFixed(1); }).join('L') + 'Z';
  }
  /* One brush stroke: swells, thins, wanders and tapers off like a loaded brush. */
  function brush(path, w, seed, colour, o) {
    o = o || {};
    var r = rng(seed), a = r() * 6.3, b = r() * 6.3, c = r() * 6.3, e = r() * 6.3;
    var p = curve(pts(path)), len = [0], left = [], right = [];
    for (var i = 1; i < p.length; i++) len[i] = len[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    var total = len[p.length - 1], lead = Math.min(26, total * 0.4);
    p.forEach(function (q, i) {
      var f = p[Math.max(0, i - 1)], g = p[Math.min(p.length - 1, i + 1)];
      var dx = g[0] - f[0], dy = g[1] - f[1], m = Math.hypot(dx, dy) || 1, l = len[i];
      var nx = -dy / m, ny = dx / m;
      var press = 1 + 0.26 * Math.sin(a + l / 21) + 0.13 * Math.sin(b + l / 8);
      var ends = o.blunt ? 1 : Math.min(1, 0.22 + 0.78 * Math.min(l, total - l) / lead);
      var half = w / 2 * press * ends, sway = (o.sway == null ? 0.9 : o.sway) * Math.sin(c + l / 17);
      var rough = o.rough ? (r() - 0.5) * o.rough : 0;
      left.push([q[0] + nx * (sway + half + rough), q[1] + ny * (sway + half + rough)]);
      right.unshift([q[0] + nx * (sway - half + rough * Math.sin(e + i)), q[1] + ny * (sway - half + rough * Math.sin(e + i))]);
    });
    return '<path d="' + poly(left.concat(right)) + '" fill="' + (colour || INK) + '"' + (o.opacity ? ' opacity="' + o.opacity + '"' : '') + '/>';
  }
  /* A patch of paint. Sits slightly off the ink, like a print pulled by hand. */
  function paint(path, colour, seed, o) {
    o = o || {};
    var r = rng(seed), a = r() * 6.3, b = r() * 6.3, j = o.loose == null ? 1.4 : o.loose;
    var p = curve(pts(path), true).map(function (q, i) {
      return [q[0] + (o.dx == null ? 2.5 : o.dx) + j * Math.sin(a + i / 5), q[1] + (o.dy == null ? 2 : o.dy) + j * Math.sin(b + i / 6)];
    });
    return '<path d="' + poly(p) + '" fill="' + colour + '"' + (o.opacity ? ' opacity="' + o.opacity + '"' : '') + '/>';
  }
  function ring(cx, cy, rx, ry, n, from, to) {
    var out = [];
    for (var i = 0; i <= n; i++) {
      var t = (from + (to - from) * i / n) * Math.PI / 180;
      out.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)]);
    }
    return out;
  }
  /* Little looped curl */
  function curl(x, y, r, seed, colour, w) {
    var q = rng(seed), start = q() * 360, out = [];
    for (var i = 0; i <= 9; i++) {
      var t = (start + i * 52) * Math.PI / 180, k = r * (1 - i / 13);
      out.push([x + k * Math.cos(t), y + k * Math.sin(t) * 0.9]);
    }
    return brush(out, w, seed, colour, { sway: 0.4 });
  }

  /* ---------- Painted backdrops: wide swipes of one colour, with the bristles showing ---------- */
  function swipes(list, colour, seed) {
    return list.map(function (s, i) {
      return brush(s, 34, seed + i, colour, { rough: 3, sway: 2 });
    }).join('');
  }
  function bristles(list, seed) {
    return list.map(function (s, i) { return brush(s, 1.8, seed + i, PAPER, { opacity: 0.75 }); }).join('');
  }
  var BACKDROPS = {
    circle: function (c) {
      return paint(ring(120, 152, 104, 106, 15, 0, 336), c, 3, { loose: 3 }) +
        swipes(['20,96 60,48 118,36 178,50', '216,110 232,156 214,212', '8,196 30,236 76,262'], c, 11) +
        bristles(['34,84 70,50 122,40 166,48', '42,90 74,60 112,50', '222,128 224,160 212,196', '20,204 40,234 70,252'], 21);
    },
    arch: function (c) {
      return paint('22,460 20,260 22,130 48,62 104,30 160,36 206,78 220,140 218,270 220,460', c, 5, { loose: 3 }) +
        swipes(['16,250 12,150 34,74 86,28 140,20', '150,24 204,62 228,120 226,230'], c, 31) +
        bristles(['24,216 22,150 42,84 88,40', '32,180 34,136 50,94', '176,44 208,84 220,140 218,200', '196,82 210,120 212,160'], 41);
    },
    scallop: function (c) {
      var d = '';
      for (var i = 0; i < 9; i++) {
        var t = (i * 40 - 90) * Math.PI / 180, x = 122 + 78 * Math.cos(t), y = 152 + 78 * Math.sin(t);
        d += paint(ring(x, y, 41, 39, 8, 0, 320), c, 50 + i, { loose: 2.5 });
      }
      return d + paint(ring(122, 152, 84, 84, 10, 0, 330), c, 60) +
        bristles(['66,66 88,44 112,40', '190,74 212,98 216,124', '24,140 22,168 34,190', '150,38 172,46 184,62'], 61);
    }
  };

  /* ---------- Shared bits of face ---------- */
  function eye(x, y, seed, o) {
    o = o || {};
    return '<g class="spk-eye">' + paint(ring(x, y, o.r || 4.2, (o.r || 4.2) * 1.35, 6, 0, 300), INK, seed, { dx: 0, dy: 0, loose: 0.4 }) +
      (o.lid === false ? '' : brush([[x - 9, y - 3], [x - 2, y - 8.5], [x + 8, y - 5]], 3, seed + 1)) + '</g>';
  }
  /* A quiet smile, and an open mouth for when they talk. */
  function mouth(x, y, seed) {
    function at(list) { return list.map(function (q) { return [x + q[0], y + q[1]]; }); }
    return '<g class="spk-smile">' + brush(at([[-21, -5], [-11, 1], [0, 3], [11, 1], [21, -6]]), 4.6, seed) + '</g>' +
      '<g class="spk-open">' +
        paint(at([[-22, -7], [-11, -4], [0, -3], [11, -4], [22, -8], [17, 4], [8, 11], [-1, 13], [-10, 10], [-18, 3]]), INK, seed, { dx: 0, dy: 0, loose: 0.5 }) +
        paint(at([[-9, 7], [0, 4], [8, 6], [5, 10], [-1, 11.5], [-6, 10]]), '#FF4A1C', seed + 1, { dx: 0, dy: 0, loose: 0.3 }) +
      '</g>';
  }
  /* The signature: the voice as a waveform, brushed in the air beside whoever is talking.
     It stays off the face on purpose: bars on a mouth read as stitches or teeth. dir is 1 or -1. */
  function voice(x, y, dir, seed) {
    return '<g class="spk-sound">' + [12, 26, 38, 22, 11].map(function (h, i) {
      var cx = x + dir * i * 9.5, lean = (rng(seed + i)() - 0.5) * 3;
      return '<g class="spk-bar">' + brush([[cx - lean, y - h / 2], [cx, y], [cx + lean, y + h / 2]], 5.6, seed + i, INK, { sway: 0.3, blunt: true }) + '</g>';
    }).join('') + '</g>';
  }
  function hatch(list, seed, colour) {
    return list.map(function (s, i) { return brush(s, 2.2, seed + i, colour); }).join('');
  }

  /* ---------- The drawings. paint: colour under the ink. ink(s): line work, redrawn with a new
     seed for the second frame so the line gently breathes. ---------- */
  var CAST = {
    ssbe: {
      backdrop: 'circle', colour: '#BFD4FF',
      paint: function () {
        var skin = TONES[5], hair = '#2B1810', d = '';
        d += paint(ring(114, 104, 60, 56, 13, 0, 332), hair, 101, { loose: 4 });
        d += paint('94,186 140,192 146,226 122,250 92,228', skin[0], 102);
        d += paint('96,192 140,196 142,212 120,216 104,208', skin[1], 103);
        d += paint('92,222 148,222 136,246 122,262 108,246', PAPER, 104);
        d += paint('96,220 58,234 26,256 12,300 6,460 234,460 230,304 214,258 180,234 146,222 138,246 122,266 106,246', '#12A56B', 105);
        d += paint('26,262 12,304 8,460 46,460 44,320', '#0E7C4A', 106);
        d += paint('118,80 84,92 74,122 76,152 86,180 106,200 128,203 148,192 160,168 166,146 162,126 164,106 146,86', skin[0], 107);
        d += paint('76,120 78,154 88,182 108,200 122,202 102,184 92,156 88,126', skin[1], 108);
        d += paint(ring(72, 148, 9, 13, 7, 0, 310), skin[0], 109);
        d += paint(ring(150, 162, 9, 6, 6, 0, 300), '#FF4A1C', 110, { opacity: 0.4 });
        d += paint('72,128 66,98 88,74 122,66 154,76 172,104 168,126 154,112 140,102 122,108 104,102 90,114 80,132', hair, 111, { loose: 3 });
        [[62, 92, 11], [74, 66, 12], [98, 50, 12], [126, 46, 12], [152, 58, 12], [172, 82, 11], [176, 108, 10], [56, 118, 10], [60, 140, 8]].forEach(function (c, i) { d += curl(c[0], c[1], c[2], 120 + i, hair, 7); });
        [[78, 88, 8], [94, 70, 9], [116, 64, 9], [138, 68, 9], [156, 86, 8], [88, 104, 7], [108, 88, 8], [130, 90, 8], [150, 104, 6], [66, 112, 7]].forEach(function (c, i) { d += curl(c[0], c[1], c[2], 140 + i, '#A05A34', 2.6); });
        d += paint(ring(68, 174, 7, 8, 7, 0, 310), '#FFC21A', 160);
        return d;
      },
      ink: function (s) {
        return brush('78,130 76,154 86,181 106,201 128,204 149,192 161,168 166,146 163,126', 4.6, s) +
          brush('79,138 66,135 63,150 70,161 78,160', 3.8, s + 1) + brush('69,144 72,149 70,154', 2.4, s + 2) +
          brush('134,128 142,148 147,158 141,163 133,161', 3.6, s + 3) +
          brush('99,126 109,119 123,122', 5, s + 4) + brush('141,121 151,117 160,122', 4.6, s + 5) +
          brush('96,198 96,212 92,222', 4, s + 6) + brush('142,196 143,210 148,221', 4, s + 7) +
          brush('93,220 60,233 28,254 14,296 8,380', 5, s + 8) + brush('148,221 182,234 214,256 229,300 232,380', 5, s + 9) +
          brush('93,221 99,244 88,262 106,256 122,268', 4, s + 10) + brush('149,221 146,244 156,262 138,256 122,268', 4, s + 11) +
          brush('122,268 124,320 121,400', 3.6, s + 12) + brush('54,290 50,330 52,390', 3.4, s + 13) +
          hatch(['126,286 133,285', '126,296 134,295', '190,272 200,284', '182,276 194,292', '176,282 186,296'], s + 14) +
          brush('69,160 68,166', 2.4, s + 20) + brush(ring(68, 174, 7.5, 8.5, 8, -80, 270), 2.6, s + 21) +
          brush('120,197 132,197', 2.4, s + 22);
      },
      face: function () { return eye(113, 141, 170) + eye(150, 140, 173) + mouth(130, 180, 176) + voice(188, 176, 1, 180); }
    },

    glaswegian: {
      backdrop: 'arch', colour: '#FF4A1C',
      paint: function () {
        var skin = TONES[2], hair = '#4A2415', d = '';
        d += paint('70,110 176,106 186,170 178,208 150,214 92,214 62,204 60,160', hair, 201, { loose: 2 });
        d += paint('102,186 148,184 152,226 128,242 98,228', skin[0], 202);
        d += paint('104,196 146,186 150,204 130,214 108,212', skin[1], 203);
        d += paint('98,222 62,236 28,258 12,304 6,460 234,460 230,300 212,256 180,234 152,220 138,236 112,238', '#1F3BFF', 204);
        d += brush('20,284 66,270 120,278 176,268 222,282', 17, 205, '#FFC21A', { rough: 2 });
        d += brush('12,324 66,312 120,320 180,310 228,322', 17, 206, '#FFC21A', { rough: 2 });
        d += paint('124,78 164,104 167,140 158,170 136,196 116,203 98,194 82,168 77,144 80,126 80,104 98,84', skin[0], 207);
        d += paint('150,96 168,120 167,144 158,171 138,195 122,201 140,178 150,150', skin[1], 208);
        d += paint(ring(92, 160, 9, 6, 6, 0, 300), '#FF4A1C', 209, { opacity: 0.45 });
        d += paint('112,60 150,56 184,82 196,130 194,178 184,214 162,208 168,170 166,134 152,110 128,94 106,108 90,124 78,146 74,184 66,212 46,198 46,150 56,100 80,70', hair, 210, { loose: 2 });
        ['124,64 84,86 64,128 58,190', '118,72 84,100 72,134 68,180', '136,64 172,92 184,140 178,204', '130,74 160,96 174,132 174,180', '126,82 104,100 88,118', '146,68 180,104 188,160'].forEach(function (p, i) { d += brush(p, 3.2, 220 + i, '#A3552E'); });
        return d;
      },
      ink: function (s) {
        return brush('79,132 77,146 83,169 98,195 116,204 136,197 157,172 164,150', 4.6, s) +
          brush('108,128 99,148 95,158 101,163 109,161', 3.6, s + 1) +
          brush('82,124 91,118 102,121', 5, s + 2) + brush('119,121 131,115 145,121', 5, s + 3) +
          brush('104,200 103,214 98,223', 4, s + 4) + brush('147,190 148,208 153,221', 4, s + 5) +
          brush('99,223 112,236 128,240 142,234 153,221', 4.2, s + 6) + brush('95,227 111,242 128,247 144,241 157,226', 2.6, s + 7) +
          brush('97,223 62,236 29,257 14,300 8,380', 5, s + 8) + brush('154,221 182,234 212,255 228,300 233,380', 5, s + 9) +
          brush('188,292 193,330 190,390', 3.4, s + 10) + brush('50,296 46,330 48,390', 3.4, s + 11) +
          brush('118,56 78,72 54,104 44,152 44,200 54,211', 4, s + 12) + brush('122,56 160,58 188,86 198,132 196,180 187,214', 4, s + 13) +
          brush('126,92 106,107 89,125 78,148', 3, s + 14) + brush('124,60 134,48 148,46', 2.6, s + 15) + brush('62,206 58,218 48,222', 2.6, s + 16) +
          hatch(['128,208 136,202', '132,214 142,206', '138,218 146,211'], s + 17) +
          brush('104,197 115,198', 2.4, s + 22);
      },
      face: function () { return eye(92, 139, 270) + eye(131, 139, 273) + mouth(112, 179, 276) + voice(38, 176, -1, 280); }
    },

    geordie: {
      backdrop: 'scallop', colour: '#FFC21A',
      paint: function () {
        var skin = TONES[0], hair = '#D9D3C9', d = '';
        d += paint('98,186 148,184 152,226 98,226', skin[1], 301);
        d += paint('92,222 58,236 28,258 12,304 6,460 234,460 230,300 212,256 184,234 154,222', '#8E4BFF', 302);
        d += paint('212,262 230,304 234,460 196,460 198,320', '#6E33D6', 303);
        d += paint('120,80 154,88 168,118 168,150 160,178 142,198 118,206 96,198 82,176 76,148 80,124 78,104 94,86', skin[0], 304);
        d += paint('154,96 169,122 168,152 160,178 146,192 150,150', skin[1], 305);
        d += paint(ring(171, 148, 8, 13, 7, 0, 310), skin[0], 306);
        d += paint(ring(88, 160, 8, 5, 6, 0, 300), '#FF4A1C', 307, { opacity: 0.4 });
        d += paint('79,156 83,184 97,205 119,214 146,206 164,182 170,150 158,160 146,166 128,165 112,170 96,166', hair, 308, { loose: 2.4 });
        d += paint('78,130 68,106 78,78 106,58 142,56 172,76 182,110 174,140 165,122 158,102 136,101 112,97 98,88 92,104 84,116', hair, 309, { loose: 2.4 });
        ['100,86 128,70 160,82 176,118', '104,92 132,84 158,98', '96,84 82,94 76,120'].forEach(function (p, i) { d += brush(p, 4.5, 310 + i, '#A9A297'); });
        d += paint('74,208 98,222 128,226 158,216 174,204 184,222 168,246 128,256 88,248 66,230', '#FF7BB5', 320);
        d += paint('136,244 162,238 174,300 170,334 142,336 138,292', '#FF7BB5', 321);
        d += brush('92,220 88,234 92,247', 7, 322, PAPER) + brush('118,226 116,240 118,253', 7, 323, PAPER) + brush('148,221 152,234 148,248', 7, 324, PAPER) +
          brush('140,276 156,272 170,274', 7, 325, PAPER) + brush('140,296 156,292 173,294', 7, 326, PAPER);
        return d;
      },
      ink: function (s) {
        return brush('80,126 76,146 80,166', 4.4, s) + brush('165,122 169,146 163,168', 4, s + 1) +
          brush('80,164 84,185 98,206 120,215 146,207 164,184 170,162', 4, s + 2) +
          brush('170,138 180,136 182,150 175,161 168,160', 3.8, s + 3) +
          brush('112,142 103,157 100,164 107,168 115,166', 3.6, s + 4) +
          brush('82,118 95,111 108,116', 6, s + 5, '#6F6A62') + brush('123,115 138,109 154,116', 6, s + 6, '#6F6A62') +
          brush(ring(96, 141, 17, 16, 12, -100, 268), 3.8, s + 7) + brush(ring(137, 141, 18, 16.5, 12, -80, 286), 3.8, s + 8) +
          brush('113,138 117,134 120,138', 3.4, s + 9) + brush('155,137 170,136', 3.2, s + 10) +
          brush('80,128 68,106 78,78 106,58 142,55 172,75 183,110 175,138', 4, s + 11) +
          brush('98,86 128,64 164,78', 2.8, s + 12) + brush('98,88 112,97 136,101 158,102 166,122', 3, s + 13) + brush('106,58 100,46 90,44', 2.6, s + 14) + brush('118,55 116,44 124,36', 2.6, s + 15) +
          hatch(['92,188 96,198', '100,194 104,204', '142,192 140,202', '152,182 150,194', '158,170 158,182', '86,174 88,184', '122,201 122,210'], s + 16, '#6F6A62') +
          brush('74,207 98,223 128,227 158,217 175,203', 4, s + 24) + brush('66,228 88,248 128,257 168,247 186,222', 4.2, s + 25) + brush('74,207 65,218 66,229', 3.6, s + 26) + brush('175,203 185,212 185,223', 3.6, s + 27) +
          brush('137,256 139,294 142,338', 3.8, s + 28) + brush('163,249 174,300 171,338', 3.8, s + 29) +
          brush('64,232 34,252 16,292 8,380', 5, s + 30) + brush('186,232 212,254 229,300 233,380', 5, s + 31) + brush('52,294 48,330 50,390', 3.4, s + 32) +
          brush('108,107 122,108 138,110', 2, s + 33);
      },
      face: function () { return eye(97, 142, 370, { lid: false, r: 4 }) + eye(136, 142, 373, { lid: false, r: 4 }) + mouth(116, 185, 376) + voice(58, 178, -1, 380); }
    }
  };

  function draw(o) {
    return '<svg class="spk" viewBox="0 0 240 300" aria-hidden="true" focusable="false">' +
      '<g class="spk-back">' + BACKDROPS[o.backdrop](o.colour) + '</g>' +
      '<g class="spk-fig">' + o.paint() +
      '<g class="spk-ink">' + o.ink(1000) + '</g><g class="spk-ink spk-ink2">' + o.ink(2000) + '</g>' +
      o.face() + '</g></svg>';
  }

  document.querySelectorAll('[data-speaker]').forEach(function (el) {
    el.innerHTML = draw(CAST[el.dataset.speaker]);
  });
})();
