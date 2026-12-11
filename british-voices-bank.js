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
    squircle: function (c) {
      return paint('30,84 58,54 120,46 184,54 212,84 219,150 212,224 184,254 120,262 56,254 28,224 21,150', c, 7, { loose: 3 }) +
        swipes(['10,86 60,46 140,36 206,50', '224,120 230,190 206,252', '10,170 14,226 50,262'], c, 71) +
        bristles(['34,78 74,54 140,48', '210,96 218,150 212,206', '24,160 26,206 42,240', '160,52 188,62 204,82'], 81);
    },
    pill: function (c) {
      return paint('46,460 44,240 46,124 64,60 120,28 178,60 196,124 198,240 196,460', c, 9, { loose: 3 }) +
        swipes(['36,206 36,112 66,46 124,18', '160,32 200,82 208,160 204,244'], c, 91) +
        bristles(['46,180 46,116 70,62', '58,140 62,96 84,60', '184,70 202,120 204,200', '120,26 148,32 168,48'], 95);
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
  function voice(x, y, dir, seed, colour) {
    return '<g class="spk-sound">' + [12, 26, 38, 22, 11].map(function (h, i) {
      var cx = x + dir * i * 9.5, lean = (rng(seed + i)() - 0.5) * 3;
      return '<g class="spk-bar">' + brush([[cx - lean, y - h / 2], [cx, y], [cx + lean, y + h / 2]], 5.6, seed + i, colour || INK, { sway: 0.3, blunt: true }) + '</g>';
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

  /* ---------- Shared anatomy for the rest of the cast, always redrawn to each person's own
     proportions: dir 1 looks right, -1 looks left, w and h stretch the face. ---------- */
  function person(dir, w, h, tone) {
    var skin = TONES[tone];
    function m(path) {
      return pts(path).map(function (p) { return [120 + dir * (p[0] - 120) * w, 80 + (p[1] - 80) * h]; });
    }
    return {
      m: m,
      neck: function (seed) {
        return paint(m('94,186 144,190 148,228 122,246 92,230'), skin[0], seed) + paint(m('96,194 142,194 144,212 122,218 102,210'), skin[1], seed + 1);
      },
      head: function (seed, blush) {
        return paint(m('118,80 84,92 74,122 76,152 86,180 106,200 128,203 148,192 160,168 166,146 162,126 164,106 146,86'), skin[0], seed) +
          paint(m('76,120 78,154 88,182 108,200 122,202 102,184 92,156 88,126'), skin[1], seed + 1) +
          paint(m(ring(72, 148, 9, 13, 7, 0, 310)), skin[0], seed + 2) +
          paint(m(ring(150, 162, 9, 6, 6, 0, 300)), '#FF4A1C', seed + 3, { opacity: blush || 0.4 });
      },
      line: function (s, o) {
        o = o || {};
        var nose = ['134,128 142,148 147,158 141,163 133,161', '136,130 139,146 149,155 146,163 134,163', '133,132 140,150 143,159 136,163 129,160'][o.nose || 0];
        return brush(m('78,130 76,154 86,181 106,201 128,204 149,192 161,168 166,146 163,126'), 4.6, s) +
          (o.ear === false ? '' : brush(m('79,138 66,135 63,150 70,161 78,160'), 3.8, s + 1) + brush(m('69,144 72,149 70,154'), 2.4, s + 2)) +
          brush(m(nose), 3.6, s + 3) +
          (o.brow === false ? '' : brush(m('99,126 109,119 123,122'), o.brow || 5, s + 4, o.browColour) + brush(m('141,121 151,117 160,122'), o.brow || 4.6, s + 5, o.browColour)) +
          brush(m('96,198 96,212 92,224'), 4, s + 6) + brush(m('142,196 143,210 147,223'), 4, s + 7);
      },
      face: function (seed, o) {
        o = o || {};
        var a = m([[113, 141]])[0], b = m([[150, 140]])[0], c = m([[130, 180]])[0], v = m([[188, 176]])[0];
        return eye(a[0], a[1], seed, o) + eye(b[0], b[1], seed + 3, o) + mouth(c[0], c[1], seed + 6) + voice(v[0], v[1], dir, seed + 10, o.voice);
      }
    };
  }
  function torso(colour, shade, seed, dir) {
    var side = dir > 0 ? '30,260 12,304 8,460 44,460 42,322' : '212,260 230,304 234,460 198,460 200,322';
    return paint('95,220 58,234 27,257 12,302 6,460 234,460 230,302 213,257 182,234 147,220 122,240', colour, seed) + paint(side, shade, seed + 1);
  }
  function torsoInk(s) {
    return brush('94,221 60,234 28,256 14,298 8,380', 5, s) + brush('147,221 181,234 213,256 228,300 233,380', 5, s + 1) +
      brush('52,292 48,330 50,390', 3.4, s + 2) + brush('190,290 194,328 191,390', 3.4, s + 3);
  }
  function crew(s) { return brush('93,221 106,237 122,242 137,236 148,221', 4.2, s) + brush('88,226 104,244 122,250 140,243 153,226', 2.6, s + 1); }
  function many(list, seed, colour, w, o) { return list.map(function (p, i) { return brush(p, w, seed + i, colour, o); }).join(''); }

  (function () {
    var P = person(1, 0.96, 1, 4), hair = '#2B1810';
    CAST.doric = {
      backdrop: 'squircle', colour: '#12A56B',
      paint: function () {
        return many(['78,140 60,186 56,246', '86,146 76,196 76,252', '70,130 46,176 38,232'].map(P.m), 400, hair, 13, { blunt: true }) +
          P.neck(405) + torso('#FF7BB5', '#E0568F', 407, 1) + P.head(410) +
          paint(P.m(ring(112, 38, 32, 25, 11, 0, 328)), hair, 415, { loose: 2.5 }) +
          paint(P.m('72,132 68,100 86,74 120,64 154,76 171,106 166,128 152,106 128,96 102,99 87,112 80,136'), hair, 416, { loose: 2 }) +
          many(['82,120 88,92 102,72', '98,104 103,84 111,70', '119,98 119,80 119,68', '139,101 135,82 128,70', '157,112 150,90 137,74'].map(P.m), 420, '#A05A34', 2.8) +
          many([ring(112, 38, 21, 15, 9, 10, 250), ring(112, 38, 10, 7, 7, 170, 430)].map(P.m), 426, '#A05A34', 2.8) +
          brush(P.m('84,72 100,64 122,61 144,68'), 10, 430, '#FFC21A', { blunt: true }) +
          many(['52,240 60,242', '70,246 80,248', '34,226 43,228'].map(P.m), 432, '#FFC21A', 9, { blunt: true }) +
          many(['58,168 68,174', '56,188 64,194', '54,210 62,214', '78,176 84,182', '74,198 82,203', '72,220 80,224'].map(P.m), 440, '#A05A34', 2.4);
      },
      ink: function (s) {
        return P.line(s, { nose: 2, brow: 4.6 }) + torsoInk(s + 10) + crew(s + 15) +
          brush(P.m(ring(112, 38, 33, 26, 14, 100, 420)), 3.6, s + 20) + brush(P.m('74,128 67,102 84,76'), 3.6, s + 21) + brush(P.m('152,74 172,104 167,128'), 3.6, s + 22) +
          hatch(['110,276 116,284 122,276', '130,292 136,300 142,292', '90,294 96,302 102,294', '150,272 156,280 162,272'], s + 24) + brush(P.m('120,198 132,198'), 2.4, s + 30);
      },
      face: function () { return P.face(450); }
    };
  })();

  (function () {
    var P = person(-1, 1, 0.98, 1), hair = '#EFE9DF', strand = '#B3AA9B';
    CAST.scouse = {
      backdrop: 'pill', colour: '#FF7BB5',
      paint: function () {
        return paint(P.m('60,106 56,146 70,184 94,192 98,130'), hair, 500, { loose: 3 }) + P.neck(501) + torso('#12A56B', '#0E7C4A', 503, -1) +
          paint('86,206 120,216 154,205 160,234 122,247 82,233', '#12A56B', 505) + P.head(506, 0.5) +
          paint(P.m('74,140 56,112 64,72 98,48 142,46 176,68 186,104 174,134 164,114 146,102 124,108 104,102 92,114 84,140'), hair, 510, { loose: 4 }) +
          many(['72,112 80,78 112,62 148,66 174,94', '80,122 92,90 122,78 152,86 170,110', '90,108 110,92 136,92', '66,120 64,98 72,82', '62,132 62,152 74,174'].map(P.m), 511, strand, 3.2) +
          ring(120, 250, 46, 34, 8, 172, 8).map(function (c, i) { return paint(ring(c[0], c[1], 7.5, 7, 7, 0, 310), '#FFC21A', 520 + i, { dx: 1.5, dy: 1 }); }).join('') +
          paint(P.m(ring(68, 173, 7, 9, 7, 0, 310)), '#FF4A1C', 530);
      },
      ink: function (s) {
        return P.line(s, { nose: 0, brow: 4, browColour: '#6F6A62' }) + torsoInk(s + 10) +
          brush(P.m('84,138 74,140 56,112 64,72 98,47 142,45 176,67 187,104 174,134'), 3.8, s + 15) + brush(P.m('58,118 55,148 70,184 88,190'), 3.6, s + 16) +
          brush(P.m('164,116 146,102 124,108 104,102 92,114'), 2.8, s + 17) + brush(P.m('98,47 92,38 82,38'), 2.6, s + 18) +
          brush('84,207 81,232 122,247 161,233 156,205', 4, s + 19) + hatch(['100,216 99,232', '114,219 114,236', '130,218 131,236', '144,214 147,230'], s + 20) +
          ring(120, 250, 46, 34, 8, 172, 8).map(function (c, i) { return brush(ring(c[0], c[1], 8, 7.5, 7, 20, 340), 2.2, s + 30 + i); }).join('') +
          hatch([P.m('98,148 90,144'), P.m('98,152 91,152'), P.m('106,170 103,177'), P.m('108,108 128,112')], s + 40) + brush(P.m(ring(68, 173, 7.5, 9.5, 8, -80, 270)), 2.4, s + 45);
      },
      face: function () { return P.face(550); }
    };
  })();

  (function () {
    var P = person(1, 1.04, 1.02, 3), hair = '#3A2116';
    CAST.welsh = {
      backdrop: 'arch', colour: '#1F3BFF',
      paint: function () {
        return P.neck(600) + torso('#FF4A1C', '#D4330A', 602, 1) + paint('92,220 108,236 122,242 138,235 149,220 156,230 140,248 122,254 104,248 86,230', PAPER, 604) + P.head(605) +
          paint(P.m('76,140 82,184 104,208 128,213 152,200 166,170 168,146 158,160 146,166 130,164 112,168 98,170 88,150'), hair, 610, { loose: 2.5 }) +
          paint(P.m(ring(131, 181, 27, 14, 10, 0, 325)), TONES[3][0], 611, { dx: 0, dy: 0 }) +
          many(['84,170 92,190', '92,180 102,198', '106,192 114,206', '124,202 128,210', '142,196 146,204', '156,178 154,190'].map(P.m), 612, '#8A4B2C', 2.6) +
          paint(P.m('70,112 66,80 86,48 122,38 156,48 174,80 174,108 120,100'), '#FFC21A', 620) +
          paint(P.m(ring(122, 32, 17, 14, 8, 0, 318)), PAPER, 621, { loose: 2.5 }) +
          paint(P.m('62,122 60,98 90,88 122,86 154,88 180,98 178,120 150,112 120,110 90,113'), '#E8A200', 622) +
          many(['92,58 84,84', '122,46 122,82', '150,56 158,84'].map(P.m), 625, '#E8A200', 4);
      },
      ink: function (s) {
        return P.line(s, { nose: 1, brow: 5.5 }) + torsoInk(s + 10) + crew(s + 15) +
          brush(P.m('68,94 68,76 88,48 122,38 156,48 175,78 175,94'), 4, s + 20) + brush(P.m('62,122 60,98 90,88 122,86 154,88 180,98 179,121'), 4, s + 21) + brush(P.m('64,122 90,113 120,110 150,112 178,121'), 3.6, s + 22) +
          hatch(['74,98 74,114', '90,94 90,108', '106,92 106,106', '122,91 122,105', '138,92 138,106', '154,94 154,108', '168,99 168,113'].map(P.m), s + 24) +
          hatch(['112,26 108,18', '122,20 122,12', '132,25 138,18', '137,33 144,32', '107,34 100,34'].map(P.m), s + 34);
      },
      face: function () { return P.face(650, { voice: PAPER }); }
    };
  })();

  (function () {
    var P = person(-1, 0.97, 1.02, 0), hair = '#C8431A', glow = '#FF9A55';
    CAST.mle = {
      backdrop: 'circle', colour: '#8E4BFF',
      paint: function () {
        return paint(P.m('120,58 66,84 50,130 54,164 38,204 44,250 76,262 100,240 150,240 178,256 198,234 188,190 194,150 180,96 152,62'), hair, 700, { loose: 4 }) +
          P.neck(701) + torso('#00B8C4', '#008A94', 703, -1) + P.head(705, 0.5) +
          paint(P.m('78,146 64,110 78,72 118,52 158,64 182,98 180,142 170,132 160,106 140,90 126,84 108,104 92,118 84,146'), hair, 710, { loose: 3 }) +
          many(['66,130 52,160 60,194 46,226 56,258', '74,140 66,170 74,204 62,240', '182,130 188,162 180,196 190,230'].map(P.m), 712, hair, 15) +
          many(['122,60 88,80 72,112 62,150 66,186 54,222', '126,66 98,88 82,116', '132,62 162,82 176,114 184,156 182,196', '136,74 160,94 170,124', '112,60 78,82 60,124 54,158', '70,176 62,206 64,240'].map(P.m), 720, glow, 3) +
          ['104,158', '110,163', '116,157', '142,160', '148,156', '153,162', '122,164'].map(function (c, i) { var q = P.m(c)[0]; return paint(ring(q[0], q[1], 1.5, 1.5, 5, 0, 290), '#B5532A', 730 + i, { dx: 0, dy: 0, loose: 0.2 }); }).join('');
      },
      ink: function (s) {
        return P.line(s, { nose: 2, brow: 4.4, browColour: '#7A2A10', ear: false }) + torsoInk(s + 10) + crew(s + 15) +
          brush(P.m('118,52 78,70 62,108 50,140 56,166 38,206 44,252 60,262'), 4, s + 20) + brush(P.m('122,52 160,62 184,98 194,150 186,190 200,232 184,254'), 4, s + 21) +
          brush(P.m('126,84 108,104 92,118 83,148 74,180 80,206'), 3, s + 22) + brush(P.m('126,84 152,96 166,122 174,150'), 3, s + 23) + brush(P.m('60,262 52,272 42,270'), 2.6, s + 24) + brush(P.m('120,54 130,44 142,44'), 2.6, s + 25) +
          hatch(['112,290 136,288', '114,300 134,299'], s + 26);
      },
      face: function () { return P.face(750); }
    };
  })();

  (function () {
    var P = person(-1, 1.03, 1.03, 5), hair = '#1F130D', red = '#FF4A1C';
    CAST.polish = {
      backdrop: 'squircle', colour: '#00B8C4',
      paint: function () {
        return paint('74,204 56,228 78,256 122,268 168,256 186,226 168,204 150,220 120,232 92,220', '#E8A200', 800) + P.neck(801) +
          torso('#FFC21A', '#E8A200', 803, -1) + paint('92,222 70,232 84,256 122,270 160,256 174,231 150,221 138,240 122,250 104,240', '#FFC21A', 805) + P.head(806) +
          paint(P.m('77,126 72,98 84,70 114,58 146,62 168,84 170,118 160,106 140,99 108,99 90,106 83,128'), hair, 810, { loose: 2 }) +
          [[88, 88], [100, 76], [114, 70], [128, 70], [142, 74], [154, 86], [106, 90], [120, 84], [134, 87], [148, 98], [92, 100]].map(function (c, i) { var q = P.m([c])[0]; return curl(q[0], q[1], 5, 820 + i, '#7A4A2C', 2.2); }).join('') +
          many(['112,199 116,205', '122,201 124,207', '132,199 134,205', '142,194 145,199'].map(P.m), 832, hair, 3) +
          brush(P.m('68,138 64,98 84,64 122,51 156,62 173,94 172,128'), 11, 835, red, { blunt: true }) +
          paint(P.m(ring(69, 150, 15, 22, 10, 0, 325)), red, 836) + paint(P.m(ring(66, 150, 7, 12, 8, 0, 318)), '#D4330A', 837);
      },
      ink: function (s) {
        return P.line(s, { nose: 1, brow: 5.6, ear: false }) + torsoInk(s + 10) +
          brush(P.m('62,134 58,96 80,58 122,45 160,56 179,92 178,128'), 3.4, s + 20) + brush(P.m('74,130 70,100 88,70 122,57 152,68 167,96 166,126'), 3, s + 21) +
          brush(P.m(ring(69, 150, 16, 23, 14, -70, 285)), 4, s + 22) + brush(P.m(ring(67, 150, 8, 13, 10, -40, 300)), 2.6, s + 23) +
          brush('90,221 68,232 84,257 122,271 161,257 176,231 151,220', 4, s + 24) + brush('94,223 106,241 122,250 138,241 149,222', 3.6, s + 25) +
          brush('108,266 106,290 109,318', 4.4, s + 26, PAPER, { blunt: true }) + brush('138,266 140,288 137,310', 4.4, s + 27, PAPER, { blunt: true }) +
          brush('104,268 102,290 105,320', 2, s + 28) + brush('142,268 144,288 141,312', 2, s + 29);
      },
      face: function () { return P.face(850); }
    };
  })();

  (function () {
    var P = person(1, 1, 0.97, 1), hair = '#6B3F26', glow = '#C48350', rim = '#00B8C4';
    CAST.urdu = {
      backdrop: 'scallop', colour: '#FF8A1F',
      paint: function () {
        return paint(P.m('76,82 46,78 22,108 14,156 24,206 40,222 44,188 52,150 72,120'), hair, 900, { loose: 4 }) +
          many(['62,88 34,112 26,160 32,206', '68,98 46,122 38,166 38,196'].map(P.m), 902, glow, 3) +
          P.neck(905) + torso('#1F3BFF', '#1529B8', 907, 1) + paint('92,222 148,222 138,244 122,266 106,246', PAPER, 909) + P.head(910, 0.5) +
          paint(P.m('76,146 62,108 78,70 120,54 160,66 180,102 174,140 168,128 162,118 140,122 118,120 98,123 88,122 84,146'), hair, 915, { loose: 2.5 }) +
          many(['120,60 92,76 78,112', '124,62 110,88 104,118', '128,62 132,90 128,116', '134,62 152,84 152,114', '140,64 168,86 171,118', '110,60 76,84 70,122'].map(P.m), 920, glow, 3) +
          paint(P.m(ring(66, 90, 10, 14, 8, 0, 320)), '#FFC21A', 930);
      },
      ink: function (s) {
        return P.line(s, { nose: 2, brow: false }) + torsoInk(s + 10) +
          brush(P.m('82,146 75,146 62,108 78,70 120,53 161,65 181,102 174,142'), 4, s + 15) + brush(P.m('64,78 42,80 20,110 12,158 24,208 42,224'), 4, s + 16) + brush(P.m('42,224 44,188 54,150 70,122'), 3.4, s + 17) +
          brush(P.m('86,124 100,123 118,120 140,122 163,118'), 3, s + 18) + brush(P.m(ring(66, 90, 11, 15, 10, -60, 280)), 3, s + 19) + brush(P.m('24,208 18,220 10,220'), 2.6, s + 20) +
          many([ring(113, 143, 18, 17, 13, -100, 266), ring(152, 142, 16, 16.5, 13, -80, 286)].map(P.m), s + 21, rim, 6.5) +
          many([ring(113, 143, 21, 20, 13, -100, 266), ring(152, 142, 19, 19.5, 13, -80, 286)].map(P.m), s + 23, INK, 2.2) + brush(P.m('133,140 136,138'), 3.6, s + 25) + brush(P.m('93,140 78,138'), 3.4, s + 26) +
          brush('93,221 98,246 86,262 106,256 122,270', 4, s + 27) + brush('148,221 146,246 158,262 138,256 122,270', 4, s + 28) + brush('122,270 124,322 121,400', 3.4, s + 29) +
          [286, 312].map(function (y, i) { return brush(ring(131, y, 3.4, 3.4, 6, 0, 330), 2.2, s + 30 + i); }).join('');
      },
      face: function () { return P.face(950, { lid: false, r: 4 }); }
    };
  })();

  (function () {
    var P = person(-1, 1.02, 1, 4), hair = '#57504A', glow = '#DAD3C9';
    CAST.pidgin = {
      backdrop: 'pill', colour: '#0E7C4A',
      paint: function () {
        return P.neck(1100) + torso('#BFD4FF', '#93B2F0', 1102, -1) + paint('94,222 147,222 134,250 122,264 108,250', TONES[4][0], 1104) + P.head(1105, 0.5) +
          paint(P.m('76,134 62,108 70,72 100,50 140,50 170,70 180,104 170,128 160,108 140,97 112,96 94,104 84,130'), hair, 1110, { loose: 4 }) +
          [[74, 104], [80, 86], [92, 72], [106, 62], [122, 58], [138, 62], [154, 72], [166, 88], [170, 106], [96, 90], [112, 78], [128, 76], [144, 86], [156, 98], [86, 110]].map(function (c, i) { var q = P.m([c])[0]; return curl(q[0], q[1], 6, 1120 + i, glow, 2.4); }).join('') +
          paint(P.m(ring(67, 180, 12, 13, 9, 0, 322)), '#FF4A1C', 1140) + paint(P.m(ring(67, 180, 5, 5, 7, 0, 310)), '#FFC21A', 1141, { dx: 1, dy: 1 }) +
          [282, 306].map(function (y, i) { return paint(ring(122, y, 5.5, 5.5, 7, 0, 310), '#FF4A1C', 1145 + i, { dx: 1, dy: 1 }); }).join('');
      },
      ink: function (s) {
        return P.line(s, { nose: 1, brow: 5 }) + torsoInk(s + 10) +
          brush(P.m('77,132 62,108 70,72 100,49 140,49 171,69 181,104 170,130'), 3.8, s + 15) + brush(P.m(ring(67, 180, 13, 14, 12, -80, 275)), 2.8, s + 16) +
          brush('93,221 102,246 122,268', 4.2, s + 17) + brush('148,221 140,246 122,268', 4.2, s + 18) + brush('88,224 96,250 120,276', 2.6, s + 19) + brush('153,224 146,250 126,276', 2.6, s + 20) +
          [282, 306].map(function (y, i) { return brush(ring(122, y, 6, 6, 7, 20, 345), 2.2, s + 21 + i); }).join('') +
          hatch([P.m('100,150 92,147'), P.m('100,154 93,155'), P.m('108,172 105,180')], s + 24) + hatch(['66,272 58,286', '74,276 66,292', '176,274 184,288'], s + 28);
      },
      face: function () { return P.face(1150); }
    };
  })();

  function draw(o) {
    return '<svg class="spk" viewBox="0 0 240 300" aria-hidden="true" focusable="false">' +
      '<g class="spk-back">' + BACKDROPS[o.backdrop](o.colour) + '</g>' +
      '<g class="spk-fig">' + o.paint() +
      '<g class="spk-ink">' + o.ink(1000) + '</g><g class="spk-ink spk-ink2">' + o.ink(2000) + '</g>' +
      o.face() + '</g></svg>';
  }

  /* ---------- Method icons, same brush, 100 x 100 grid. Usage: <span data-icon="consent"></span> ---------- */
  var ICONS = {
    /* a consent slip, and the tick draws itself */
    consent: function () {
      return paint('22,12 76,8 82,88 26,92', '#FFC21A', 1200, { loose: 0.8 }) +
        brush('22,12 48,10 76,8 79,48 82,88 54,90 26,92 24,52 22,10', 7, 1201, INK, { blunt: true }) +
        many(['36,28 62,26', '37,42 54,41'], 1202, INK, 6) +
        '<path class="ico-tick" pathLength="1" d="M34 64L48 78L78 40" fill="none" stroke="#FF4A1C" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>';
    },
    /* a magnifier sweeping over a waveform */
    verify: function () {
      return many(['10,44 10,56', '26,32 26,68', '42,20 42,80', '58,34 58,66', '74,24 74,76', '90,42 90,58'], 1210, INK, 7.5, { blunt: true }) +
        '<g class="ico-sweep">' + paint(ring(46, 44, 25, 25, 12, 0, 330), '#00B8C4', 1220, { opacity: 0.55, dx: 1, dy: 1 }) +
        brush(ring(46, 44, 26, 26, 16, -60, 300), 7.5, 1221, INK, { blunt: true }) + brush('65,63 76,75 86,88', 11, 1222, INK, { blunt: true }) + '</g>';
    },
    /* a box dropping into the bank */
    deposit: function () {
      return '<g class="ico-drop">' + paint('36,24 64,22 66,50 38,52', '#FF4A1C', 1230, { loose: 0.6, dx: 1, dy: 1 }) + brush('36,24 64,22 66,50 38,52 36,22', 6.5, 1231, INK, { blunt: true }) + '</g>' +
        paint('12,56 88,54 84,92 16,92', '#BFD4FF', 1232, { loose: 0.8 }) +
        brush('12,56 16,92 50,93 84,92 88,54', 7.5, 1233, INK, { blunt: true }) + brush('8,56 34,57', 7.5, 1234, INK, { blunt: true }) + brush('68,56 93,54', 7.5, 1235, INK, { blunt: true }) + brush('40,74 60,73', 6, 1236);
    },
    /* an open padlock, the shackle lifting */
    open: function () {
      return '<g class="ico-lift">' + brush('30,52 30,30 38,15 52,10 66,16 73,30 73,38', 9, 1240, INK, { blunt: true }) + '</g>' +
        paint('18,48 82,46 85,90 20,92', '#12A56B', 1241, { loose: 0.8 }) +
        brush('18,48 50,47 82,46 84,68 85,90 52,91 20,92 18,70 18,46', 7.5, 1242, INK, { blunt: true }) +
        paint(ring(51, 65, 6, 6, 7, 0, 310), INK, 1243, { dx: 0, dy: 0, loose: 0.3 }) + brush('51,66 51,80', 6, 1244);
    }
  };
  document.querySelectorAll('[data-icon]').forEach(function (el) {
    el.innerHTML = '<svg class="ico" viewBox="0 0 100 100" aria-hidden="true" focusable="false">' + ICONS[el.dataset.icon]() + '</svg>';
  });

  document.querySelectorAll('[data-speaker]').forEach(function (el) {
    el.innerHTML = draw(CAST[el.dataset.speaker]);
  });
})();
;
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
    var stairs = box.matches('.stairs'), stops = [].slice.call(box.querySelectorAll('.stop')), svg = document.createElementNS(SVG, 'svg');
    function add(tag, name) { var el = document.createElementNS(SVG, tag); el.setAttribute('class', name); svg.append(el); return el; }
    svg.setAttribute('class', 'path-line');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    var ghost = add('path', 'ghost'), solid = add('path', 'solid');
    var nodes = stops.map(function (s) { var c = add('circle', 'node on' + (s.matches('.now') ? ' now' : '')); c.setAttribute('r', stairs ? 9 + 3.4 * stops.indexOf(s) : 11); return c; });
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
      /* the roadmap: down beside each stop, then a square step across to the next */
      if (stairs) {
        var xs = stops.map(function (s, i) { return phone ? (i % 2 ? 46 : 16) : s.offsetLeft + 26; });
        x = xs[0];
        d = 'M' + x + ' 0';
        ys.forEach(function (ny, i) {
          if (i) {
            var turn = stops[i].offsetTop - (phone ? 26 : 34), way = xs[i] > x ? 1 : -1, r = Math.min(22, Math.abs(xs[i] - x) / 2);
            d += 'V' + (turn - r) + 'Q' + x + ' ' + turn + ' ' + (x + way * r) + ' ' + turn + 'H' + (xs[i] - way * r) + 'Q' + xs[i] + ' ' + turn + ' ' + xs[i] + ' ' + (turn + r);
            x = xs[i];
          }
          d += 'V' + ny; y = ny; mark(i);
        });
      } else ys.forEach(function (ny, i) {
        if (phone) { to(12, ny); mark(i); return; }
        to(W * (i % 2 ? 0.54 : 0.46), ny); mark(i);
        if (i === ys.length - 1) return;
        to(W * (i % 2 ? 0.24 : 0.76), (ny + ys[i + 1]) / 2);
        if (i === 1) { var r = Math.min(58, (ys[2] - ny) * 0.2); d += 'a' + r + ' ' + r + ' 0 1 1 ' + -2 * r + ' 0a' + r + ' ' + r + ' 0 1 1 ' + 2 * r + ' 0'; }
      });
      if (!stairs) to(phone ? 12 : W / 2, H);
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
    Promise.all([document.fonts.load('400 1em Boldonse'), document.fonts.load('600 1em "Instrument Sans"'), document.fonts.ready]),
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
      undo.push(weight());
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

  /* Scrolling with weight. The wheel pulls the page on a critically damped spring: it gathers speed, then settles,
     and never bounces. Touch, the keyboard and the scrollbar stay native. Links within the page glide to their section. */
  function weight() {
    var y = 0, to = 0, speed = 0, soft = 0.2, set = null, glide = null, stop = new AbortController();
    function max() { return root.scrollHeight - window.innerHeight; }
    function put(v) { y = v; window.scrollTo({ top: v, behavior: 'instant' }); set = window.scrollY; }
    function rest() { if (set !== null) { gsap.ticker.remove(step); set = null; speed = 0; } }
    function halt() { rest(); if (glide) { glide.kill(); glide = null; } }
    function step(time, delta) {
      if (Math.abs(window.scrollY - set) > 2) { rest(); return; } /* something else moved the page: let go */
      var dt = Math.min(delta, 100) / 1000, w = 2 / soft, k = w * dt, fall = 1 / (1 + k + 0.48 * k * k + 0.235 * k * k * k);
      var gap = y - to, push = (speed + w * gap) * dt;
      speed = (speed - w * push) * fall;
      var next = to + (gap + push) * fall;
      if (Math.abs(next - to) < 0.4 && Math.abs(speed) < 12) { put(to); rest(); return; }
      put(next);
    }
    function scrollsItself(el) {
      for (; el && el !== document.body && el !== root; el = el.parentElement) {
        if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return true;
      }
      return false;
    }
    window.addEventListener('wheel', function (e) {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      if (document.body.style.overflow === 'hidden' || scrollsItself(e.target)) return;
      e.preventDefault();
      if (glide) halt();
      var d = e.deltaY * (e.deltaMode === 1 ? 36 : e.deltaMode === 2 ? window.innerHeight : 1);
      soft = Math.abs(d) < 50 ? 0.1 : 0.22; /* a trackpad brings its own glide, so it gets less of ours */
      if (set === null) { y = to = set = window.scrollY; speed = 0; gsap.ticker.add(step); }
      to = gsap.utils.clamp(0, max(), to + d);
    }, { passive: false, signal: stop.signal });
    ['touchstart', 'pointerdown', 'keydown'].forEach(function (t) { window.addEventListener(t, halt, { passive: true, signal: stop.signal }); });

    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href^="#"]:not(.skip)');
      if (!a || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey) return;
      var el = document.getElementById(a.hash.slice(1));
      if (!el) return;
      e.preventDefault();
      halt();
      if (location.hash !== a.hash) history.pushState(null, '', a.hash);
      var end = gsap.utils.clamp(0, max(), el.getBoundingClientRect().top + window.scrollY), far = end - window.scrollY, near = window.innerHeight * 1.6;
      if (Math.abs(far) > near * 2) put(end - (far > 0 ? near : -near)); /* a long way off: start close, then glide in */
      var at = { y: window.scrollY };
      glide = gsap.to(at, { y: end, duration: 1.3, ease: 'power4.out', onUpdate: function () { put(at.y); }, onComplete: function () { glide = null; set = null; } });
      if (!el.hasAttribute('tabindex')) el.tabIndex = -1;
      el.focus({ preventScroll: true });
    }, { signal: stop.signal });
    return function () { halt(); stop.abort(); };
  }

  /* 3.1 Pills drop in once. The row hides on the way down and returns on the way up, or when the keyboard reaches it. */
  function header(intro) {
    var nav = bar.querySelector('.nav'), hidden = false, from = 0;
    var items = gsap.utils.toArray('.nav > *, .links > *').filter(function (el) { return !el.matches('.links'); });
    if (intro) gsap.from(items, { translate: '0px -20px', opacity: 0, duration: 0.6, stagger: 0.06, delay: 0.3, clearProps: 'translate,opacity' });
    function hide(on) {
      if (on === hidden) return;
      hidden = on;
      gsap.to(nav, { yPercent: on ? -130 : 0, duration: on ? 0.6 : 0.8, ease: on ? 'power3.inOut' : 'expo.out', overwrite: true });
    }
    /* Only a real move of 8px or more counts, so a twitch in the scroll position cannot flick the row in and out */
    ScrollTrigger.create({ start: 0, end: 'max', onUpdate: function (self) {
      var y = self.scroll(), down = y > from;
      if (Math.abs(y - from) < 8) return;
      from = y;
      hide(down && y > 200 && !nav.querySelector(':focus-visible'));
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
    var READING = 3.5;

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
    tl.to({}, { duration: 2 }); /* hold on the finished sentence before letting go */

    return function () { split.revert(); spoken.remove(); text.removeAttribute('aria-hidden'); };
  }

  /* The live numbers, counted up once and left exactly as written */
  function countUp() {
    var undo = gsap.utils.toArray('.stats .n').map(function (el) {
      var text = el.textContent, m = /^(\D*)([\d,]+)(\D*)$/.exec(text);
      if (!m) return function () {};
      var n = { v: 0 }, end = +m[2].replace(/,/g, '');
      var tween = gsap.to(n, { v: end, duration: 1.8, ease: 'expo.out', scrollTrigger: { trigger: el, start: 'top 85%', once: true },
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
        .from(kids[0], { scale: 0, transformOrigin: '0 100%', duration: 0.9, ease: 'expo.out' }, 0)
        .from(kids[1], { x: side * 1.6, autoAlpha: 0, duration: 1.1, ease: 'expo.out' }, 0.08)
        .from(kids.slice(2), { y: 36, autoAlpha: 0, duration: 1.1, stagger: 0.12, ease: 'expo.out', clearProps: 'transform' }, 0.2);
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
    var box = document.querySelector('.qs'), cards = gsap.utils.toArray('.qs .q'), rolls = gsap.utils.toArray('.roll span');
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
      gsap.from(split.lines, { yPercent: 115, duration: 1.4, stagger: 0.11, ease: 'expo.out', scrollTrigger: { trigger: h, start: 'top 82%', once: true }, onComplete: function () { split.revert(); } });
    });
  }
  function reveals() {
    var io = new IntersectionObserver(function (seen) {
      seen.filter(function (e) { return e.isIntersecting; }).forEach(function (e, i) {
        e.target.style.setProperty('--i', Math.min(i, 4));
        e.target.classList.add('in');
        io.unobserve(e.target);
      });
    }, { rootMargin: '0px 0px -10% 0px' });
    document.querySelectorAll('.rise, .fade, .type').forEach(function (el) { io.observe(el); });
    return function () { io.disconnect(); };
  }
})();
;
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
