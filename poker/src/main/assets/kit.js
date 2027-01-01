/* Shared pieces of the screen: drawn cards and chips, pop-up sheets, grade marks and sounds. */
window.PokerKit = (function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var soundIsOn = function () { return true; };

  /* ---------- sound: short synthesized effects, no audio files ---------- */
  var audio = null;
  function sound(name) {
    if (!soundIsOn()) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
      var t = audio.currentTime;
      if (name === 'card' || name === 'chip') {
        var len = name === 'card' ? 0.07 : 0.03, buf = audio.createBuffer(1, audio.sampleRate * len, audio.sampleRate), d = buf.getChannelData(0);
        for (var i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2);
        var src = audio.createBufferSource(), f = audio.createBiquadFilter(), v = audio.createGain();
        src.buffer = buf; f.type = 'bandpass'; f.frequency.value = name === 'card' ? 2200 : 4800; v.gain.value = 0.5;
        src.connect(f); f.connect(v); v.connect(audio.destination); src.start(t);
        return;
      }
      ({ right: [[660, 0], [880, 0.08]], wrong: [[220, 0], [175, 0.12]], win: [[523, 0], [659, 0.09], [784, 0.18]] })[name].forEach(function (x) {
        var o = audio.createOscillator(), g = audio.createGain(), at = t + x[1];
        o.type = 'triangle'; o.frequency.value = x[0]; g.gain.setValueAtTime(0.0001, at);
        g.gain.linearRampToValueAtTime(0.16, at + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.2);
        o.connect(g); g.connect(audio.destination); o.start(at); o.stop(at + 0.22);
      });
    } catch (e) { /* no audio on this device */ }
  }
  /* A score out of 100 as a letter. */
  function letter(score) {
    var steps = [[97, 'A+'], [93, 'A'], [90, 'A−'], [87, 'B+'], [83, 'B'], [80, 'B−'], [77, 'C+'], [73, 'C'], [70, 'C−'], [60, 'D']];
    for (var i = 0; i < steps.length; i++) if (score >= steps[i][0]) return steps[i][1];
    return 'F';
  }

  /* ---------- pieces ---------- */
  function svg(d) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>'; }
  var ICON = {
    play: svg('<rect x="4" y="5" width="10" height="15" rx="2"/><path d="M9 5l1-1.5L20 6l-3 12-3 .5"/>'),
    chart: svg('<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 10h16M4 15h16M10 4v16M15 4v16"/>'),
    live: svg('<ellipse cx="12" cy="12" rx="6.500" ry="4.500"/><path d="M12 3.500h.01M12 20.500h.01M3.500 8h.01M20.500 8h.01M3.500 16h.01M20.500 16h.01" stroke-width="3"/>'),
    learn: svg('<path d="M12 6.500C10 5 7 4.500 4 5v13c3-.5 6 0 8 1.500 2-1.500 5-2 8-1.500V5c-3-.5-6 0-8 1.500zM12 6.500v13"/>'),
    report: svg('<path d="M6 3h9l4 4v14H6z"/><path d="M9 13l2.500 2.500L16 10"/>'),
    coach: svg('<path d="M4 5h16v11h-8l-5 4v-4H4z"/><path d="M8.500 9h7M8.500 12h4"/>'),
    gear: svg('<path d="M4 7h9M18 7h2M4 17h2M11 17h9"/><circle cx="15.500" cy="7" r="2.500"/><circle cx="8.500" cy="17" r="2.500"/>')
  };
  function mark(letter) {
    return '<div class="mark' + (/^[A✓]/.test(letter) ? ' ok' : /^B/.test(letter) ? ' mid2' : '') + '">' + letter +
      '<svg viewBox="0 0 72 66" aria-hidden="true"><path d="M50 7C30 1 5 12 5 35s22 28 38 25 27-18 23-34S44 3 24 10"/></svg></div>';
  }
  /* ---------- drawn cards and chips ---------- */
  var SUIT_ID = { '♠': 's', '♥': 'h', '♦': 'd', '♣': 'c' };
  function use(id, x, y, w, h, extra) { return '<use href="#' + id + '" x="' + (x - w / 2) + '" y="' + (y - h / 2) + '" width="' + w + '" height="' + h + '"' + (extra || '') + '/>'; }
  /* Pip positions on a 100 x 140 card; the lower half is drawn upside down. */
  var PIPS = { 2: [[50, 28], [50, 112]], 3: [[50, 28], [50, 70], [50, 112]], 4: 1, 5: 1, 6: 1, 7: 1, 8: 1, 9: 1, 10: 1 };
  (function () {
    var L = 36, R = 64, col = function (ys) { return ys.reduce(function (a, y) { return a.concat([[L, y], [R, y]]); }, []); };
    var two = col([28, 112]), three = col([28, 70, 112]), four = col([25, 55, 85, 115]);
    PIPS[4] = two; PIPS[5] = two.concat([[50, 70]]); PIPS[6] = three; PIPS[7] = three.concat([[50, 49]]);
    PIPS[8] = three.concat([[50, 49], [50, 91]]); PIPS[9] = four.concat([[50, 70]]); PIPS[10] = four.concat([[50, 40], [50, 100]]);
  })();
  function cardArt(c) {
    var id = 's-' + SUIT_ID[c.s];
    if (c.r === 'A') return use(id, 50, 72, 50, 50);
    if (c.v === 10 && c.r !== '10') {
      var half = use(c.r === 'K' ? 'crown' : c.r === 'Q' ? 'tiara' : 'cap', 50, 38, 36, 22, ' class="gold"') + use(id, 50, 59, 19, 19);
      return '<rect class="frame" x="27" y="18" width="46" height="104" rx="4"/><path class="frame" d="M27 70h46"/><path class="gold" d="M50 64.500l5.500 5.500-5.500 5.500-5.500-5.500z"/>' + half + '<g transform="rotate(180 50 70)">' + half + '</g>';
    }
    var size = c.v > 8 ? 18 : c.v > 6 ? 21 : 24;
    return PIPS[c.v].map(function (p) { return use(id, p[0], p[1], size, size, p[1] > 71 ? ' transform="rotate(180 ' + p[0] + ' ' + p[1] + ')"' : ''); }).join('');
  }
  function cardHtml(c, hidden) {
    var cls = c.flip ? ' flip' : c.fresh ? ' in' : ''; c.fresh = c.flip = false;
    if (hidden) return '<div class="card back' + cls + '" role="img" aria-label="Face-down card"><svg viewBox="0 0 100 140"><rect x="9" y="9" width="82" height="122" rx="6"/><path d="M50 34L76 70 50 106 24 70z"/>' + use('s-s', 50, 70, 26, 26) + '</svg></div>';
    var red = c.s === '♥' || c.s === '♦', id = 's-' + SUIT_ID[c.s];
    var index = '<text x="13" y="25"' + (c.r === '10' ? ' textLength="21" lengthAdjust="spacingAndGlyphs"' : '') + '>' + c.r + '</text>' + use(id, 13, 36, 14, 14);
    // Large art for full-size cards, a big simple face for small ones: CSS shows one of them.
    return '<div class="card' + (red ? ' red' : '') + cls + '" role="img" aria-label="' + c.r + c.s + '"><svg viewBox="0 0 100 140" aria-hidden="true"><g class="full">' + index + '<g transform="rotate(180 50 70)">' + index + '</g>' + cardArt(c) + '</g>' +
      '<g class="mini"><text x="25" y="46"' + (c.r === '10' ? ' textLength="42" lengthAdjust="spacingAndGlyphs"' : '') + '>' + c.r + '</text>' + use(id, 25, 68, 30, 30) + use(id, 66, 104, 50, 50) + '</g></svg></div>';
  }
  var CHIP = { 5: '#B3402F', 25: '#2B7A55', 100: '#262C30', 500: '#6E4190' };
  /* A bet as a stack of chips, biggest at the bottom. */
  function stack(amount, max) {
    var list = [], left = Math.max(5, Math.round(amount / 5) * 5);
    [500, 100, 25, 5].forEach(function (v) { while (left >= v) { list.push(v); left -= v; } });
    list = list.slice(0, max || 7);
    var h = 30 + list.length * 7;
    return '<svg class="stack" style="aspect-ratio:64/' + h + '" viewBox="0 0 64 ' + h + '" aria-hidden="true"><ellipse cx="32" cy="' + (h - 13) + '" rx="31" ry="12" fill="rgba(0,0,0,.28)"/>' + list.map(function (v, i) {
      var y = h - 17 - i * 7;
      return '<path d="M3 ' + (y - 4) + 'v6a29 11.500 0 0 0 58 0v-6z" fill="' + CHIP[v] + '"/><path d="M10 ' + (y + 4) + 'l6 3v5.500l-6-3zM28 ' + (y + 7.5) + 'h8v6h-8zM54 ' + (y + 4) + 'l-6 3v5.500l6-3z" fill="#F6F0E2"/><ellipse cx="32" cy="' + (y - 4) + '" rx="29" ry="11.500" fill="' + CHIP[v] + '" stroke="rgba(246,240,226,.35)"/><ellipse cx="32" cy="' + (y - 4) + '" rx="19" ry="7" fill="none" stroke="#F6F0E2" stroke-width="1.200" stroke-dasharray="3 2.500"/>';
    }).join('') + '</svg>';
  }
  var SUITS = ['♠', '♥', '♦', '♣'], RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  /* From the engine's card number to something cardHtml can draw. */
  function card(n) { var i = (n >> 2) === 12 ? 0 : (n >> 2) + 1; return { r: RANKS[i], s: SUITS[n & 3], v: Math.min(10, i + 1) }; }

  var closer = null;
  function sheet(html) {
    $('sheet').innerHTML = html; $('sheet').scrollTop = 0;
    $('sheet').className = $('scrim').className = 'open';
    return new Promise(function (r) { closer = r; });
  }
  function closeSheet(v) {
    $('sheet').className = $('scrim').className = '';
    var c = closer; closer = null; if (c) c(v);
  }
  var stampT;
  function stamp(letter, text) {
    sound('right');
    $('stamp').innerHTML = mark(letter) + (text ? '<p>' + text + '</p>' : ''); $('stamp').className = 'show';
    clearTimeout(stampT); stampT = setTimeout(function () { $('stamp').className = ''; }, text ? 1300 : 650);
  }
  function buzz(ms) { sound('wrong'); if (navigator.vibrate) navigator.vibrate(ms); }

  return { $: $, sheet: sheet, closeSheet: closeSheet, isOpen: function () { return !!closer; }, mark: mark, letter: letter, stamp: stamp, buzz: buzz, sound: sound, useSoundSetting: function (f) { soundIsOn = f; },
    card: card, cardHtml: cardHtml, stack: stack, svg: svg, ICON: ICON };
})();
