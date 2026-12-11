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
