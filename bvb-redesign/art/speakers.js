/* The cast. Every speaker is assembled from one kit on a 240 x 300 grid so the style cannot drift.
   Usage: <div data-speaker="glaswegian"></div>. The art is decorative, the label lives in the HTML.
   Appearance is deliberately not tied to group: mix tone, age, hair and dress across the whole cast.
   Bodies and arches run on past y=300 so a speaker can bob or hop without showing a cut edge. */
(function () {
  'use strict';
  var INK = '#17130E', FLOOR = 460;

  /* Six tones. The darkest still holds 3:1 against the ink mouth and eyes. */
  var TONES = ['#F9D8BC', '#EFBE94', '#D99B6C', '#BD7A4A', '#A0603A', '#8C5233'];

  function tag(name, a) {
    return '<' + name + Object.keys(a).map(function (k) { return ' ' + k + '="' + a[k] + '"'; }).join('') + '/>';
  }
  function shape(d, fill) { return tag('path', { d: d, fill: fill }); }
  function circle(x, y, r, fill) { return tag('circle', { cx: x, cy: y, r: r, fill: fill }); }

  /* A ring of outward bumps: used for the scallop backdrop and for curls. */
  function bumps(cx, cy, r, n) {
    var d = '', chord = 2 * r * Math.sin(Math.PI / n) * 0.56;
    for (var i = 0; i <= n; i++) {
      var t = i / n * Math.PI * 2 - Math.PI / 2;
      var p = (cx + r * Math.cos(t)).toFixed(1) + ' ' + (cy + r * Math.sin(t)).toFixed(1);
      d += i ? 'A' + chord.toFixed(1) + ' ' + chord.toFixed(1) + ' 0 0 1 ' + p : 'M' + p;
    }
    return d + 'Z';
  }

  var BACKDROPS = {
    circle: function (c) { return circle(120, 150, 114, c); },
    arch: function (c) { return shape('M10 ' + FLOOR + 'V128a110 110 0 0 1 220 0V' + FLOOR + 'Z', c); },
    scallop: function (c) { return shape(bumps(120, 150, 100, 12), c); }
  };

  var BODY = 'M18 ' + FLOOR + 'V274C18 240 54 226 98 216H142C186 226 222 240 222 274V' + FLOOR + 'Z';
  var DETAILS = {
    stripe: function (c) {
      return '<g clip-path="url(#bvb-body)">' + tag('rect', { x: 0, y: 252, width: 240, height: 22, fill: c }) + '</g>';
    },
    zip: function (c) {
      return shape('M92 214L120 246L148 214L164 220L150 250L120 246L90 250L76 220Z', c) +
        tag('path', { d: 'M120 246V' + FLOOR, fill: 'none' });
    },
    scarf: function (c) {
      return shape('M136 226L170 296L140 306L118 236Z', c) +
        tag('rect', { x: 78, y: 200, width: 84, height: 34, rx: 17, fill: c });
    }
  };

  /* back is drawn behind the head, front on top of it */
  var HAIR = {
    bob: {
      back: 'M60 198C48 128 60 62 120 62S192 128 180 198C180 208 166 210 160 202H80C74 210 60 208 60 198Z',
      front: 'M71 140C66 100 90 76 120 76S174 100 169 140C150 134 136 122 128 106C116 126 96 138 71 140Z'
    },
    sidepart: {
      front: 'M69 140C58 104 74 74 106 70C142 58 178 78 171 140C164 130 160 120 157 110C134 114 110 108 96 94C92 112 84 126 69 140Z'
    },
    curls: {
      back: bumps(120, 118, 60, 11),
      front: 'M70 134C58 118 68 100 82 98C82 80 104 72 116 82C128 70 150 78 152 92C170 92 180 116 170 134C158 132 150 122 150 112C140 122 128 120 122 110C112 122 98 120 92 112C90 124 82 132 70 134Z'
    }
  };

  var HEAD = 'M74 136C74 102 94 84 120 84S166 102 166 136V152C166 184 146 202 120 202S74 184 74 152Z';
  var BAR_HEIGHTS = [10, 19, 26, 17, 9];

  function face(o) {
    var mouth = BAR_HEIGHTS.map(function (h, i) {
      return '<rect class="spk-bar" x="' + (96.5 + i * 10) + '" y="' + (174 - h / 2) + '" width="7" height="' + h + '" rx="3.5"/>';
    }).join('');
    var glasses = o.glasses ? '<g fill="none"><circle cx="101" cy="142" r="16"/><circle cx="139" cy="142" r="16"/><path d="M117 140q3-3 6 0"/></g>' : '';
    return '<g stroke="none" fill="' + INK + '">' +
      '<circle class="spk-eye" cx="101" cy="142" r="5.5"/><circle class="spk-eye" cx="139" cy="142" r="5.5"/>' +
      '<g class="spk-mouth">' + mouth + '</g></g>' + glasses;
  }

  function draw(o) {
    var skin = TONES[o.tone], hair = HAIR[o.hair];
    return '<svg class="spk" viewBox="0 0 240 300" aria-hidden="true" focusable="false">' +
      '<g stroke="' + INK + '" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">' +
      '<g class="spk-back">' + BACKDROPS[o.backdrop](o.colour) + '</g>' +
      '<g class="spk-fig">' +
        (hair.back ? shape(hair.back, o.hairColour) : '') +
        shape(BODY, o.garment) +
        shape('M102 186V218C102 236 138 236 138 218V186Z', skin) +
        DETAILS[o.detail](o.detailColour) +
        circle(73, 148, 10, skin) + circle(167, 148, 10, skin) +
        shape(HEAD, skin) +
        shape(hair.front, o.hairColour) +
        face(o) +
      '</g></g></svg>';
  }

  var CAST = {
    ssbe:       { backdrop: 'circle',  colour: '#BFD4FF', garment: '#12A56B', detail: 'zip',    detailColour: '#FFF4E4', tone: 5, hair: 'curls',    hairColour: '#3A2116' },
    glaswegian: { backdrop: 'arch',    colour: '#FF4A1C', garment: '#1F3BFF', detail: 'stripe', detailColour: '#FFC21A', tone: 2, hair: 'bob',      hairColour: '#4A2415' },
    geordie:    { backdrop: 'scallop', colour: '#FFC21A', garment: '#8E4BFF', detail: 'scarf',  detailColour: '#FF7BB5', tone: 0, hair: 'sidepart', hairColour: '#D3CEC6', glasses: true }
  };

  /* One shared clip for garment stripes */
  document.body.insertAdjacentHTML('beforeend',
    '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><clipPath id="bvb-body"><path d="' + BODY + '"/></clipPath></svg>');

  document.querySelectorAll('[data-speaker]').forEach(function (el) {
    el.innerHTML = draw(CAST[el.dataset.speaker]);
  });
})();
