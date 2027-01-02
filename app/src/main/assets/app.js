(function () {
  'use strict';
  var E = window.Engine, $ = function (id) { return document.getElementById(id); };
  var KEY = 'blackjack-master-1', START = 1000;
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var rnd = function (n) { return Math.floor(Math.random() * n); };
  var money = function (x) { return (x < 0 ? '−$' : '$') + (Math.round(Math.abs(x) * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: x % 1 ? 2 : 0 }); };
  var signed = function (n) { return n > 0 ? '+' + n : n < 0 ? '−' + -n : '0'; };

  /* ---------- saved progress ---------- */
  function fresh() {
    return { bank: START, bet: 25, set: { h17: true, surrender: true, das: true, decks: 6, bj: 1.5, peek: true, dbl: 'any', cont: false, online: false, coach: 'help', count: false, bots: 0, unit: 25, sound: true }, cells: {}, log: [],
      hands: 0, decisions: 0, right: 0, lost: 0, wagered: 0, fullDeck: false, tcBest: 0, exam: null, lessons: {}, days: {}, intro: false, liveSeen: 0, live: null,
      helped: 0, habits: {}, sess: { h: 0, log: [] }, check: null, ready: null, other: null };
  }
  var S = fresh();
  try {
    var old = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (old) { for (var k in old) S[k] = old[k]; S.set = Object.assign(fresh().set, old.set); if (S.set.feedback === 'end') S.set.coach = 'quiet'; delete S.set.feedback; }
  } catch (e) { /* unreadable save: start clean */ }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* storage full or blocked */ } }
  var model;
  function rebuild() { model = E.build({ h17: S.set.h17, surrender: S.set.surrender, das: S.set.das, decks: S.set.decks, bj: S.set.bj, peek: S.set.peek, dbl: S.set.dbl }); }
  rebuild();
  // Online tables shuffle too often for counting to matter, so it stays off there.
  function counting() { return S.set.count && !S.set.online; }

  /* ---------- table rules: a practice table and an online one, each with its own ---------- */
  var RULES = ['decks', 'bj', 'h17', 'das', 'surrender', 'peek', 'dbl', 'cont'];
  var PRESETS = [
    ['Live dealer', '8 decks, stands on soft 17', { decks: 8, bj: 1.5, h17: false, das: true, surrender: false, peek: true, dbl: 'any', cont: false }],
    ['American, computer dealt', '6 decks, hits soft 17', { decks: 6, bj: 1.5, h17: true, das: true, surrender: false, peek: true, dbl: 'any', cont: true }],
    ['European, computer dealt', '6 decks, no hole card, double 9 to 11', { decks: 6, bj: 1.5, h17: false, das: true, surrender: false, peek: false, dbl: '9-11', cont: true }]
  ];
  function rulesOf(set) { var o = {}; RULES.forEach(function (k) { o[k] = set[k]; }); return o; }
  function sig() { return JSON.stringify(rulesOf(S.set)); }
  function setOnline(on) {
    if (on === S.set.online) return;
    var keep = rulesOf(S.set), next = S.other || PRESETS[0][2];
    S.set.online = on; useRules(next); S.other = keep; save();
  }
  function useRules(next) {
    var was = {}, k, b = function (k) { return E.bestOf(model.table[k], cellAllowed(k)); };
    for (k in S.cells) if (model.table[k]) was[k] = b(k);
    for (k in next) S.set[k] = next[k];
    if (!S.set.peek) S.set.surrender = false; // almost never offered without a hole card
    rebuild();
    // A play that changed with the rules has to be learned again.
    for (k in was) if (b(k) !== was[k]) { S.cells[k].run = Math.min(1, S.cells[k].run); S.cells[k].hr = 0; }
    save(); newShoe();
  }
  function rulesText() {
    var s = S.set;
    return (s.decks === 1 ? 'Single deck' : s.decks + ' decks') + ', blackjack pays ' + (s.bj === 1.5 ? '3 to 2' : '6 to 5') + ', dealer ' + (s.h17 ? 'hits' : 'stands on') + ' soft 17, ' + (s.das ? '' : 'no ') + 'double after split' +
      (s.dbl === 'any' ? '' : ', double only on 9 to 11') + (s.surrender ? ', late surrender' : ', no surrender') + (s.peek ? '' : ', no hole card') + (s.cont ? ', shuffled every hand' : '');
  }

  /* Repeated mistakes: same hand, same wrong play. Three right answers on that hand clear it. */
  function habit(g) {
    var row = g.key.split('-')[0], k;
    if (g.key === 'INS' || g.chosen === 'T') return;
    if (g.ok) { if (!g.help) for (k in S.habits) if (k.split('|')[0] === row && ++S.habits[k].ok >= 3) delete S.habits[k]; return; }
    k = row + '|' + g.chosen; var h = S.habits[k] || (S.habits[k] = { n: 0, ok: 0 });
    h.n++; h.ok = 0; g.habit = h.n;
  }
  function record(g, from) {
    habit(g);
    if (g.help) { // the coach helped: count what it cost, but not toward grades or mastery
      var hc = S.cells[g.key] || (S.cells[g.key] = { n: 0, ok: 0, run: 0, loss: 0 });
      S.helped++; S.lost += g.loss * (g.stake || 0);
      if (g.ok) hc.hr = (hc.hr || 0) + 1; else { hc.n++; hc.run = hc.hr = 0; hc.loss += g.loss; }
      save(); return;
    }
    S.decisions++; if (g.ok) S.right++;
    S.log.push({ k: g.key, s: g.score, f: from }); if (S.log.length > 600) S.log.shift();
    if (from === 'play') S.lost += g.loss * (g.stake || 0);
    var c = S.cells[g.key] || (S.cells[g.key] = { n: 0, ok: 0, run: 0, loss: 0 });
    c.n++; c.loss += g.loss;
    if (g.ok) { c.ok++; c.run++; } else c.run = c.hr = 0;
    var d = today(); d.n++; d.sum += g.score;
    save();
  }
  function dayKey(back) {
    var d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - (back || 0));
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function today() { var k = dayKey(); return S.days[k] || (S.days[k] = { n: 0, sum: 0, drill: false }); }
  /* Days in a row with a finished drill, lesson or exam. Today doesn't break it until it's over. */
  function streak() {
    var n = 0, i = (S.days[dayKey()] || {}).drill ? 0 : 1;
    while ((S.days[dayKey(i)] || {}).drill) { n++; i++; }
    return n;
  }

  /* ---------- sound: short synthesized effects, no audio files ---------- */
  var audio = null;
  function sound(name) {
    if (!S.set.sound) return;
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
  function avg(list) { return list.length ? list.reduce(function (a, x) { return a + x.s; }, 0) / list.length : null; }
  function gradeText(list) { var a = avg(list); return a === null ? '–' : E.letter(a); }

  /* ---------- pieces ---------- */
  function svg(d) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>'; }
  var ICON = {
    play: svg('<rect x="4" y="5" width="10" height="15" rx="2"/><path d="M9 5l1-1.5L20 6l-3 12-3 .5"/>'),
    drill: svg('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4"/><path d="M12 12h.01"/>'),
    count: svg('<path d="M4 8h7M7.500 4.500v7M13 16h7"/><path d="M18 4L6 20"/>'),
    chart: svg('<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 10h16M4 15h16M10 4v16M15 4v16"/>'),
    report: svg('<path d="M6 3h9l4 4v14H6z"/><path d="M9 13l2.500 2.500L16 10"/>'),
    check: svg('<path d="M12 3l7.500 3v5.500c0 5-3.200 8-7.500 9.500-4.300-1.500-7.500-4.500-7.500-9.500V6z"/><path d="M8.500 12l2.500 2.500 4.500-5"/>'),
    speed: svg('<path d="M4 17a8.500 8.500 0 1 1 16 0"/><path d="M12 16l4-6"/>'),
    coach: svg('<path d="M4 5h16v11h-8l-5 4v-4H4z"/><path d="M8.500 9h7M8.500 12h4"/>'),
    live: svg('<path d="M9 18h6M10 21h4"/><path d="M8.500 15c-1.800-1.300-3-3.300-3-5.500a6.500 6.500 0 0 1 13 0c0 2.200-1.200 4.200-3 5.500z"/>'),
    gear: svg('<path d="M4 7h9M18 7h2M4 17h2M11 17h9"/><circle cx="15.500" cy="7" r="2.500"/><circle cx="8.500" cy="17" r="2.500"/>')
  };
  var AICON = {
    H: svg('<path d="M12 5v14M5 12h14"/>'), S: svg('<path d="M5 12h14"/>'), D: svg('<rect x="3" y="8" width="11" height="12" rx="2"/><path d="M10 4.500h9a1.500 1.500 0 0 1 1.500 1.500v10"/>'),
    P: svg('<path d="M12 20v-7L5 5M12 13l7-8M5 10V5h5M14 5h5v5"/>'), R: svg('<path d="M6 21V4M6 4.500c4-2 7 2 12 0v9c-5 2-8-2-12 0"/>')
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
  /* Court figures: head and shoulders, drawn once and turned upside down for the lower half. */
  function person(r) {
    var hair = r === 'Q' ? '<path class="hair" d="M40 41c-1-15 21-15 20 0 0 6 2 9 4 13H36c2-4 4-7 4-13z"/>' : r === 'J' ? '<path class="hair" d="M40 47c-4-19 24-19 20 0z"/>' : '<path class="hair" d="M41 41c0-12 18-12 18 0v6H41z"/>';
    return hair + '<path d="M28 70V62q0-5 6-6.500l10-3h12l10 3q6 1.500 6 6.500v8z"/><path class="gold" d="M42 53l8 14 8-14z"/><path d="M46 53l4 7 4-7z" fill="#F6F0E2"/><path class="gold" d="M32.500 70V59l3.500-1v12zM67.500 70V59l-3.500-1v12z"/>' +
      '<path class="skin" d="M42.500 40c0-9 15-9 15 0 0 7-3 12-7.500 12s-7.500-5-7.500-12z"/>' +
      (r === 'K' ? '<path class="hair" d="M42.500 43c0 8 3 13 7.500 13s7.500-5 7.500-13c-2 3-4 3.500-7.500 3.500S44.500 46 42.500 43z"/>' : r === 'Q' ? '<path d="M48 48.200q2 1.600 4 0z" fill="#C93B28"/>' : '<path d="M48 48.500h4" class="ln"/>') +
      '<circle cx="47" cy="42" r="1.100" fill="#1B2A2E"/><circle cx="53" cy="42" r="1.100" fill="#1B2A2E"/>' + use(r === 'K' ? 'crown' : r === 'Q' ? 'tiara' : 'cap', 50, r === 'J' ? 30 : 29, r === 'J' ? 19 : 22, 12, ' class="gold"');
  }
  function cardArt(c) {
    var id = 's-' + SUIT_ID[c.s];
    if (c.r === 'A') return use(id, 50, 72, 50, 50);
    if (c.v === 10 && c.r !== '10') {
      var half = person(c.r) + use(id, 34, 27, 11, 11);
      return '<rect class="frame" x="27" y="18" width="46" height="104" rx="4"/>' + half + '<g transform="rotate(180 50 70)">' + half + '</g><path class="frame" d="M27 70h46"/>';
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
  function chipFace(v) {
    var spots = [0, 60, 120, 180, 240, 300].map(function (d) { return '<path d="M43 4.300A46 46 0 0 1 57 4.300L55 17.500A33 33 0 0 0 45 17.500z" transform="rotate(' + d + ' 50 50)"/>'; }).join('');
    return '<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46.500" fill="' + CHIP[v] + '"/><g fill="#F6F0E2">' + spots + '</g><circle cx="50" cy="50" r="31" fill="none" stroke="#F6F0E2" stroke-width="1.500" stroke-dasharray="3 3"/><text x="50" y="60" class="cv">' + v + '</text></svg>';
  }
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
  /* The dealer's shoe: the cards inside get fewer as the shoe is dealt. */
  function shoeArt() {
    var w = Math.max(3, Math.min(1, (shoe.length || S.set.decks * 52) / (S.set.decks * 52)) * 30), x = 38 - w, l = '';
    for (var i = 2; i < w; i += 2.5) l += '<path d="M' + (x + i) + ' 11l6 22" stroke="#B9AE94" stroke-width=".7"/>';
    return '<svg class="shoe" viewBox="0 0 56 46" role="img" aria-label="Card shoe"><path d="M3 8q0-3 3-3h34l12 34q0 3-3 3H6q-3 0-3-3z" fill="#081D1F"/>' +
      '<path d="M' + x + ' 11h' + w + 'l6 22h-' + w + 'z" fill="#F6F0E2"/>' + l + '<path d="M38 11h3l6 22h-3z" fill="#B3402F"/>' +
      '<path d="M3 24h43l5.500 15q0 3-3 3H6q-3 0-3-3z" fill="#143C3C"/><path d="M3 24h43" stroke="#D9A84A" stroke-width="1.500"/><path d="M3 8q0-3 3-3h34l12 34q0 3-3 3H6q-3 0-3-3z" fill="none" stroke="#BAD6D0" stroke-opacity=".35" stroke-width="1.200"/></svg>';
  }
  /* Decks left, as a pile you can size up by eye. */
  function pile(decks) {
    var h = decks * 15, y = 96 - h, l = '';
    for (var i = 1; i < decks * 5; i++) l += '<path d="M20 ' + (96 - i * 3) + 'h80" stroke="#CFC4A8" stroke-width="1"/>';
    return '<svg class="pile" viewBox="0 0 120 112" aria-hidden="true"><path d="M12 14v88h96V14" fill="rgba(5,20,22,.35)" stroke="#BAD6D0" stroke-opacity=".4" stroke-width="2"/><rect x="20" y="' + y + '" width="80" height="' + h + '" fill="#F6F0E2"/>' + l + '<rect x="20" y="' + (y - 4) + '" width="80" height="5" rx="1.500" fill="#A33A2C"/></svg>';
  }
  /* The rules printed on the felt, as on a real table. */
  function feltText() {
    var pays = 'BLACKJACK PAYS ' + (S.set.bj === 1.5 ? '3 TO 2' : '6 TO 5'), soft = 'Dealer ' + (S.set.h17 ? 'hits' : 'stands on') + ' soft 17' + (S.set.peek ? '' : ', no hole card');
    return '<svg class="felt" viewBox="0 0 340 62" role="img" aria-label="' + pays.toLowerCase() + '. ' + soft + '"><defs><path id="arc1" d="M10 8Q170 56 330 8"/><path id="arc2" d="M40 32Q170 72 300 32"/></defs><text class="f1"><textPath href="#arc1" startOffset="50%" text-anchor="middle">' + pays + '</textPath></text><text class="f2"><textPath href="#arc2" startOffset="50%" text-anchor="middle">' + soft + '</textPath></text></svg>';
  }
  var SUITS = ['♠', '♥', '♦', '♣'], RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  function mk(i, s) { return { r: RANKS[i], s: SUITS[s], v: Math.min(10, i + 1), fresh: true }; }
  function anyCard(v) { return mk(v === 10 ? 9 + rnd(4) : v - 1, rnd(4)); }
  function shuffled(decks) {
    var a = [], i, j, t;
    for (var d = 0; d < decks; d++) for (i = 0; i < 13; i++) for (j = 0; j < 4; j++) a.push(mk(i, j));
    for (i = a.length - 1; i > 0; i--) { j = rnd(i + 1); t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  var vals = function (cards) { return cards.map(function (c) { return c.v; }); };
  function totText(cards) { var h = E.total(vals(cards)); return cards.length ? '<b class="num">' + (h.soft && h.t < 21 ? 'Soft ' : '') + h.t + '</b>' : ''; }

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

  function evBars(g) {
    var rows = g.allowed.filter(function (a) { return g.ev[a] !== undefined; }).sort(function (a, b) { return g.ev[b] - g.ev[a]; });
    var max = Math.max.apply(null, rows.map(function (a) { return Math.abs(g.ev[a]); }).concat(1));
    return '<div><p class="small dim" style="margin-bottom:8px">Average result per $100 bet</p><div class="ev num">' + rows.map(function (a) {
      var v = g.ev[a], w = Math.abs(v) / max * 50;
      var cls = a === g.best ? 'best' : a === g.chosen ? 'you' : '';
      return '<span>' + E.NAMES[a] + '</span><div class="' + cls + '"><i style="width:' + w + '%;left:' + (v < 0 ? 50 - w : 50) + '%"></i></div><span>' + (v < 0 ? '−$' : '+$') + Math.abs(Math.round(v * 100)) + '</span>';
    }).join('') + '</div></div>';
  }
  function indexNote(g) {
    if (!g.index) return '';
    return '<p>Count adjustment: ' + E.NAMES[g.index.action].toLowerCase() + ' here when the true count is ' + g.index.dir + ' ' + signed(g.index.index) + '.</p>';
  }
  var DID = { H: 'hit', S: 'stood on', D: 'doubled', P: 'split', R: 'surrendered' };
  function nth(n) { return n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'); }
  function lower(x) { return x.charAt(0).toLowerCase() + x.slice(1); }
  function habitNote(g) {
    if (!(g.habit >= 3)) return '';
    var name = E.handName(g.key).replace('Pair', 'a pair');
    return '<p class="note"><b>A habit to break.</b> That’s the ' + nth(g.habit) + ' time you wrongly ' + DID[g.chosen] + ' ' + lower(name) + '. ' + E.rowRule(model, g.key, cellAllowed(g.key)) + '</p>';
  }
  function seal(g) { return mark(g.help && g.ok ? '✓' : g.grade); }
  function helpNote(g) { return g.help ? '<p class="small dim">The coach helped here, so it doesn’t count toward your grade.</p>' : ''; }
  function paper(g, btn) {
    if (g.key === 'INS') return '<div class="row"><div><h2>' + (g.ok ? 'Right call on insurance' : 'Best move: ' + (g.best === 'N' ? 'no insurance' : 'insurance')) + '</h2><p class="dim">Dealer showing an ace</p></div>' + seal(g) + '</div><p>' + g.why + '</p>' + helpNote(g) + btn;
    if (g.key === 'BET') return betPaper(g) + btn;
    var head = g.ok ? E.NAMES[g.chosen] + ' was right' : 'Best move: ' + E.NAMES[g.best].toLowerCase();
    var act = g.viaIndex ? 'You used the count: ' + E.NAMES[g.chosen].toLowerCase() + ' beats the basic play here.' : E.explain(model, g.key, g.best, g.allowed);
    return '<div class="row"><div><h2>' + head + '</h2><p class="dim">' + E.describe(g.key) + (g.ok ? '' : g.chosen === 'T' ? '. You ran out of time.' : '. You chose ' + E.NAMES[g.chosen].toLowerCase() + '.') + '</p></div>' + seal(g) + '</div>' +
      '<p>' + act + '</p>' + habitNote(g) + evBars(g) + (g.ok || g.chosen === 'T' ? '' : '<p>That choice costs about <b>' + (g.loss < 0.005 ? 'under $1' : money(Math.max(1, Math.round(g.loss * 100)))) + ' per $100 bet</b> on average, whatever happens this time.</p>') + indexNote(g) + helpNote(g) + btn;
  }
  function betPaper(g) {
    return '<div class="row"><div><h2>' + (g.ok ? 'Good bet size' : 'Better bet: ' + money(g.best)) + '</h2><p class="dim">True count ' + signed(g.tc) + '. You bet ' + money(g.chosen) + '.</p></div>' + seal(g) + '</div><p>' +
      (g.units === 1 ? 'At +1 or lower the house still has the edge, so bet one unit (' + money(g.unit) + ').' :
        'The shoe is rich in tens and aces, so you have the edge. Bet about ' + g.units + ' units of ' + money(g.unit) + '.') + '</p>' + (g.best < g.units * g.unit ? '<p class="dim">Adjusted to the chips you had.</p>' : '');
  }
  var CONT = '<button class="btn main wide" data-a="close">Continue</button>';
  var logs = [];
  function logList(list) {
    logs = list;
    return '<div>' + list.map(function (g, i) {
      return '<button class="log" data-a="log" data-v="' + i + '"><b class="' + (g.ok ? 'ok' : g.grade === 'B' ? 'mid2' : '') + '">' + (g.help && g.ok ? '✓' : g.grade) + '</b><span>' +
        (g.key === 'BET' ? 'Bet ' + money(g.chosen) + ' at true count ' + signed(g.tc) : g.key === 'INS' ? 'Insurance: ' + (g.chosen === 'I' ? 'took it' : 'declined') : E.describe(g.key) + ': ' + (g.chosen === 'T' ? 'out of time' : E.NAMES[g.chosen].toLowerCase())) +
        (g.ok || g.key === 'INS' ? '' : g.key === 'BET' ? '<br><span class="small dim">Best: ' + money(g.best) + '</span>' : '<br><span class="small dim">Best: ' + E.NAMES[g.best].toLowerCase() + '</span>') + (g.help ? '<br><span class="small dim">With help</span>' : '') + '</span></button>';
    }).join('') + '</div>';
  }

  /* ---------- play ---------- */
  var G = { phase: 'bet', dealer: [], hands: [], bots: [], active: 0, hole: true, log: [], msg: '' };
  var shoe = [], rc = 0, sinceQuiz = 0, busy = false;
  var tc = function () { return Math.floor(rc / Math.max(0.5, shoe.length / 52)); };
  function newShoe() { shoe = shuffled(S.set.decks); rc = 0; }
  /* The cut card: a quarter of the shoe, or enough for one more full round. */
  function needShuffle() { return shoe.length < Math.max(S.set.decks * 13, (S.set.bots + 2) * 7); }
  function draw(unseen) {
    if (!shoe.length) newShoe();
    sound('card');
    var c = shoe.pop(); if (!unseen) rc += E.hilo(c.v); return c;
  }
  function up() { return G.dealer[0].v; }

  function canDbl(v) { var t = E.total(v); return E.canDouble(S.set.dbl, t.t, t.soft); }
  function allowedNow() {
    var h = G.hands[G.active], a = ['H', 'S'];
    if (h.cards.length === 2) {
      if (S.bank >= h.bet) {
        if ((S.set.das || G.hands.length === 1) && canDbl(vals(h.cards))) a.push('D');
        if (h.cards[0].v === h.cards[1].v && G.hands.length < 4) a.push('P');
      }
      if (S.set.surrender && G.hands.length === 1) a.push('R');
    }
    return a;
  }

  async function deal() {
    if (busy || S.bet < 5 || S.bet > S.bank) return;
    busy = true;
    if (needShuffle()) newShoe();
    var bg = counting() ? E.gradeBet(S.bet, S.set.unit, tc(), S.bank) : null;
    if (bg) {
      bg.help = S.set.coach === 'guide';
      if (!bg.help) { S.log.push({ k: 'BET', s: bg.score, f: 'bet' }); if (S.log.length > 600) S.log.shift(); }
      if (S.set.coach !== 'quiet' && !bg.ok) { buzz(40); await sheet(paper(bg, CONT)); }
    }
    S.bank -= S.bet; S.wagered += S.bet; S.hands++; save();
    G = { phase: 'deal', dealer: [], hands: [{ cards: [], bet: S.bet }], active: 0, hole: true, log: bg ? [bg] : [], msg: '', bots: [] };
    var h = G.hands[0], first = Math.ceil(S.set.bots / 2);
    for (var b = 0; b < S.set.bots; b++) G.bots.push({ before: b < first, turn: false, hands: [{ cards: [] }] });
    for (var i = 0; i < 4; i++) {
      if (i === 3 && !S.set.peek) break; // no hole card: the dealer draws it after everyone has played
      if (i % 2) G.dealer.push(draw(i === 3));
      else {
        await dealBots(true); h.cards.push(draw()); renderPlay(); await sleep(230); await dealBots(false);
      }
      renderPlay(); await sleep(230);
    }
    if (up() === 1) { G.phase = 'ins'; busy = false; renderPlay(); return; }
    await afterPeek();
  }
  async function dealBots(before) {
    for (var i = 0; i < G.bots.length; i++) if (G.bots[i].before === before) { G.bots[i].hands[0].cards.push(draw()); renderPlay(); await sleep(130); }
  }
  /* Computer players follow the strategy chart and split once. */
  async function playBots(before) {
    for (var i = 0; i < G.bots.length; i++) {
      var b = G.bots[i]; if (b.before !== before) continue;
      b.turn = true;
      for (var j = 0; j < b.hands.length; j++) {
        var h = b.hands[j];
        if (h.cards.length === 1) { h.cards.push(draw()); renderPlay(); await sleep(200); if (h.cards[0].v === 1) continue; }
        while (E.total(vals(h.cards)).t < 21) {
          var two = h.cards.length === 2, one = b.hands.length === 1, al = ['H', 'S'];
          if (two && (one || S.set.das) && canDbl(vals(h.cards))) al.push('D');
          if (two && one && h.cards[0].v === h.cards[1].v) al.push('P');
          if (two && one && S.set.surrender) al.push('R');
          var a = E.bestOf(model.table[E.cellKey(vals(h.cards), up(), al.indexOf('P') >= 0)], al);
          if (a === 'P') { b.hands.push({ cards: [h.cards.pop()] }); h.cards.push(draw()); renderPlay(); await sleep(200); if (h.cards[0].v === 1) break; continue; }
          if (a === 'R') h.gaveUp = true;
          if (a === 'S' || a === 'R') break;
          h.cards.push(draw()); renderPlay(); await sleep(200);
          if (a === 'D') break;
        }
      }
      b.turn = false; renderPlay();
    }
  }
  async function insurance(take) {
    if (busy || G.phase !== 'ins' || (take && S.bank < G.hands[0].bet / 2)) return;
    var c = coachNow(), help = !!c && c.level > 0;
    busy = true;
    var should = counting() && tc() >= E.insuranceIndex(S.set.decks), ok = take === should, half = G.hands[0].bet / 2;
    var g = { key: 'INS', help: help, chosen: take ? 'I' : 'N', best: should ? 'I' : 'N', ok: ok, loss: ok ? 0 : 0.037, stake: G.hands[0].bet, grade: ok ? 'A+' : 'C', score: ok ? 100 : E.SCORE.C,
      why: should ? 'At this count, over a third of the remaining cards are tens, so insurance pays for itself.' :
        'Insurance is a separate bet that the dealer’s other card is a ten. It pays 2 to 1, but only about 4 cards in 13 are tens, so it loses about 7¢ per dollar. That holds even when you have blackjack.' };
    if (take) { G.ins = half; S.bank -= half; }
    await judged(g); await afterPeek();
  }
  async function judged(g) {
    record(g, 'play'); G.log.push(g);
    S.sess.log.push({ k: g.key, ok: g.ok, h: !!g.help, l: g.loss, s: g.score });
    if (S.set.coach === 'quiet') return;
    if (g.ok) stamp(g.help ? '✓' : 'A+', 'Best move: ' + (g.key === 'INS' ? (g.best === 'I' ? 'take insurance' : 'no insurance') : E.NAMES[g.chosen].toLowerCase()) + (g.help ? '<br><span class="small">with help</span>' : '')); else { buzz(40); await sheet(paper(g, CONT)); }
  }
  async function afterPeek() {
    var dBJ = S.set.peek && E.total(vals(G.dealer)).t === 21, pBJ = E.total(vals(G.hands[0].cards)).t === 21;
    if (dBJ) return finish();
    G.phase = 'wait'; await playBots(true);
    if (pBJ) { await playBots(false); return finish(); }
    G.phase = 'play'; busy = false; renderPlay();
  }
  async function act(a) {
    if (busy || G.phase !== 'play') return;
    var allowed = allowedNow(); if (allowed.indexOf(a) < 0) return;
    var c = coachNow(), help = !!c && c.level > 0;
    busy = true;
    var h = G.hands[G.active], key = E.cellKey(vals(h.cards), up(), allowed.indexOf('P') >= 0);
    var g = E.grade(model, key, allowed, a, counting() ? tc() : null); g.stake = h.bet; g.help = help;
    await judged(g);
    if (a === 'S') h.done = true;
    if (a === 'R') { h.done = h.gaveUp = true; }
    if (a === 'D') { S.bank -= h.bet; S.wagered += h.bet; h.bet *= 2; h.dbl = true; }
    if (a === 'H' || a === 'D') {
      h.cards.push(draw()); renderPlay(); await sleep(320);
      if (a === 'D' || E.total(vals(h.cards)).t >= 21) h.done = true;
    }
    if (a === 'P') {
      S.bank -= h.bet; S.wagered += h.bet;
      G.hands.splice(G.active + 1, 0, { cards: [h.cards.pop()], bet: h.bet });
      renderPlay(); await sleep(250);
    }
    save();
    while (G.active < G.hands.length) {
      h = G.hands[G.active];
      if (h.cards.length === 1) {
        var aces = h.cards[0].v === 1;
        h.cards.push(draw()); renderPlay(); await sleep(320);
        if (aces || E.total(vals(h.cards)).t === 21) h.done = true;
      }
      if (!h.done) { busy = false; renderPlay(); return; }
      G.active++;
    }
    G.phase = 'wait'; await playBots(false);
    await finish();
  }
  async function finish() {
    G.phase = 'dealer'; G.active = -1; G.hole = false;
    if (G.dealer.length < 2) G.dealer.push(draw()); else { G.dealer[1].flip = true; rc += E.hilo(G.dealer[1].v); sound('card'); }
    renderPlay(); await sleep(450);
    var natural = G.hands.length === 1 && G.hands[0].cards.length === 2 && E.total(vals(G.hands[0].cards)).t === 21;
    var dealerBJ = E.total(vals(G.dealer)).t === 21 && G.dealer.length === 2;
    var live = !natural && !dealerBJ && G.hands.some(function (h) { return !h.gaveUp && E.total(vals(h.cards)).t <= 21; });
    var isBJ = function (b, h) { return b.hands.length === 1 && h.cards.length === 2 && E.total(vals(h.cards)).t === 21; };
    var botLive = !dealerBJ && G.bots.some(function (b) { return b.hands.some(function (h) { return !h.gaveUp && !isBJ(b, h) && E.total(vals(h.cards)).t <= 21; }); });
    if (live || botLive) for (;;) {
      var d = E.total(vals(G.dealer));
      if (d.t > 17 || (d.t === 17 && !(d.soft && S.set.h17))) break;
      G.dealer.push(draw()); renderPlay(); await sleep(420);
    }
    var dt = E.total(vals(G.dealer)).t, net = 0;
    G.hands.forEach(function (h) {
      var t = E.total(vals(h.cards)).t, back;
      if (h.gaveUp) { back = h.bet / 2; h.res = 'Surrendered'; }
      else if (t > 21) { back = 0; h.res = 'Bust'; }
      else if (natural && !dealerBJ) { back = h.bet * (1 + S.set.bj); h.res = 'Blackjack'; }
      else if (dealerBJ && !natural) { back = 0; h.res = 'Lost'; }
      else if (dt > 21 || t > dt) { back = h.bet * 2; h.res = 'Won'; }
      else if (t === dt) { back = h.bet; h.res = 'Push'; }
      else { back = 0; h.res = 'Lost'; }
      h.net = back - h.bet; S.bank += back; net += h.net;
    });
    G.bots.forEach(function (b) { b.hands.forEach(function (h) {
      var t = E.total(vals(h.cards)).t, nat = isBJ(b, h);
      h.res = h.gaveUp ? 'Gave up' : t > 21 ? 'Bust' : nat && dealerBJ ? 'Push' : nat ? 'BJ' : dealerBJ ? 'Lost' : dt > 21 || t > dt ? 'Won' : t === dt ? 'Push' : 'Lost';
    }); });
    if (G.ins) { if (dealerBJ) { S.bank += G.ins * 3; net += G.ins * 2; } else net -= G.ins; }
    G.net = net; G.fresh = true; G.endedAt = Date.now(); G.msg = (dealerBJ ? 'Dealer has blackjack. ' : '') + (net > 0 ? 'You win ' + money(net) : net < 0 ? 'You lose ' + money(-net) : 'You break even');
    G.phase = 'over'; busy = false; if (net > 0) sound('win');
    // Shuffle now rather than at the next deal, so a bet is never sized on a count that is about to reset.
    var shuffledNow = needShuffle(); if (shuffledNow || S.set.cont) { newShoe(); if (counting()) G.note = 'New shoe. The count is back to 0.'; }
    S.sess.h++; save(); renderPlay();
    var hand = G, still = function () { return tab === 'play' && G === hand && G.phase === 'over' && !closer; }, quiz = false;
    if (shuffledNow) sinceQuiz = 0; else if (counting() && ++sinceQuiz >= 5) { sinceQuiz = 0; quiz = true; }
    if (!quiz && S.sess.h < RECAP) return;
    await sleep(700);
    if (quiz && still()) await countQuiz();
    if (S.sess.h >= RECAP && still()) recap();
  }

  /* ---------- the coach at the table ---------- */
  var RECAP = 20, K = null;
  /* The coach's state for the decision in front of you, or null when there isn't one.
     Level 0 is silent, then nudge, rule, answer. */
  function coachNow() {
    if (busy || S.set.coach === 'quiet' || (G.phase !== 'play' && G.phase !== 'ins')) return null;
    var h = G.hands[Math.max(0, G.active)], id = [S.hands, G.phase, G.active, G.hands.length, h.cards.length].join();
    if (K && K.id === id) return K;
    var ins = G.phase === 'ins', al = ins ? null : allowedNow(), key = ins ? 'INS' : E.cellKey(vals(h.cards), up(), al.indexOf('P') >= 0), c = S.cells[key];
    // It fades: right once alone, or twice with help, and it lets you try the hand yourself.
    var ready = c && (c.run > 0 || c.hr >= 2), missed = c && c.n > c.ok && !c.run;
    return (K = { id: id, key: key, al: al, level: !ready && (S.set.coach === 'guide' || missed) ? 1 : 0 });
  }
  function coachBest(c) {
    if (c.key === 'INS') return counting() && tc() >= E.insuranceIndex(S.set.decks) ? 'take insurance' : 'no insurance';
    var b = E.bestOf(model.table[c.key], c.al), i = counting() ? E.indexPlay(c.key, tc(), model.rules, c.al, b) : null;
    return E.NAMES[i ? i.action : b].toLowerCase();
  }
  function coachText(c) {
    if (c.level > 2) return 'Best move: ' + coachBest(c) + '.';
    if (c.key === 'INS') return c.level === 1 ? 'This is a side bet that the dealer has a ten. How many of every 13 cards are tens?' :
      counting() ? 'Take it only at a true count of ' + signed(E.insuranceIndex(S.set.decks)) + ' or more.' : 'It pays 2 to 1, but tens come up less than 1 time in 3. Say no every time.';
    return c.level === 1 ? E.nudge(c.key, c.al) : E.rowRule(model, c.key, c.al);
  }
  function coachBubble(c) {
    return '<button class="say" data-a="hint"><i>' + ICON.coach + '</i><span>' + '<em>' + coachText(c) + '</em><b>' + ['', 'Tell me the rule', counting() ? 'Check the count, then show the answer' : 'Show the answer', 'See why'][c.level] + '</b></span></button>';
  }
  function hint() {
    var c = coachNow(); if (!c) return;
    if (c.level < 3) c.level++;
    renderPlay();
    if (c.level < 3) return;
    var best = coachBest(c), out = '<h2>Coach: ' + best + '</h2>';
    if (c.key === 'INS') out += '<p>' + (best === 'no insurance' ? 'About 4 cards in 13 are tens, so insurance loses about 7¢ per dollar on average.' : 'At this count, over a third of the remaining cards are tens, so insurance pays for itself.') + '</p>';
    else {
      var g = E.grade(model, c.key, c.al, E.bestOf(model.table[c.key], c.al), counting() ? tc() : null);
      out += '<p class="dim">' + E.describe(c.key) + '</p><p>' + (g.index ? 'The true count is ' + signed(tc()) + ', which changes the basic play here.' : E.explain(model, c.key, g.best, c.al)) + '</p>' + evBars(g) + indexNote(g);
    }
    sheet(out + '<p class="small dim">Hands you get help on don’t count toward your grade.</p><button class="btn main wide" data-a="close">Got it</button>');
  }
  /* Every 20 hands: what went well, and the one thing to work on next. */
  function recap() {
    var log = S.sess.log, own = log.filter(function (x) { return !x.h; }), right = own.filter(function (x) { return x.ok; }).length, helped = log.length - own.length;
    var good = [['H', 'hard totals'], ['S', 'soft hands'], ['P', 'pairs']].map(function (k) {
      var l = own.filter(function (x) { return x.k[0] === k[0] && x.k !== 'INS'; }), ok = l.filter(function (x) { return x.ok; }).length;
      return { name: k[1], n: l.length, ok: ok, rate: l.length > 1 ? ok / l.length : 0 };
    }).sort(function (a, b) { return b.rate - a.rate || b.n - a.n; })[0];
    var cost = {}, worst = null;
    log.forEach(function (x) { if (!x.ok) { var row = x.k.split('-')[0], w = cost[row] || (cost[row] = { k: x.k, l: 0, n: 0 }); w.l += x.l; w.n++; if (!worst || w.l > worst.l) worst = w; } });
    var next = !worst ? (S.set.coach === 'quiet' ? 'No mistakes at all. Take the readiness check in Learn next.' : 'No mistakes at all. Try the Quiet coach next, in Settings.') :
      worst.k === 'INS' ? 'Insurance: say no every time' + (counting() ? ' unless the count is high enough.' : '.') : E.rowRule(model, worst.k, cellAllowed(worst.k));
    var hands = S.sess.h; S.sess = { h: 0, log: [] }; save();
    sheet('<div class="row"><div><h2>Your last ' + hands + ' hands</h2><p class="dim">' + (own.length ? right + ' of ' + own.length + ' right on your own' : 'No decisions on your own yet') + (helped ? ', ' + helped + ' with help' : '') + '</p></div>' + (own.length ? mark(gradeText(own)) : '') + '</div>' +
      (good.rate >= 0.75 ? '<p><b>Went well:</b> ' + good.name + ', ' + good.ok + ' of ' + good.n + ' right.</p>' : '') + '<p><b>Work on next:</b> ' + next + (worst && worst.n > 1 ? ' You missed it ' + (worst.n === 2 ? 'twice' : worst.n + ' times') + '.' : '') + '</p>' +
      (worst && worst.k !== 'INS' ? '<button class="btn wide" data-a="fix">Practice my weak spots</button>' : '') + '<button class="btn main wide" data-a="close">Keep playing</button>');
  }

  var guess = 0;
  function stepper() { return '<div class="step"><button class="btn" data-a="step" data-v="-1" aria-label="Lower">−</button><b class="num" id="guess">' + signed(guess) + '</b><button class="btn" data-a="step" data-v="1" aria-label="Higher">+</button></div>'; }
  function countGrade(off) { return ['A+', 'B', 'C', 'D'][Math.abs(off)] || 'F'; }
  function logCount(g) { S.log.push({ k: 'CNT', s: E.SCORE[g], f: 'count' }); if (S.log.length > 600) S.log.shift(); save(); }
  async function countQuiz() {
    guess = 0;
    var v = await sheet('<h2>Count check</h2><p class="dim">What is the running count since the last shuffle?</p>' + stepper() + '<button class="btn main wide" data-a="close" data-v="go">Check my count</button><button class="btn wide" data-a="close">Skip</button>');
    if (v !== 'go') return;
    var g = countGrade(guess - rc); logCount(g);
    await sheet('<div class="row"><div><h2>' + (guess === rc ? 'Exactly right' : 'The count is ' + signed(rc)) + '</h2><p class="dim">You said ' + signed(guess) + '. True count ' + signed(tc()) + ' with ' + (shoe.length / 52).toFixed(1) + ' decks left.</p></div>' + mark(g) + '</div>' + CONT);
  }

  function cardWidth(extra) {
    var low = innerHeight <= 660, spare = innerHeight - 57 - 56 - (low ? 126 : 146) - 26 - 76 - (low ? 48 : 70) - extra - (low ? 14 : 34);
    return Math.round(Math.max(28, Math.min(94, (Math.min(innerWidth, 560) - 40) / 3.4, spare / 2.8)));
  }
  function renderPlay() {
    if (tab !== 'play') return;
    var over = G.phase === 'over', idle = G.phase === 'bet', multi = G.hands.length > 1;
    // Cards take whatever height is left after the fixed parts of the table.
    var cw = cardWidth((G.bots.length ? (innerHeight <= 660 ? 56 : 74) : 0) + (S.set.coach === 'quiet' ? 0 : innerHeight <= 660 ? 18 : 8)), scale = G.hands.length > 2 ? 0.62 : multi ? 0.84 : 1;
    // Fit every hand on the row: the width left per hand limits the card size.
    var wide = Math.min(innerWidth, 560) - 16;
    var fit = function (n, room, w) { return Math.min(w, room / (1 + (Math.max(2, n) - 1) * 0.48)); };
    if (!multi && G.hands.length) scale = fit(G.hands[0].cards.length, wide - 26, cw) / cw;
    if (multi) {
      var room = (wide - G.hands.length * 26) / G.hands.length;
      var most = Math.max.apply(null, G.hands.map(function (h) { return h.cards.length; }));
      scale = Math.min(scale, room / (1 + (Math.max(2, most) - 1) * 0.48) / cw);
    }
    var recent = S.log.filter(function (x) { return x.f === 'play'; }).slice(-100);
    var coach = coachNow();
    var h = '<div class="bar"><div><span>Play chips</span><b class="num">' + money(S.bank) + '</b></div><div><span>Your grade</span><b class="gr8">' + gradeText(recent) + '</b></div>' +
      (counting() ? '<button class="btn small" style="min-height:44px;padding:0 12px" data-a="peek" aria-label="Show the count">Count</button>' : '') +
      '<button class="icon" data-a="settings" aria-label="Settings">' + ICON.gear + '</button></div><div class="table' + (over ? G.net > 0 ? ' tw' : G.net < 0 ? ' tl' : '' : '') + '" style="--cw:' + cw + 'px">' + (G.dealer.length < 3 ? shoeArt() : '') +
      (coach ? '<button class="cbtn' + (coach.level ? ' on' : '') + '" data-a="hint" aria-label="Ask the coach">' + ICON.coach + '<span>Coach</span></button>' : '');
    if (idle) h += '<div class="seat"><div class="tot">Dealer</div><div class="cards few"><div class="slot"></div><div class="slot"></div></div></div><div class="mid">' + feltText() + '</div>' +
      '<div class="seat"><div class="spot">' + (S.bet >= 5 ? stack(S.bet) : '<span class="small dim">Tap a chip</span>') + '</div><div class="tot num">' + (S.bet >= 5 ? 'Your bet <b>' + money(S.bet) + '</b>' : 'Place your bet') + '</div>' + (counting() ? '<span class="small dim">' + (S.set.coach === 'guide' && S.bank >= 5 ? 'Coach: true count ' + signed(tc()) + ', so bet ' + money(E.gradeBet(5, S.set.unit, tc(), S.bank).best) : 'Unit ' + money(S.set.unit) + ', bets are graded') + '</span>' : '') + '</div>';
    else {
      h += '<div class="seat"><div class="tot">Dealer ' + (G.hole ? '' : totText(G.dealer)) + '</div><div class="cards' + (G.dealer.length < 4 ? ' few' : '') + '" style="--cw:' + Math.floor(fit(G.dealer.length, wide - 10, cw)) + 'px">' + G.dealer.map(function (c, i) { return cardHtml(c, i === 1 && G.hole); }).join('') + (G.dealer.length === 1 && !S.set.peek ? '<div class="slot"></div>' : '') + '</div></div>';
      if (G.bots.length) h += '<div class="bots">' + G.bots.map(function (b, i) {
        return (i === G.bots.filter(function (x) { return x.before; }).length ? '<div class="you' + (G.phase === 'play' ? ' turn' : '') + '">You</div>' : '') +
          '<div class="bot' + (b.turn ? ' turn' : '') + '"><div class="bh' + (b.hands.length > 1 ? ' two' : '') + '">' + b.hands.map(function (x) {
            return '<div' + (x.cards.length > 3 ? ' class="many"' : '') + '><div class="cards">' + x.cards.map(function (c) { return cardHtml(c); }).join('') + '</div><span class="num">' + (x.res || (x.cards.length ? E.total(vals(x.cards)).t : '')) + '</span></div>';
          }).join('') + '</div></div>';
      }).join('') + (G.bots.length === 1 ? '<div class="you' + (G.phase === 'play' ? ' turn' : '') + '">You</div>' : '') + '</div>';
      h += '<div class="mid' + (over ? ' done' + (G.net > 0 ? ' won' : '') + (G.fresh ? ' pop' : '') : '') + '" aria-live="polite">' + (over ? G.msg : coach && coach.level ? (G.phase === 'ins' ? '<span class="insq">Insurance for ' + money(G.hands[0].bet / 2) + '?</span>' : '') + coachBubble(coach) : G.phase === 'ins' ? 'Insurance?<span class="small dim">Side bet of ' + money(G.hands[0].bet / 2) + ' that the dealer has blackjack</span>' : feltText()) +
        (over && G.log.length ? '<span class="small dim">Decision grade: <b style="color:var(--gold)">' + (G.log.every(function (g) { return g.help; }) ? 'with help' : gradeText(G.log.filter(function (g) { return !g.help; }).map(function (g) { return { s: g.score }; }))) + '</b></span>' : '') + (over && G.net > 0 ? '<span class="pay' + (G.fresh ? ' pop' : '') + '">' + stack(G.net, 5) + '</span>' : '') + (over && G.note ? '<span class="small dim">' + G.note + '</span>' : '') + '</div>';
      h += '<div class="hands' + (multi ? ' multi' : '') + (over ? ' over' : '') + '" style="' + (multi ? 'gap:4px;' : '') + '--cw:' + Math.floor(cw * scale) + 'px">' + G.hands.map(function (x, i) {
        var res = over ? '<span class="res ' + (x.net > 0 ? 'win' : x.net < 0 ? 'lose' : '') + '">' + x.res + '</span>' : '<span class="betline num">' + stack(x.bet, 3) + money(x.bet) + (x.dbl ? ' doubled' : '') + '</span>';
        return '<div class="hand seat' + (i === G.active ? ' active' : '') + '"><div class="cards' + (!multi && x.cards.length < 4 ? ' few' : '') + '">' + x.cards.map(function (c) { return cardHtml(c); }).join('') + '</div><div class="tot" style="margin-top:6px">' + totText(x.cards) + '</div>' + res + '</div>';
      }).join('') + '</div>';
    }
    h += '</div><div class="acts">';
    if (idle && S.bank < 5) h += '<p style="text-align:center">You’re out of chips. They’re free, so take some more.</p><button class="btn main" data-a="refill">Get ' + money(START) + ' in chips</button>';
    else if (idle) {
      if (S.bet > S.bank) S.bet = Math.floor(S.bank / 5) * 5;
      h += '<div class="chips">' + [5, 25, 100, 500].map(function (c) { return '<button class="chip num" data-a="chip" data-v="' + c + '" aria-label="Add ' + c + ' dollars">' + chipFace(c) + '</button>'; }).join('') + '</div>' +
        '<div class="g"><button class="btn" style="flex:.5" data-a="clear">Clear</button><button class="btn main num" data-a="deal"' + (S.bet < 5 ? ' disabled' : '') + '>Deal ' + money(S.bet) + '</button></div>';
    } else if (over) {
      var can = S.bank >= S.bet && S.bet >= 5;
      h += '<div class="g">' + (G.log.length ? '<button class="btn" data-a="review">Review hand</button>' : '') + '<button class="btn" data-a="bet">Change bet</button></div>' +
        '<button class="btn main num" data-a="' + (can ? 'deal' : 'bet') + '">' + (can ? 'Deal ' + money(S.bet) : 'New bet') + '</button>';
    } else if (G.phase === 'ins') h += '<div class="g"><button class="btn" data-a="ins" data-v="1"' + (S.bank < G.hands[0].bet / 2 ? ' disabled' : '') + '>Take insurance</button><button class="btn" data-a="ins" data-v="0">No insurance</button></div>';
    else h += actionButtons(G.phase === 'play' && !busy ? allowedNow() : [], 'act');
    $('screen').innerHTML = h + '</div>';
    G.fresh = false;
  }
  function actionButtons(allowed, name) {
    var b = function (a) { return '<button class="btn" data-a="' + name + '" data-v="' + a + '"' + (allowed.indexOf(a) < 0 ? ' disabled' : '') + '><span class="ai t' + a + '">' + AICON[a] + '</span>' + E.NAMES[a] + '</button>'; };
    return '<div class="g">' + b('H') + b('S') + '</div><div class="g">' + b('D') + b('P') + (S.set.surrender ? b('R') : '') + '</div>';
  }

  /* ---------- drill ---------- */
  var D = { on: false, focus: 'smart', len: 20 }, EXAM = { n: 50, secs: 10 };
  function cellsOf(kinds) {
    var out = [];
    kinds.split('').forEach(function (k) { E.ROWS[k].forEach(function (n) { E.UPS.forEach(function (u) { out.push(k + n + '-' + u); }); }); });
    return out;
  }
  var mastered = function (k) { return !!S.cells[k] && S.cells[k].run >= 2; };
  function share(kinds) { var c = cellsOf(kinds); return c.filter(mastered).length / c.length; }
  function cellAllowed(key) { return ['H', 'S'].concat(model.table[key].D === undefined ? [] : 'D', key[0] === 'P' ? 'P' : [], S.set.surrender ? 'R' : []); }
  /* Missed hands come up most, then unseen ones; close decisions beat obvious ones. */
  function pickCell() {
    var recent = D.log.slice(-3).map(function (g) { return g.key; });
    var done = D.log.filter(function (g) { return g.ok; }).map(function (g) { return g.key; });
    var pool = cellsOf(D.focus === 'smart' ? 'HSP' : D.focus).filter(function (k) { return recent.indexOf(k) < 0 && done.indexOf(k) < 0; });
    var ws = pool.map(function (k) {
      var c = S.cells[k], ev = model.table[k], al = cellAllowed(k), b = E.bestOf(ev, al);
      var gap = ev[b] - ev[E.bestOf(ev, al.filter(function (a) { return a !== b; }))];
      var w = !c || !c.n ? 3 : c.run >= 2 ? 0.4 : c.run === 0 ? 9 : 2;
      return w * (gap < 0.1 ? 2 : gap > 0.35 ? 0.35 : 1);
    });
    var r = Math.random() * ws.reduce(function (a, b) { return a + b; }, 0);
    for (var i = 0; i < pool.length; i++) if ((r -= ws[i]) <= 0) return pool[i];
    return pool[pool.length - 1];
  }
  function nextQ() {
    var key = D.queue ? D.queue[D.log.length] : pickCell(), m = /^(.)(\d+)-(\d+)$/.exec(key), n = +m[2], pair = [n, n];
    if (m[1] === 'S') pair = [1, n - 11];
    if (m[1] === 'H') { var lo = Math.max(2, n - 10), opts = []; for (var a = lo; a < n / 2; a++) opts.push(a); a = opts[rnd(opts.length)]; pair = [a, n - a]; }
    if (rnd(2)) pair.reverse();
    D.key = key; D.cards = pair.map(anyCard); D.up = anyCard(+m[3]); D.lock = false;
    if (D.secs) D.ends = Date.now() + D.secs * 1000;
  }
  /* 50 different hands: mostly decisions people get wrong, some easy ones, all three kinds. */
  function examCells(split) {
    var out = [];
    (split || [['H', 20], ['S', 14], ['P', 16]]).forEach(function (x) {
      var pool = cellsOf(x[0]).map(function (k) {
        var ev = model.table[k], al = cellAllowed(k), b = E.bestOf(ev, al);
        var gap = ev[b] - ev[E.bestOf(ev, al.filter(function (a) { return a !== b; }))];
        return { k: k, r: Math.pow(Math.random(), gap > 0.35 ? 3 : 1) };
      }).sort(function (a, b) { return b.r - a.r; });
      out = out.concat(pool.slice(0, x[1]).map(function (p) { return p.k; }));
    });
    for (var i = out.length - 1; i > 0; i--) { var j = rnd(i + 1), t = out[i]; out[i] = out[j]; out[j] = t; }
    return out;
  }
  /* Readiness check: 120 hands as they'd really be dealt, plus 80 tricky ones, mixed. */
  var READY = { dealt: 120, tricky: [['H', 32], ['S', 22], ['P', 26]], secs: 15, pass: 93 };
  function readyCells() {
    var out = examCells(READY.tricky), i, j, t;
    for (i = 0; i < READY.dealt;) {
      var c = shuffled(1).slice(0, 3), v = vals(c.slice(0, 2));
      if (E.total(v).t < 21) { out.push(E.cellKey(v, c[2].v, true)); i++; }
    }
    for (i = out.length - 1; i > 0; i--) { j = rnd(i + 1); t = out[i]; out[i] = out[j]; out[j] = t; }
    return out;
  }
  function judge(key, a) {
    var g = E.grade(model, key, cellAllowed(key), a === 'T' ? 'S' : a, null);
    if (a === 'T') { g.chosen = 'T'; g.ok = false; g.loss = 0; g.grade = 'F'; g.score = 0; }
    return g;
  }
  function checkLeft() { return S.check && S.check.sig === sig() ? S.check.q.length - S.check.a.length : 0; }
  function startReady() {
    if (!checkLeft()) { S.check = { sig: sig(), q: readyCells(), a: [] }; save(); }
    var c = S.check;
    begin('ready', c.q, null, c.a.map(function (a, i) { return judge(c.q[i], a); }));
  }
  function begin(mode, queue, lesson, log) {
    D = { on: true, mode: mode, secs: mode === 'exam' ? EXAM.secs : mode === 'ready' ? READY.secs : 0, focus: D.focus, log: log || [], queue: queue, len: queue ? queue.length : 20, lesson: lesson };
    nextQ(); render(); $('screen').scrollTop = 0;
  }
  setInterval(function () {
    if (!D.on || !D.secs || D.lock) return;
    var left = Math.max(0, D.ends - Date.now()), bar = $('clock');
    if (bar) { bar.style.width = left / D.secs / 10 + '%'; bar.className = left < 3000 ? 'late' : ''; }
    if (!left) answer('T');
  }, 100);
  // Leaving the app pauses the readiness check instead of running the clock down.
  document.addEventListener('visibilitychange', function () { if (document.hidden && D.on && D.mode === 'ready') { D.on = false; render(); } });
  async function answer(a) {
    if (D.lock || !D.on) return; D.lock = true;
    var run = D, g = judge(D.key, a);
    if (D.mode === 'ready') S.check.a.push(a);
    record(g, D.mode); D.log.push(g);
    if (D.secs) sound('chip');
    else if (g.ok) { stamp('A+'); await sleep(550); } else { buzz(40); await sheet(paper(g, CONT)); }
    if (run !== D || !D.on) return;
    if (D.log.length < D.len) { nextQ(); render(); return; }
    D.on = false; today().drill = true;
    var score = avg(D.log.map(function (x) { return { s: x.score }; }));
    if (D.mode === 'exam' && (S.exam === null || score > S.exam)) S.exam = score;
    if (D.mode === 'ready') {
      if (!S.ready || S.ready.sig !== sig() || score > S.ready.score) S.ready = { sig: sig(), score: score };
      S.check = null;
    }
    if (D.mode === 'lesson') {
      var right = D.log.filter(function (x) { return x.ok; }).length; D.passed = right >= D.len - 1;
      if (D.passed) S.lessons[D.lesson] = true;
    }
    save(); render(); $('screen').scrollTop = 0;
  }
  /* ---------- lessons ---------- */
  var LESSONS = [
    { t: 'How a hand works', pages: [
      ['Beat the dealer, don’t chase 21', 'You win by finishing closer to 21 than the dealer, or by staying in while the dealer goes over. Face cards count 10. An ace counts 1 or 11, whichever helps you.', ['K', '7']],
      ['The dealer has no choices', 'The dealer must keep drawing up to 16 and stop at 17. You see one of their cards before you act, and that card should drive every decision you make.', ['6']],
      ['You go first', 'If you go over 21 you lose at once, even if the dealer goes over later. That’s where the house gets its edge, and why hitting a bad hand is sometimes wrong.', ['10', '6', '9']]], quiz: ['H17-7', 'H8-9', 'H17-10', 'H8-8'] },
    { t: 'What to do with a bad hand', pages: [
      ['12 to 16 is the danger zone', 'These are called stiff hands. One ten breaks you, yet they only win if the dealer goes over.', ['10', '4']],
      ['Dealer shows 2 to 6: usually stand', 'The dealer often has to draw to a stiff hand of their own and goes over about 4 times in 10. Let them take the risk. The exception is your 12 against a 2 or 3: hit it.', ['5']],
      ['Dealer shows 7 or higher: hit', 'Now assume the dealer makes a good hand. Your 14 won’t win by waiting, so draw even though you may go over.', ['9']]], quiz: ['H14-5', 'H14-9', 'H12-3', 'H13-6', 'H16-7'] },
    { t: 'When to double', pages: [
      ['Twice the money, one card', 'Doubling adds a second bet and gives you exactly one more card. Do it when you’re the favorite.', ['6', '5']],
      ['11 and 10 are the money hands', 'Nearly a third of the cards are worth ten, turning 11 into 21 and 10 into 20. Double 11 against 2 to 10, and 10 against 2 to 9.', ['8', '2']],
      ['9 against weak cards', 'Double 9 when the dealer shows 3 to 6. Against 7 or higher, just hit.', ['5', '4']]], quiz: ['H11-6', 'H10-9', 'H10-10', 'H9-4', 'H9-8'] },
    { t: 'Soft hands', pages: [
      ['An ace is a safety net', 'A hand with an ace counted as 11 is soft. You can’t go over with one card, because the ace drops to 1.', ['A', '6']],
      ['Never stand on soft 17 or less', 'It rarely wins by standing and a card can’t bust you. Hit it, or double against a 5 or 6.', ['A', '4']],
      ['Soft 18 is the tricky one', 'Double against 3 to 6. Stand against 7 or 8. Against 9 or 10, 18 is the underdog, so hit.', ['A', '7']]], quiz: ['S17-8', 'S17-5', 'S18-9', 'S18-7', 'S18-4', 'S20-6'] },
    { t: 'Pairs', pages: [
      ['Always split aces and 8s', 'Two aces are a poor 12 together and two great starts apart. Two 8s make 16, the worst hand there is.', ['8', '8']],
      ['Never split 10s or 5s', '20 already wins most of the time. Two 5s make 10, which is a hand to double.', ['K', 'Q']],
      ['Split 9s, but stand against 7', 'Split 9s against 2 to 9 except 7. Against 7, 10 or ace, your 18 does better by standing.', ['9', '9']]], quiz: ['P8-9', 'P1-6', 'P10-6', 'P5-5', 'P9-7', 'P9-6'] },
    { t: 'Table rules and side bets', pages: [
      ['Skip insurance', 'It’s a bet that the dealer’s hidden card is a ten. Not enough of them are, so it loses money unless you’re counting cards.', ['A']],
      ['Surrender is for the worst spots', 'Where it’s allowed, give up half your bet with 16 against a 10 or ace. You’d lose more than half on average by playing on. If you can’t surrender, hit.', ['10', '6']],
      ['Look for 3 to 2', 'A blackjack should pay $15 on a $10 bet. Tables that pay 6 to 5 give you only $12, which costs more than most strategy mistakes.', ['A', 'K']]], quiz: ['H16-10', 'H16-1', 'H16-6', 'H12-7'] }
  ];
  var BASIC = LESSONS.length;
  /* Advanced lessons end in multiple-choice questions. a = index of the right option.
     idx = [chart cell, true count], which the tests check against the engine. */
  LESSONS.push(
    { t: 'Why counting works', pages: [
      ['The deck has a memory', 'Cards that have been dealt can’t come up again until the shuffle. So the odds shift a little with every card you see.', ['5', '6', '4']],
      ['High cards help you', 'Tens and aces make more blackjacks, and you get paid 3 to 2 for yours while the dealer only takes your bet. They also bust a dealer who has to draw to a weak hand.', ['A', 'K']],
      ['It’s a small edge, not a crystal ball', 'Counting never tells you the next card. It tells you when to bet more. Each point of true count is worth roughly half a percent, so it only shows over many hands. Counting in your head is generally legal, but casinos can ask you to stop playing.', ['Q', '2']]],
      ask: [
        { q: 'Lots of 4s, 5s and 6s have just been dealt. Who does that help?', o: ['You', 'The dealer', 'Nobody'], a: 0, w: 'With small cards gone, the rest of the shoe is richer in tens and aces.' },
        { q: 'What does a high count tell you?', o: ['The next card is a ten', 'You’ll win this hand', 'The odds have moved your way'], a: 2, w: 'You can still lose any single hand. The count only tells you the odds are better.' },
        { q: 'Why do extra aces and tens favor you more than the dealer?', o: ['The dealer can’t have blackjack', 'Your blackjack pays extra', 'You always go first'], a: 1, w: 'You both get more blackjacks, but only yours pays 3 to 2.' }] },
    { t: 'Keeping the running count', pages: [
      ['Three values to remember', '2 to 6 count +1. 7, 8 and 9 count 0. Tens, face cards and aces count −1. Start at 0 after every shuffle and add up every card you see, including other players’ cards.', ['5', '8', 'K']],
      ['Cancel cards in pairs', 'A small card and a big card add up to 0, so skip them both. Here the king cancels the 4, which leaves just the 6: +1.', ['K', '4', '6']],
      ['Build speed', 'Count hands, not single cards: learn to see king and 5 as 0 at a glance. A good target is a full deck in under 30 seconds. Practice in the Count tab.', ['K', '5']]],
      ask: [
        { q: 'The count is 0. What is it after these cards?', c: ['K', '5'], o: ['−1', '0', '+1'], a: 1, w: 'King −1 and 5 +1 cancel out.' },
        { q: 'The count is 0. What is it after these cards?', c: ['2', '6', '9'], o: ['+1', '+2', '+3'], a: 1, w: '2 and 6 are +1 each. The 9 counts 0.' },
        { q: 'The count is +3. What is it after these cards?', c: ['Q', 'A', '7'], o: ['+1', '+2', '0'], a: 0, w: 'Queen and ace are −1 each, and the 7 counts 0. +3 − 2 = +1.' },
        { q: 'The count is −1. What is it after these cards?', c: ['4', '5', 'J', '3'], o: ['0', '+2', '+1'], a: 2, w: 'The jack cancels one small card, leaving +2. −1 + 2 = +1.' }] },
    { t: 'The true count', pages: [
      ['Same count, different meaning', 'A running count of +6 is strong with one deck left. With six decks left it’s barely anything, because the extra tens are spread thin.', ['10', 'A']],
      ['Divide by the decks left', 'True count = running count ÷ decks left. Running +6 with 3 decks left is a true count of +2. At a casino, judge the decks left by looking at the stack of used cards.', ['6']],
      ['Round down', 'Drop to the next lower whole number. +2.5 becomes +2, and −1.5 becomes −2. This app rounds the same way.', ['2']]],
      ask: [
        { q: 'Running count +8, 4 decks left. True count?', o: ['+8', '+4', '+2'], a: 2, w: '8 ÷ 4 = 2.' },
        { q: 'Running count +5, 2 decks left. True count?', o: ['+2', '+3', '+5'], a: 0, w: '5 ÷ 2 = 2.5, rounded down to +2.' },
        { q: 'Running count −3, 2 decks left. True count?', o: ['−1', '−2', '−3'], a: 1, w: '−3 ÷ 2 = −1.5, rounded down to −2.' },
        { q: 'Running count +6, 1½ decks left. True count?', o: ['+3', '+4', '+9'], a: 1, w: '6 ÷ 1.5 = 4.' }] },
    { t: 'Sizing your bets', pages: [
      ['Most of the profit is here', 'A counter plays most hands at a small disadvantage and a few at an advantage. You come out ahead by betting small on the first kind and more on the second.', ['A', 'J']],
      ['Pick a unit', 'Your unit is your smallest normal bet, say $10. At a true count of +1 or lower, bet one unit. At +2 bet two, at +3 bet three, and so on, up to eight.', ['10']],
      ['Let the count decide, not your mood', 'Raising because you’re losing or on a hot streak doesn’t change the odds. Turn on card counting in Settings and the app will grade every bet you make.', ['7', '7']]],
      ask: [
        { q: 'Your unit is $10. The true count is +1. Your bet?', o: ['$10', '$20', '$50'], a: 0, bet: 1, w: 'At +1 or lower, stay at one unit.' },
        { q: 'Your unit is $10. The true count is +4. Your bet?', o: ['$10', '$40', '$80'], a: 1, bet: 4, w: 'Four units at +4.' },
        { q: 'Running count +9, 3 decks left, unit $10. Your bet?', o: ['$90', '$10', '$30'], a: 2, bet: 3, w: '9 ÷ 3 is a true count of +3, so three units.' },
        { q: 'You’ve lost five in a row. The true count is −2, unit $10. Your bet?', o: ['$10', '$50', '$20'], a: 0, bet: -2, w: 'Past losses don’t change the odds. A low count means one unit.' }] },
    { t: 'Changing plays with the count', pages: [
      ['The chart assumes an average shoe', 'When the shoe is rich in tens, some close decisions flip. Each one has an index: the true count where the better play changes.', ['10', '6']],
      ['Start with these', 'Stand on 16 against a 10 at 0 or higher, and on 15 against a 10 at +4, if you can’t surrender. Stand on 12 against a 3 at +2, and against a 2 at +3.', ['10', '2']],
      ['Insurance finally makes sense', 'With six decks, take insurance at a true count of +3 or more. Then enough of the hidden cards are tens for it to pay. These numbers are for six decks. With counting on, the app accepts these plays as correct.', ['A']]],
      ask: [
        { q: 'You have 16 against a 10 and can’t surrender. True count +2. Your play?', c: ['10', '6'], o: ['Hit', 'Stand'], a: 1, idx: ['H16-10', 2], w: 'At 0 or higher, stand. The shoe is more likely to break you.' },
        { q: 'Same hand, but the true count is −1. Your play?', c: ['10', '6'], o: ['Hit', 'Stand'], a: 0, idx: ['H16-10', -1], w: 'Below 0, small cards are more likely, so go back to the chart and hit.' },
        { q: 'You have 12 against a 3. True count +3. Your play?', c: ['10', '2'], o: ['Hit', 'Stand'], a: 1, idx: ['H12-3', 3], w: 'The index is +2, so stand.' },
        { q: 'You have 15 against a 10 and can’t surrender. True count +2. Your play?', c: ['9', '6'], o: ['Hit', 'Stand'], a: 0, idx: ['H15-10', 2], w: 'The index is +4. At +2, the chart play is still right.' },
        { q: 'Six decks, dealer shows an ace. True count +1. Insurance?', c: ['A'], o: ['Take it', 'Decline'], a: 1, w: 'Not until +3.' }] },
    { t: 'Choosing a table and managing money', pages: [
      ['Pick the rules before the seat', 'Look for blackjack paying 3 to 2. After that, prefer a dealer who stands on soft 17, double after split, and surrender. You can try each rule in Settings and see the house edge change.', ['A', 'Q']],
      ['Don’t be fooled by single deck', 'Fewer decks help you, but many single-deck tables pay 6 to 5. That adds about 1.4% to the house edge, far more than one deck saves you.', ['A', '10']],
      ['Expect long losing streaks', 'Even perfect counters lose often, because the edge is tiny and the swings are big. Set a limit before you sit down, only bring money you can afford to lose, and never chase losses. If it stops being fun, stop.', ['10', '6', 'K']]],
      ask: [
        { q: 'Which table is better for you?', o: ['Six decks, pays 3 to 2', 'Single deck, pays 6 to 5'], a: 0, w: 'The 6 to 5 payout costs more than the single deck saves.' },
        { q: 'Which dealer rule is better for you?', o: ['Hits soft 17', 'Stands on soft 17'], a: 1, w: 'Hitting soft 17 gives the dealer a chance to improve. It costs you about 0.2%.' },
        { q: 'You’ve hit your loss limit, but the count is high. What now?', o: ['Bet big to win it back', 'Borrow a little more', 'Stop for the day'], a: 2, w: 'A high count is a small edge, not a sure win. The limit only works if you keep it.' }] }
  );
  var L = null;
  function lessonRows(from, to) {
    return '<div>' + LESSONS.slice(from, to).map(function (l, n) {
      var i = from + n;
      return '<button class="goal wide' + (S.lessons[i] ? ' done' : '') + '" data-a="lesson" data-v="' + i + '"><span class="n">' + (S.lessons[i] ? '✓' : n + 1) + '</span><div style="text-align:left">' + l.t + '</div></button>';
    }).join('') + '</div>';
  }
  function renderAsk(l) {
    var top = function (label) { return '<div class="bar"><div><span>' + l.t + '</span><b class="num">' + label + '</b></div><button class="btn small" style="min-height:44px" data-a="leave">Close</button></div>'; };
    if (L.q >= l.ask.length) {
      var pass = L.right >= l.ask.length - 1, more = L.i + 1 < LESSONS.length;
      $('screen').innerHTML = top('Finished') + '<div class="page" style="flex:1 0 auto"><div class="report row"><div><p class="small dim">' + (pass ? 'Lesson complete' : 'Not quite. Read it again and retry') + '</p><h2>' + L.right + ' of ' + l.ask.length + ' right</h2></div>' + mark(E.letter(L.right / l.ask.length * 100)) + '</div></div>' +
        '<div class="acts" style="min-height:0"><button class="btn' + (pass ? '' : ' main') + ' wide" data-a="lesson" data-v="' + L.i + '">Read it again</button><button class="btn' + (pass ? ' main' : '') + ' wide" data-a="' + (pass && more ? 'lesson" data-v="' + (L.i + 1) : 'leave') + '">' + (pass && more ? 'Next lesson' : 'Back to Learn') + '</button></div>';
      return;
    }
    var x = l.ask[L.q], done = L.picked !== null;
    if (x.c && !L.cards) L.cards = x.c.map(function (r) { return mk(RANKS.indexOf(r), rnd(4)); });
    $('screen').innerHTML = top('Question ' + (L.q + 1) + ' of ' + l.ask.length) + (x.c ? '<div class="stage"><div class="cards few">' + L.cards.map(function (c) { return cardHtml(c); }).join('') + '</div></div>' : '') + '<div class="page" style="flex:1 0 auto">' +
      '<h1 style="font-size:22px">' + x.q + '</h1><div class="opts">' + x.o.map(function (o, i) {
        return '<button class="btn wide' + (done && i === x.a ? ' yes' : done && i === L.picked ? ' no' : '') + '" data-a="pick" data-v="' + i + '"' + (done ? ' disabled' : '') + '>' + (done && i === x.a ? '✓ ' : done && i === L.picked ? '✗ ' : '') + o + '</button>';
      }).join('') + '</div>' + (done ? '<p aria-live="polite" style="font-size:18px"><b>' + (L.picked === x.a ? 'Right.' : 'The answer is “' + x.o[x.a] + '”.') + '</b> ' + x.w + '</p>' : '') + '</div>' +
      (done ? '<div class="acts" style="min-height:0"><button class="btn main wide" data-a="nextAsk">Next</button></div>' : '');
  }
  function renderLesson() {
    var l = LESSONS[L.i], p = l.pages[L.p];
    if (L.q !== undefined) return renderAsk(l);
    $('screen').innerHTML = '<div class="bar"><div><span>' + l.t + '</span><b class="num">' + (L.p + 1) + ' of ' + l.pages.length + '</b></div><button class="btn small" style="min-height:44px" data-a="leave">Close</button></div>' +
      '<div class="stage"><div class="cards few">' + p[2].map(function (r) { return cardHtml(mk(RANKS.indexOf(r), rnd(4))); }).join('') + '</div></div><div class="page" style="flex:1 0 auto"><div class="dots" aria-hidden="true">' + l.pages.map(function (x, i) { return '<i' + (i === L.p ? ' class="on"' : '') + '></i>'; }).join('') + '</div><h1>' + p[0] + '</h1><p style="font-size:18px">' + p[1] + '</p></div>' +
      '<div class="acts" style="min-height:0"><button class="btn main wide" data-a="page">' + (L.p + 1 < l.pages.length ? 'Next' : l.ask ? 'Answer ' + l.ask.length + ' questions' : 'Try ' + l.quiz.length + ' hands') + '</button></div>';
  }
  function title(icon, text) { return '<h2 class="ttl"><i>' + ICON[icon] + '</i>' + text + '</h2>'; }
  function readyCard() {
    var left = checkLeft(), n = left ? S.check.a.length : 0, now = S.ready && S.ready.sig === sig();
    return '<div class="panel">' + title('check', 'Readiness check') + '<p class="dim">200 hands with no hints, ' + READY.secs + ' seconds each. Score an A and you know this table by heart. You can pause and come back.</p><div class="tbl"><p class="small dim">' + (S.set.online ? 'Your online table' : 'Your practice table') + '</p><p>' + rulesText() + '.</p>' +
      (now ? '<p><b>' + (S.ready.score >= READY.pass ? 'Ready: ' : 'Not ready yet: ') + E.letter(S.ready.score) + '</b></p>' : '') + '</div>' +
      '<button class="btn wide" data-a="ready">' + (left ? 'Continue from hand ' + (n + 1) : now ? 'Take it again' : 'Start the check') + '</button><button class="btn wide" data-a="settings" data-v="online">' + (S.set.online ? 'Change table rules' : 'Set up an online table') + '</button></div>';
  }
  function renderDrill() {
    var h;
    if (L) return renderLesson();
    if (D.on) {
      h = '<div class="bar"><div><span>Hand</span><b class="num">' + Math.min(D.log.length + 1, D.len) + ' of ' + D.len + '</b></div>' + (D.secs ? '<div><span>' + (D.mode === 'exam' ? 'Exam' : 'Readiness') + '</span><b>No hints</b></div>' : '<div><span>Grade so far</span><b>' + gradeText(D.log.map(function (g) { return { s: g.score }; })) + '</b></div>') + '<button class="btn small" style="min-height:44px" data-a="quit">' + (D.mode === 'ready' ? 'Pause' : 'Stop') + '</button></div>' + (D.secs ? '<div class="meter clock"><i id="clock" style="width:100%"></i></div>' : '') +
        '<div class="table" style="--cw:' + cardWidth(0) + 'px"><div class="seat"><div class="tot">Dealer shows</div><div class="cards">' + cardHtml(D.up) + '</div></div><div class="mid">What’s the play?</div><div class="seat"><div class="cards few">' + D.cards.map(function (c) { return cardHtml(c); }).join('') + '</div><div class="tot" style="margin-top:6px">You have ' + totText(D.cards) + '</div></div></div><div class="acts">' + actionButtons(cellAllowed(D.key), 'answer') + '</div>';
    } else {
      h = '<div class="page">';
      if (D.log && D.log.length === D.len) {
        var miss = D.log.filter(function (g) { return !g.ok; });
        h += '<div class="report"><div class="row"><div>' + (D.mode === 'exam' ? '<p class="small dim">Final exam</p>' : D.mode === 'ready' ? '<p class="small dim">' + (avg(D.log.map(function (g) { return { s: g.score }; })) >= READY.pass ? 'Ready for this table' : 'Not ready yet. The goal is an A') + '</p>' : D.mode === 'lesson' ? '<p class="small dim">' + (D.passed ? 'Lesson complete' : 'Not quite. Read it again and retry') + '</p>' : '') + '<h2>' + (D.log.length - miss.length) + ' of ' + D.log.length + ' right</h2><p class="dim">' + (miss.length ? 'Tap a miss to see why.' : 'No mistakes.') + '</p></div>' + mark(gradeText(D.log.map(function (g) { return { s: g.score }; }))) + '</div>' + (D.mode === 'ready' ? '<p class="small" style="margin-top:12px">Even with perfect play, the house keeps about $' + (model.edge * 100).toFixed(2) + ' of every $100 you bet here. Set a deposit limit, and only play with money you can afford to lose.</p>' : '') + (miss.length ? '<div style="margin-top:12px">' + logList(miss) + '</div>' : '') + '</div>';
      }
      var run = streak(), next = -1; LESSONS.some(function (l, i) { if (!S.lessons[i]) { next = i; return true; } });
      var week = [6, 5, 4, 3, 2, 1, 0].map(function (i) { var k = dayKey(i), on = (S.days[k] || {}).drill; return '<span class="' + (on ? 'on' : '') + (i ? '' : ' now') + '"><i>' + (on ? '✓' : '') + '</i>' + 'SMTWTFS'[new Date(k + 'T12:00').getDay()] + '</span>'; }).join('');
      h += '<h1>Learn</h1><div class="hero"><div class="row"><div><p class="small">' + (next < 0 ? 'All lessons done' : next < BASIC ? 'Next basic lesson' : 'Next advanced lesson') + '</p><h2>' + (next < 0 ? 'Prove it in the final exam' : LESSONS[next].t) + '</h2></div><div class="fan">' + [mk(0, 0), mk(12, 1)].map(function (c) { c.fresh = false; return cardHtml(c); }).join('') + '</div></div><button class="btn main wide" data-a="' + (next < 0 ? 'exam' : 'lesson" data-v="' + next) + '">' + (next < 0 ? 'Take the exam' : 'Start lesson') + '</button></div>' +
        '<div class="week" role="img" aria-label="' + run + ' day streak"><b class="num">' + run + ' <small>' + (run === 1 ? 'day' : 'days') + ' in a row</small></b>' + week + '</div><h2>Basic lessons</h2>' + lessonRows(0, BASIC) + '<div class="panel">' + title('drill', 'Strategy drill') + '<p class="dim">20 quick hands. The ones you get wrong come back until you know them.</p><div class="seg">' +
        [['smart', 'Weak spots'], ['H', 'Hard'], ['S', 'Soft'], ['P', 'Pairs']].map(function (f) { return '<button data-a="focus" data-v="' + f[0] + '" class="' + (D.focus === f[0] ? 'on' : '') + '">' + f[1] + '</button>'; }).join('') + '</div>' +
        '<button class="btn main wide" data-a="start">Start drill</button>' +
        [['H', 'Hard totals'], ['S', 'Soft hands'], ['P', 'Pairs']].map(function (r) { var p = Math.round(share(r[0]) * 100); return '<div><div class="row small" style="margin-bottom:6px"><span>' + r[1] + '</span><span class="dim num">' + p + '% mastered</span></div><div class="meter"><i style="width:' + p + '%"></i></div></div>'; }).join('') +
        '<p class="small dim">A situation counts as mastered after two right answers in a row.</p></div><div class="panel">' + title('report', 'Final exam') + '<p class="dim">' + EXAM.n + ' hands, ' + EXAM.secs + ' seconds each, no feedback until the end.' + (S.exam !== null ? ' Your best is ' + E.letter(S.exam) + '.' : '') + '</p><button class="btn wide" data-a="exam">Take the exam</button></div>' + readyCard() + '<h2>Advanced lessons</h2><p class="dim">Card counting, step by step. Start once the basic plays come easily.</p>' + lessonRows(BASIC, LESSONS.length) + '</div>';
    }
    $('screen').innerHTML = h;
  }

  /* ---------- counting ---------- */
  var C = { mode: 'menu', speed: 800, n: 26 }, runId = 0;
  async function startCount() {
    var id = ++runId, deck = shuffled(1).slice(0, C.n);
    C.mode = 'flash'; C.real = deck.reduce(function (a, c) { return a + E.hilo(c.v); }, 0);
    for (var i = 0; i < deck.length; i++) {
      C.card = deck[i]; C.i = i + 1; render();
      await sleep(C.speed); if (id !== runId) return;
    }
    C.mode = 'ask'; guess = 0; render();
  }
  function startTC() {
    runId++; C.mode = 'tc'; C.q = 0; C.right = 0; C.picked = null; nextTC(); render();
  }
  function nextTC() {
    C.q++; C.picked = null; C.decks = (2 + rnd(9)) / 2;
    do C.rc = rnd(27) - 10; while (Math.abs(C.rc) < 2);
    C.real = Math.floor(C.rc / C.decks);
    var first = C.real - rnd(4); C.opts = [0, 1, 2, 3].map(function (i) { return first + i; });
  }
  async function pickTC(v) {
    if (C.picked !== null) return;
    C.picked = v; if (v === C.real) C.right++; logCount(v === C.real ? 'A+' : countGrade(v - C.real));
    var id = runId; render(); await sleep(v === C.real ? 700 : 2200); if (id !== runId) return;
    if (C.q >= 10) { C.mode = 'tcdone'; S.tcBest = Math.max(S.tcBest, C.right); save(); } else nextTC();
    render();
  }
  function renderCount() {
    var h, seg = function (name, cur, opts) { return '<div class="seg">' + opts.map(function (o) { return '<button data-a="' + name + '" data-v="' + o[0] + '" class="' + (cur === o[0] ? 'on' : '') + '">' + o[1] + '</button>'; }).join('') + '</div>'; };
    if (C.mode === 'flash') h = '<div class="bar"><div><span>Card</span><b class="num">' + C.i + ' of ' + C.n + '</b></div><button class="btn small" style="min-height:44px" data-a="cmenu">Stop</button></div><div class="flash feltbg">' + cardHtml(C.card) + '</div>';
    else if (C.mode === 'ask') h = '<div class="flash"><h1>What’s the count?</h1>' + stepper() + '<button class="btn main" style="width:240px" data-a="checkCount">Check</button></div>';
    else if (C.mode === 'tc') h = '<div class="bar"><div><span>Question</span><b class="num">' + C.q + ' of 10</b></div><div><span>Right</span><b class="num">' + C.right + '</b></div><button class="btn small" style="min-height:44px" data-a="cmenu">Stop</button></div><div class="flash feltbg tc" style="text-align:center"><div class="row"><div><p class="dim">Running count</p><p class="big num">' + signed(C.rc) + '</p></div><div>' + pile(C.decks) + '<p class="dim">' + C.decks + (C.decks === 1 ? ' deck' : ' decks') + ' left</p></div></div><p class="q">' +
      (C.picked === null ? 'What’s the true count, rounded down?' : (C.picked === C.real ? 'Right. ' : 'It’s ' + signed(C.real) + '. ') + signed(C.rc) + ' ÷ ' + C.decks + ' = ' + (C.rc / C.decks).toFixed(1).replace('-', '−')) + '</p></div><div class="acts" style="min-height:0"><div class="g">' + C.opts.map(function (o) { return '<button class="btn num" data-a="tcpick" data-v="' + o + '"' + (C.picked !== null && o !== C.real ? ' disabled' : '') + '>' + signed(o) + '</button>'; }).join('') + '</div></div>';
    else {
      h = '<div class="page">';
      if (C.mode === 'done') h += '<div class="report row"><div><h2>' + (guess === C.real ? 'Exactly right' : 'It was ' + signed(C.real)) + '</h2><p class="dim">You said ' + signed(guess) + ' after ' + C.n + ' cards.</p></div>' + mark(countGrade(guess - C.real)) + '</div>';
      if (C.mode === 'tcdone') h += '<div class="report row"><div><h2>' + C.right + ' of 10 right</h2><p class="dim">True count conversion</p></div>' + mark(E.letter(C.right * 10)) + '</div>';
      h += '<h1>Card counting</h1><p class="dim">Start at 0 and add the value of every card you see. A high count means more tens and aces are left, which favors you. New to this? The advanced lessons in Learn walk you through it.</p>' +
        '<div class="row" style="text-align:center">' + [['2 to 6', '+1', 'pos'], ['7 to 9', '0', ''], ['10 to ace', '−1', 'neg']].map(function (x) { return '<div class="tile ' + x[2] + '"><b>' + x[1] + '</b><span>' + x[0] + '</span></div>'; }).join('') + '</div>' +
        '<div class="panel">' + title('speed', 'Running count') + seg('speed', C.speed, [[1200, 'Slow'], [800, 'Medium'], [450, 'Fast']]) + seg('ncards', C.n, [[13, '13 cards'], [26, '26 cards'], [51, 'Full deck']]) +
        '<p class="small dim">A full deck always counts to 0, so the last card stays hidden.</p><button class="btn main wide" data-a="startCount">Flash the cards</button></div>' +
        '<div class="panel">' + title('count', 'True count') + '<p class="dim">Divide the running count by the decks left. This is the number that changes your bets and plays.</p><button class="btn wide" data-a="startTC">Practice true count</button></div></div>';
    }
    $('screen').innerHTML = h;
  }

  /* ---------- live: enter cards by hand; every card is remembered until the shoe is restarted ---------- */
  var BETS = [1, 2, 3, 5, 10, 15, 20, 25, 50, 75, 100, 150, 200, 250, 500, 1000];
  function newHand(v) { v.up = null; v.d = []; v.hands = [{ c: [], b: 1 }]; v.i = 0; v.res = v.ins = null; v.aces = v.skip = false; return v; }
  function blankLive() { var seen = []; for (var i = 0; i < 13; i++) seen.push(0); return newHand({ decks: S.set.decks, seen: seen, others: 0, oth: false }); }
  if (!S.live) S.live = { bet: 10, carry: true, rec: [], v: null };
  var V = S.live.v || blankLive(), past = [], edgeMemo = {};
  function keep() { past.push(JSON.stringify([V, S.live.rec.length])); if (past.length > 80) past.shift(); }
  function saveLive() { S.live.v = V; save(); }
  function unseen() { var l = [0]; for (var v = 1; v <= 10; v++) l[v] = 0; V.seen.forEach(function (n, i) { l[Math.min(10, i + 1)] += 4 * V.decks - n; }); return l; }
  function leftN() { return V.decks * 52 - V.seen.reduce(function (a, b) { return a + b; }, 0); }
  function liveRC() { return V.seen.reduce(function (a, n, i) { return a + n * E.hilo(Math.min(10, i + 1)); }, 0); }
  function liveTC() { return Math.floor(liveRC() / Math.max(0.5, leftN() / 52)); }
  /* House edge on the next hand, lined up with the full-shoe figure shown in Settings. */
  function liveEdge() {
    var k = sig() + V.seen.join(); if (edgeMemo.k === k) return edgeMemo.v;
    var full = [0]; for (var v = 1; v <= 10; v++) full[v] = (v === 10 ? 16 : 4) * V.decks;
    edgeMemo = { k: k, v: E.shoeEdge(model.rules, unseen()) - E.shoeEdge(model.rules, full) + model.edge };
    return edgeMemo.v;
  }
  function isNat(h) { return V.hands.length === 1 && h.c.length === 2 && E.total(vals(h.c)).t === 21; }
  function handOver(h) { var t = E.total(vals(h.c)).t; return !!h.done || t >= 21 || (V.aces && V.hands.length > 1 && h.c.length === 2) || (h.dbl && h.c.length === 3); }
  /* Everything the screen needs: what to ask for next, or the best play. */
  function liveState() {
    var s = { al: null }, split = V.hands.length > 1, h = V.hands[V.i];
    if (V.res) { s.over = true; return s; }
    if (!V.up) { s.ask = 'Tap the dealer’s card'; return s; }
    if (h) {
      s.h = h; s.c = h.c;
      if (h.c.length < 2) { s.ask = split ? 'Tap the card dealt to this hand' : h.c.length ? 'Tap your second card' : 'Tap your first card'; return s; }
      if (h.dbl) { s.ask = 'Tap the card you got'; return s; }
      s.first = !split && h.c.length === 2;
      s.al = ['H', 'S'];
      if (h.c.length === 2) {
        if ((S.set.das || !split) && canDbl(vals(h.c))) s.al.push('D');
        if (h.c[0].v === h.c[1].v && V.hands.length < 4) s.al.push('P');
        if (S.set.surrender && !split) s.al.push('R');
      }
      var x = E.shoePlay(model, unseen(), vals(h.c), V.up.v, s.al);
      for (var k in x) s[k] = x[k];
      if ('DPR'.indexOf(s.best) >= 0) s.alt = E.bestOf(s.ev, s.al.filter(function (a) { return a !== s.best; }));
      return s;
    }
    s.dealer = true;
    var d = E.total(vals(V.d)), nat = isNat(V.hands[0]), alive = !nat && V.hands.some(function (q) { return !q.gaveUp && E.total(vals(q.c)).t <= 21; });
    s.canSkip = !alive && !(nat && (V.up.v === 1 || V.up.v === 10)) && V.ins !== 'I';
    if (V.d.length < 2) s.ask = S.set.peek ? 'Tap the dealer’s hidden card' : 'Tap the dealer’s next card';
    else if (alive && (d.t < 17 || (d.t === 17 && d.soft && S.set.h17))) s.ask = 'Dealer has ' + (d.soft ? 'soft ' : '') + d.t + '. Tap the next card';
    else s.ready = true;
    return s;
  }
  function settle() {
    while (V.i < V.hands.length && V.hands[V.i].c.length > 1 && handOver(V.hands[V.i])) V.i++;
    if (V.i < V.hands.length) return;
    if (!V.skip && !liveState().ready) return;
    var d = E.total(vals(V.d)).t, dBJ = V.d.length === 2 && d === 21, net = 0, bet = S.live.bet;
    V.hands.forEach(function (h) {
      var t = E.total(vals(h.c)).t, b = h.dbl ? 2 : 1;
      h.net = h.gaveUp ? -0.5 : isNat(h) ? (dBJ ? 0 : S.set.bj) : t > 21 || dBJ ? -b : d > 21 || t > d ? b : t === d ? 0 : -b;
      h.res = h.gaveUp ? 'Surrendered' : t > 21 ? 'Bust' : h.net > 0 ? (isNat(h) ? 'Blackjack' : 'Won') : h.net < 0 ? 'Lost' : 'Push'; net += h.net;
    });
    if (V.ins === 'I') net += dBJ ? 1 : -0.5;
    V.res = { net: net * bet, bj: dBJ };
    S.live.rec.push({ t: Date.now(), n: net * bet, b: bet, y: V.hands.map(function (h) { return E.total(vals(h.c)).t; }).join(' and '), d: V.skip ? 0 : d });
    if (S.live.rec.length > 1000) S.live.rec.shift();
  }
  function see(i) { V.seen[i]++; }
  function nextHand() { if (!S.live.carry) { var b = blankLive(); V = b; } else newHand(V); }
  function liveCard(i) {
    if (V.seen[i] >= 4 * V.decks) return;
    keep(); sound('card');
    if (V.oth) { V.others++; see(i); saveLive(); render(); return; }
    if (V.res) nextHand();
    var c = mk(i, rnd(4)), s = liveState(); see(i);
    if (!V.up) { V.up = c; V.d = [c]; }
    else if (s.dealer) V.d.push(c);
    else s.h.c.push(c);
    settle(); saveLive(); render();
  }
  /* What you did at the table. Hits are entered by tapping the card you got. */
  function liveAct(a) {
    var s = liveState(); if (!s.al || s.al.indexOf(a) < 0) return;
    keep();
    if (a === 'S') s.h.done = true;
    if (a === 'R') s.h.done = s.h.gaveUp = true;
    if (a === 'D') s.h.dbl = true;
    if (a === 'P') { V.aces = s.c[0].v === 1; V.hands.splice(V.i, 1, { c: [s.c[0]] }, { c: [s.c[1]] }); }
    settle(); saveLive(); render();
  }
  function canDealerBJ(s) { return s.first && S.set.peek && (V.up.v === 1 || V.up.v === 10); }
  /* The dealer turned over blackjack before you played. A ten could be 10, J, Q or K: use whichever has most left. */
  function liveBJ() {
    var s = liveState(); if (!canDealerBJ(s)) return;
    var i = 0; if (V.up.v === 1) { i = 9; for (var j = 10; j < 13; j++) if (V.seen[j] < V.seen[i]) i = j; }
    if (V.seen[i] >= 4 * V.decks) return;
    keep(); see(i); V.d.push(mk(i, rnd(4))); V.hands[0].done = true; settle(); saveLive(); render();
  }
  function insLive() { var l = unseen(), n = leftN(); return l[10] / n > 1 / 3; }
  function liveWhy() {
    var s = liveState(); if (!s.best) return;
    var n = V.decks * 52 - leftN(), tens = Math.round(s.model.p[10] * 100), plain = s.best === s.base;
    sheet('<h2>Best move: ' + E.NAMES[s.best].toLowerCase() + '</h2><p class="dim">' + E.describe(s.key) + '</p>' +
      (plain ? '' : '<p class="note"><b>The cards seen change this one.</b> The chart says ' + E.NAMES[s.base].toLowerCase() + ', but ' + tens + '% of the cards left are tens (31% is normal), and that makes ' + E.NAMES[s.best].toLowerCase() + ' better.</p>') +
      '<p>' + E.explain(s.model, s.key, s.best, s.al) + '</p>' + evBars({ ev: s.ev, allowed: s.al, best: s.best }) + '<p class="small dim">Worked out from the ' + leftN() + ' cards not seen yet (' + n + ' seen).</p><button class="btn main wide" data-a="close">Close</button>');
  }
  function tally() {
    var r = S.live.rec, n = function (f) { return r.filter(f).length; };
    return { w: n(function (x) { return x.n > 0; }), l: n(function (x) { return x.n < 0; }), p: n(function (x) { return !x.n; }), net: r.reduce(function (a, x) { return a + x.n; }, 0) };
  }
  function plus(x) { return (x > 0 ? '+' : '') + money(x); }
  function liveRecord() {
    var t = tally(), r = S.live.rec, edge = leftN() > 25 ? liveEdge() : null, day = function (x) { var d = new Date(x), h = d.getHours(); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + (h % 12 || 12) + ':' + ('0' + d.getMinutes()).slice(-2) + (h < 12 ? ' am' : ' pm'); };
    sheet('<div class="row"><h2>Win and loss record</h2><b class="num tnet ' + (t.net < 0 ? 'neg' : '') + '">' + plus(t.net) + '</b></div><div class="row tl3"><div><b>' + t.w + '</b><span>Won</span></div><div><b>' + t.l + '</b><span>Lost</span></div><div><b>' + t.p + '</b><span>Tied</span></div></div>' +
      (r.length ? '<div class="recs">' + r.slice(-30).reverse().map(function (x) { return '<div class="row small"><span class="dim">' + day(x.t) + '</span><span>' + x.y + (x.d ? ' vs ' + x.d : '') + '</span><b class="num' + (x.n < 0 ? ' neg' : '') + '">' + plus(x.n) + '</b></div>'; }).join('') + '</div>' + (r.length > 30 ? '<p class="small dim">Showing the last 30 of ' + r.length + ' hands.</p>' : '') : '<p class="dim">Finish a hand and it’s recorded here.</p>') +
      '<h2>This shoe</h2><p>' + (V.decks * 52 - leftN()) + ' cards seen, ' + leftN() + ' left' + (V.others ? ', including ' + V.others + ' from other players' : '') + '.' + (edge === null ? '' : ' On the next hand, ' + (edge < 0 ? 'you’re ahead by about ' : 'the house is ahead by about ') + money(Math.abs(Math.round(edge * 1000) / 10)) + ' per $100 bet.') + '</p>' +
      '<div><p style="margin-bottom:6px">Remember cards from past hands</p><div class="seg"><button data-a="lcarry" data-v="1" class="' + (S.live.carry ? 'on' : '') + '">Until I restart</button><button data-a="lcarry" data-v="0" class="' + (S.live.carry ? '' : 'on') + '">This hand only</button></div></div><p class="small dim">Choose “This hand only” if your casino shuffles after every hand. Old cards would only mislead you there.</p>' +
      '<button class="btn wide" data-a="lshoe">Restart the shoe</button>' + (r.length ? '<button class="btn wide" data-a="lclear">Clear the record</button>' : '') + '<button class="btn main wide" data-a="close">Done</button>');
  }
  function renderLive() {
    if (V.decks !== S.set.decks) { V = blankLive(); past = []; saveLive(); }
    var s = liveState(), multi = V.hands.length > 1, low = innerHeight <= 660, cw = cardWidth(low ? 64 : 84), wide = Math.min(innerWidth, 560) - 16, over = s.over, t = tally(), n = leftN();
    var size = Math.max.apply(null, V.hands.map(function (h) { return h.c.length; }));
    var w = Math.floor(Math.min(cw * (multi ? 0.84 : 1), (wide / V.hands.length - 26) / (1 + (Math.max(2, size) - 1) * 0.48)));
    var dn = Math.max(1, V.d.length), dw = Math.floor(Math.min(cw, dn < 4 ? (wide - 130) / dn - 6 : (wide - 130) / (1 + (dn - 1) * 0.48)));
    var slot = function (on) { return '<div class="slot' + (on ? ' ask' : '') + '"></div>'; };
    var h = '<div class="bar"><div><span>' + (innerWidth < 350 ? 'Running' : 'Running count') + '</span><b class="num">' + signed(liveRC()) + '</b></div><div><span>True count</span><b class="num">' + signed(liveTC()) + '</b></div><div><span>Decks left</span><b class="num">' + (n / 52).toFixed(1) + '</b></div><button class="icon" data-a="settings" data-v="table" aria-label="Table rules">' + ICON.gear + '</button></div>' +
      '<div class="table live' + (over ? V.res.net > 0 ? ' tw' : V.res.net < 0 ? ' tl' : '' : '') + '" style="--cw:' + cw + 'px"><button class="cbtn lrec num" data-a="lrec" aria-label="Win and loss record"><b class="' + (t.net < 0 ? 'neg' : '') + '">' + plus(t.net) + '</b><span>' + t.w + '-' + t.l + (t.p ? '-' + t.p : '') + '</span></button>' +
      '<button class="cbtn' + (V.oth ? ' on' : '') + '" data-a="loth" aria-pressed="' + V.oth + '" aria-label="Enter other players’ cards"><b>' + (V.others || '+') + '</b><span>Others</span></button>' +
      '<div class="seat"><div class="tot">Dealer ' + (V.d.length > 1 ? totText(V.d) : '') + '</div><div class="cards' + (dn < 4 ? ' few' : '') + '" style="--cw:' + dw + 'px">' + V.d.map(function (c) { return cardHtml(c); }).join('') + (!V.up || (s.dealer && s.ask && dn < 3) ? slot(!V.oth) : '') + '</div></div><div class="mid' + (over ? ' done' + (V.res.net > 0 ? ' won' : '') : '') + '" aria-live="polite">';
    if (V.oth) h += 'Tap other players’ cards<span class="small dim">They only count toward the shoe. Tap Others when done.</span>';
    else if (over) h += (V.res.net > 0 ? 'You win ' + money(V.res.net) : V.res.net < 0 ? 'You lose ' + money(-V.res.net) : 'Push, no money lost') + '<span class="small dim">' + (V.res.bj ? 'Dealer has blackjack. ' : '') + 'Recorded</span>';
    else if (n < 26 && !V.up) h += 'Few cards left<span class="small dim">Restart the shoe when the dealer shuffles.</span>';
    else if (s.best) {
      h += '<button class="rec a' + s.best + '" data-a="lwhy"><span>Best move</span><b>' + E.NAMES[s.best] + '</b><u>Why?</u></button><span class="small dim">' + (s.best !== s.base ? '<b class="chg">Changed by the count.</b> ' : '') +
        (s.alt ? 'If you can’t, ' + E.NAMES[s.alt].toLowerCase() + '.' : s.best === 'H' ? 'Then tap the card you get.' : '') + (V.up.v === 1 && s.first ? V.ins ? '' : insLive() ? ' Insurance: yes.' : ' Insurance: no.' : '') + '</span>';
      if (s.first && (canDealerBJ(s) || (V.up.v === 1 && insLive()))) h += '<span class="lnk">' + (canDealerBJ(s) ? '<button data-a="lbj">Dealer has blackjack</button>' : '') + (V.up.v === 1 && insLive() ? '<button data-a="lins">' + (V.ins ? '✓ Insured' : 'I took insurance') + '</button>' : '') + '</span>';
    } else h += s.ask + (!V.up ? '<span class="lbet small"><button data-a="lbet" data-v="-1" aria-label="Lower bet">−</button><b class="num">Bet ' + money(S.live.bet) + '</b><button data-a="lbet" data-v="1" aria-label="Raise bet">+</button></span>' : '');
    h += '</div><div class="hands' + (multi ? ' multi' : '') + (over ? ' over' : '') + '" style="' + (multi ? 'gap:4px;' : '') + '--cw:' + w + 'px">' + V.hands.map(function (x, i) {
      var few = !multi && x.c.length < 4, blanks = '';
      for (var k = x.c.length; k < (multi ? 1 : 2); k++) blanks += slot(V.up && !V.oth && k === x.c.length);
      return '<div class="hand seat' + (multi && i === V.i ? ' active' : '') + '"><div class="cards' + (few ? ' few' : '') + '">' + x.c.map(function (c) { return cardHtml(c); }).join('') + blanks + '</div><div class="tot" style="margin-top:6px">' + (x.c.length ? totText(x.c) : 'Your cards') + (x.res && multi ? ' <span class="small">' + x.res + '</span>' : x.dbl && !over ? ' <span class="small">doubled</span>' : '') + '</div></div>';
    }).join('') + '</div></div><div class="acts" style="min-height:0"><div class="keys">' + RANKS.map(function (x, i) { return '<button data-a="card" data-v="' + i + '"' + (V.seen[i] >= 4 * V.decks && !(over && !S.live.carry) ? ' disabled' : '') + '>' + x + '</button>'; }).join('') +
      '<button class="undo" data-a="lundo" aria-label="Undo"' + (past.length ? '' : ' disabled') + '>' + svg('<path d="M9 7L4 12l5 5"/><path d="M4 12h10a5 5 0 0 1 0 10" transform="translate(0 -3)"/>') + '</button></div><div class="g lacts">';
    if (V.oth) h += '<button class="btn main" data-a="loth">Done with other cards</button>';
    else if (s.al) h += ['S', 'D', 'P'].concat(S.set.surrender ? 'R' : []).map(function (a) { return '<button class="btn l' + a + (a === s.best ? ' top' : '') + '" data-a="lact" data-v="' + a + '"' + (s.al.indexOf(a) < 0 ? ' disabled' : '') + '>' + E.NAMES[a] + '</button>'; }).join('');
    else if (over) h += '<button class="btn" data-a="lshoe">Restart shoe</button><button class="btn main" data-a="lnew">Next hand</button>';
    else if (s.canSkip) h += '<button class="btn main" data-a="lskip">Skip the dealer’s cards</button>';
    else h += '<button class="btn" data-a="lshoe"' + (n === V.decks * 52 ? ' disabled' : '') + '>Restart shoe</button>';
    $('screen').innerHTML = h + '</div></div>';
  }

  /* ---------- chart ---------- */
  var chartMode = 'plan';
  function renderChart() {
    var name = function (k, n) { return k === 'H' ? (n === 17 ? '17+' : n === 8 ? '≤8' : n) : k === 'S' ? 'A,' + (n - 11) : n === 1 ? 'A,A' : n + ',' + n; };
    var h = '<div class="page"><h1>Strategy chart</h1><div class="seg"><button data-a="cmode" data-v="plan" class="' + (chartMode === 'plan' ? 'on' : '') + '">Right play</button><button data-a="cmode" data-v="me" class="' + (chartMode === 'me' ? 'on' : '') + '">My progress</button></div><div class="key">' +
      (chartMode === 'plan' ? [['aH', 'Hit'], ['aS', 'Stand'], ['aD', 'Double'], ['aP', 'Split']].concat(S.set.surrender ? [['aR', 'Surrender']] : []) : [['m0', 'Not seen'], ['mb', 'Last one wrong'], ['m1', 'One right'], ['m2', 'Mastered']]).map(function (x) { return '<span><i class="' + x[0] + '"></i>' + x[1] + '</span>'; }).join('') + '</div>';
    [['H', 'Hard totals'], ['S', 'Soft hands'], ['P', 'Pairs']].forEach(function (sec) {
      h += '<h2>' + sec[1] + '</h2><div class="chart"><span></span>' + E.UPS.map(function (u) { return '<span class="dim">' + (u === 1 ? 'A' : u) + '</span>'; }).join('') +
        E.ROWS[sec[0]].map(function (n) {
          return '<span class="num">' + name(sec[0], n) + '</span>' + E.UPS.map(function (u) {
            var k = sec[0] + n + '-' + u, c = S.cells[k], b = E.bestOf(model.table[k], cellAllowed(k));
            var cls = chartMode === 'plan' ? 'a' + b : !c || !c.n ? 'm0' : c.run === 0 ? 'mb' : c.run === 1 ? 'm1' : 'm2';
            var tx = chartMode === 'plan' ? b : !c || !c.n ? '' : c.run === 0 ? '✗' : c.run === 1 ? '1' : '✓';
            return '<button class="' + cls + '" data-a="cell" data-v="' + k + '" aria-label="' + E.describe(k) + '">' + tx + '</button>';
          }).join('');
        }).join('') + '</div>';
    });
    $('screen').innerHTML = h + '<p class="small dim">Dealer’s card across the top. Tap any square for the reason. ' + rulesText() + '. If you can’t double, hit; on soft 18 and 19, stand.</p></div>';
  }
  function cellSheet(k) {
    var al = cellAllowed(k), b = E.bestOf(model.table[k], al), c = S.cells[k];
    sheet('<h2>' + E.describe(k) + ': ' + E.NAMES[b].toLowerCase() + '</h2><p>' + E.explain(model, k, b, al) + '</p>' + evBars({ ev: model.table[k], allowed: al, best: b }) +
      '<p class="dim">' + (c && c.n ? 'You’ve got this right ' + c.ok + ' of ' + c.n + (c.n === 1 ? ' time.' : ' times.') : 'You haven’t faced this one yet.') + '</p><button class="btn main wide" data-a="close">Close</button>');
  }

  /* ---------- report ---------- */
  function goals() {
    var pl = S.log.filter(function (x) { return x.f === 'play'; }).slice(-100);
    var pct = function (k) { var v = share(k); return [v >= 0.8, Math.round(v * 100) + '% mastered, goal 80%']; };
    var a = avg(pl), adv = LESSONS.filter(function (l, i) { return l.ask && S.lessons[i]; }).length;
    return [['Know your hard totals'].concat(pct('H')), ['Know your soft hands'].concat(pct('S')), ['Know your pairs'].concat(pct('P')),
      ['Play 100 decisions at an A', pl.length >= 100 && a >= 93, pl.length < 100 ? pl.length + ' of 100 decisions at the table' : 'Last 100 graded ' + E.letter(a)],
      ['Pass the final exam with an A', S.exam !== null && S.exam >= 93, S.exam === null ? 'Not taken yet' : 'Best so far ' + E.letter(S.exam)],
      ['Pass the readiness check', !!S.ready && S.ready.score >= READY.pass, S.ready ? 'Latest table graded ' + E.letter(S.ready.score) : '200 hands with no hints, goal A'],
      ['Finish the advanced lessons', adv === LESSONS.length - BASIC, adv + ' of ' + (LESSONS.length - BASIC) + ' done'],
      ['Count a full deck at fast speed', S.fullDeck, S.fullDeck ? 'Done' : 'Finish with the exact count'],
      ['Convert to true count', S.tcBest >= 9, 'Best ' + S.tcBest + ' of 10, goal 9']];
  }
  /* Average decision score for each day played, most recent 14. */
  var picked = null, tableView = false;
  function trend() {
    var ks = Object.keys(S.days).filter(function (k) { return S.days[k].n; }).sort().slice(-14), run = streak();
    var head = '<div><div class="row"><h2>Grade by day</h2><span class="small dim num">' + (run ? run + '-day practice streak' : '') + '</span></div>';
    if (ks.length < 2) return head + '<p class="dim" style="margin-top:6px">' + (ks.length ? 'Come back tomorrow and your trend starts here.' : 'Your daily grades will show up here.') + '</p></div>';
    var name = function (k) { var p = k.split('-'); return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][p[1] - 1] + ' ' + +p[2]; };
    var pts = ks.map(function (k, i) { var v = S.days[k].sum / S.days[k].n; return { k: k, v: v, x: 30 + i * 294 / (ks.length - 1), y: 128 - Math.max(0, v - 50) / 50 * 112 }; });
    var sel = pts[picked !== null && picked < pts.length ? picked : pts.length - 1];
    var body = tableView ? '<table class="days">' + pts.slice().reverse().map(function (p) { return '<tr><td>' + name(p.k) + '</td><td class="num">' + S.days[p.k].n + ' decisions</td><td>' + E.letter(p.v) + '</td></tr>'; }).join('') + '</table>' :
      '<p class="small dim num" style="margin-top:6px">' + name(sel.k) + ': <b style="color:var(--text)">' + E.letter(sel.v) + '</b>, ' + S.days[sel.k].n + ' decisions</p><svg class="trend" viewBox="0 0 340 152" role="img" aria-label="Grade by day, latest ' + E.letter(pts[pts.length - 1].v) + '">' +
      [[95, 'A'], [85, 'B'], [75, 'C'], [60, 'D']].map(function (g) { var y = 128 - (g[0] - 50) / 50 * 112; return '<path class="gr" d="M30 ' + y + 'H334"/><text x="4" y="' + (y + 4) + '">' + g[1] + '</text>'; }).join('') +
      '<path class="cr" d="M' + sel.x + ' 10V128"/><path class="ln" d="M' + pts.map(function (p) { return p.x + ' ' + p.y; }).join('L') + '"/><circle cx="' + sel.x + '" cy="' + sel.y + '" r="5"/>' +
      '<text x="30" y="148">' + name(pts[0].k) + '</text><text x="334" y="148" text-anchor="end">' + name(pts[pts.length - 1].k) + '</text>' +
      pts.map(function (p, i) { var w = 294 / (pts.length - 1); return '<rect data-a="day" data-v="' + i + '" x="' + (p.x - w / 2) + '" y="0" width="' + w + '" height="136"/>'; }).join('') + '</svg>';
    return head + body + '<button class="small dim" style="min-height:44px" data-a="days">' + (tableView ? 'Show graph' : 'Show as table') + '</button></div>';
  }
  function ring(n, of) {
    var c = 2 * Math.PI * 24;
    return '<svg class="ring" viewBox="0 0 60 60" role="img" aria-label="' + n + ' of ' + of + ' goals done"><circle cx="30" cy="30" r="24"/>' + (n ? '<circle class="p" cx="30" cy="30" r="24" stroke-dasharray="' + (c * n / of) + ' ' + c + '" transform="rotate(-90 30 30)"/>' : '') + '<text x="30" y="35">' + n + '/' + of + '</text></svg>';
  }
  function renderReport() {
    var g = goals(), done = g.filter(function (x) { return x[1]; }).length, last = S.log;
    var rank = ['Beginner', 'Apprentice', 'Regular', 'Sharp', 'Expert', 'Pro', 'Specialist', 'Veteran', 'Counter', 'Master'][done];
    var cat = function (name, f) { var l = last.filter(f); return '<tr><td>' + name + '</td><td class="num">' + (l.length ? bar(Math.round(l.filter(function (x) { return x.s === 100; }).length / l.length * 100)) : 'No hands yet') + '</td><td class="g' + gradeText(l).charAt(0) + '">' + gradeText(l) + '</td></tr>'; };
    function bar(p) { return '<span class="pb"><i style="width:' + p + '%"></i></span>' + p + '% right'; }
    var kind = function (c) { return function (x) { return x.k[0] === c && /-/.test(x.k); }; };
    var leaks = Object.keys(S.cells).filter(function (k) { return k !== 'INS' && S.cells[k].run < 2 && S.cells[k].loss > 0; }).sort(function (a, b) { return S.cells[b].loss - S.cells[a].loss; }).slice(0, 4);
    var cost = S.wagered ? S.lost / S.wagered * 100 : 0;
    $('screen').innerHTML = '<div class="page"><div class="row"><h1>Report card</h1><button class="icon" data-a="settings" aria-label="Settings">' + ICON.gear + '</button></div>' +
      '<div class="report"><div class="row">' + ring(done, g.length) + '<div style="flex:1"><h2>' + rank + '</h2><p class="dim num">' + S.decisions + (S.decisions === 1 ? ' decision<br>' : ' decisions<br>') + (S.decisions ? Math.round(S.right / S.decisions * 100) + '% right' : 'none graded yet') + (S.helped ? '<br>' + S.helped + ' with help' : '') + '</p></div>' + mark(gradeText(last)) + '</div><table>' +
      cat('Hard totals', kind('H')) + cat('Soft hands', kind('S')) + cat('Pairs', kind('P')) + cat('Insurance', function (x) { return x.k === 'INS'; }) + cat('Counting', function (x) { return x.k === 'CNT'; }) + cat('Bet sizing', function (x) { return x.k === 'BET'; }) + '</table></div>' +
      trend() + (S.hands ? '<div><h2>What mistakes cost you</h2><p style="margin-top:6px">Over ' + S.hands + (S.hands === 1 ? ' hand' : ' hands') + ', wrong plays cost about <b class="num">$' + cost.toFixed(2) + ' per $100 bet</b>. With perfect play under these rules the house still keeps about $' + (model.edge * 100).toFixed(2) + '.</p></div>' : '') +
      (leaks.length ? '<div><h2>Fix these first</h2>' + leaks.map(function (k) { return '<button class="log" style="border-color:var(--line)" data-a="cell" data-v="' + k + '"><span>' + E.describe(k) + '</span><span class="dim small" style="flex:none">missed ' + (S.cells[k].n - S.cells[k].ok) + ' of ' + S.cells[k].n + '</span></button>'; }).join('') + '<button class="btn main wide" data-a="fix">Drill my weak spots</button></div>' : '') +
      '<div><h2 style="margin-bottom:10px">Path to Master</h2>' + g.map(function (x, i) { return '<div class="goal' + (x[1] ? ' done' : '') + '"><span class="n">' + (x[1] ? '✓' : i + 1) + '</span><div>' + x[0] + '<div class="small dim">' + x[2] + '</div></div></div>'; }).join('') + '</div></div>';
  }

  /* ---------- settings ---------- */
  function midHand() { return busy || ['deal', 'ins', 'wait', 'play', 'dealer'].indexOf(G.phase) >= 0 || D.on; }
  function settingsSheet() {
    var live = midHand();
    var opt = function (label, key, opts, off) {
      return '<div><p style="margin-bottom:6px">' + label + '</p><div class="seg">' + opts.map(function (o) { return '<button data-a="set" data-k="' + key + '" data-v=\'' + JSON.stringify(o[0]) + '\' class="' + (S.set[key] === o[0] ? 'on' : '') + '"' + (off ? ' disabled' : '') + '>' + o[1] + '</button>'; }).join('') + '</div></div>';
    };
    return '<h2>Settings</h2>' + opt('Coach', 'coach', [['guide', 'Guide me'], ['help', 'When needed'], ['quiet', 'Quiet']]) + '<p class="small dim">' + { guide: 'Hints before each decision, until you know the hand.', help: 'Hints on hands you’ve missed before, or when you tap Coach.', quiet: 'No hints and no grades until the hand is over.' }[S.set.coach] + '</p>' + opt('Sound', 'sound', [[true, 'On'], [false, 'Off']]) +
      opt('Computer players', 'bots', [0, 1, 2, 3, 4].map(function (n) { return [n, n ? '' + n : 'None']; }), live) +
      (S.set.online ? '' : opt('Card counting at the table', 'count', [[false, 'Off'], [true, 'On']], live) + '<p class="small dim">When on, your bet sizes are graded against the count, you’re quizzed on it every five hands, and count-based plays are accepted as correct.</p>' +
      (S.set.count ? opt('Betting unit', 'unit', [[5, '$5'], [10, '$10'], [25, '$25']], live) : '')) +
      '<h2 id="table" style="padding-top:8px">Table</h2>' + opt('Which table', 'online', [[false, 'Practice'], [true, 'Online casino']], live) +
      (S.set.online ? '<p class="small dim">Pick the closest start, then match the rules to your casino’s own rules page. This is for practice beforehand: most online casinos ban software that helps while you play for real money.</p><div>' + PRESETS.map(function (p, i) {
        return '<button class="pre' + (JSON.stringify(rulesOf(p[2])) === sig() ? ' on' : '') + '" data-a="preset" data-v="' + i + '"' + (live ? ' disabled' : '') + '><b>' + p[0] + '</b><span class="small">' + p[1] + '</span></button>';
      }).join('') + '</div>' : '<p class="small dim">The chart, coach and grades follow these rules.</p>') +
      opt('Decks', 'decks', [[1, '1'], [2, '2'], [6, '6'], [8, '8']], live) + opt('Blackjack pays', 'bj', [[1.5, '3 to 2'], [1.2, '6 to 5']], live) +
      opt('Dealer on soft 17', 'h17', [[true, 'Hits'], [false, 'Stands']], live) + opt('Double after split', 'das', [[true, 'Allowed'], [false, 'Not allowed']], live) + opt('Surrender', 'surrender', [[true, 'Allowed'], [false, 'Not allowed']], live || !S.set.peek) +
      (S.set.online ? opt('You can double on', 'dbl', [['any', 'Any two cards'], ['9-11', '9 to 11 only']], live) + opt('Dealer’s hole card', 'peek', [[true, 'Yes'], [false, 'No']], live) +
        '<p class="small dim">Choose No if the dealer takes only one card until you’ve finished, and a dealer blackjack takes your doubled and split bets too.</p>' + opt('Shuffle', 'cont', [[true, 'Every hand'], [false, 'Partway through']], live) : '') +
      (S.set.bj === 1.2 ? '<p class="note">6 to 5 costs you about $1.40 more per $100 bet. Look for a table that pays 3 to 2.</p>' : '') +
      '<p class="small dim">House edge with perfect play: ' + (model.edge * 100).toFixed(2) + '%' + (model.edge < 0 ? ', in your favor' : ', or about ' + money(Math.round(model.edge * 10000) / 10) + ' over 100 hands at $10') + '</p>' +
      (live ? '<p class="small dim">Finish this hand or drill to change the players or the table.</p>' : '') +
      '<button class="btn wide" data-a="help">How grading works</button>' + (live ? '' : '<button class="btn wide" data-a="reset">Reset all progress</button>') + '<button class="btn main wide" data-a="close">Done</button>';
  }
  function helpHtml(first) {
    var r = function (g, t) { return '<div class="log" style="cursor:default"><b class="' + (g === 'A+' ? 'ok' : g === 'B' ? 'mid2' : '') + '">' + g + '</b><span>' + t + '</span></div>'; };
    return '<h2>' + (first ? 'Welcome to the table' : 'How grading works') + '</h2><p>Each decision is compared with the mathematically best play. Mistakes are graded by what they cost on average, not by whether you won the hand.</p><div>' +
      r('A+', 'The best play') + r('B', 'Close call, costs under $2 per $100') + r('C', 'Costs $2 to $6') + r('D', 'Costs $6 to $15') + r('F', 'Costs more than $15') + '</div><p>Hands the coach helps you with are marked ✓ and don’t count toward your grade. Tap Coach at the table for a hint, a rule, then the answer.</p>' +
      (first ? '<p>New to strategy? Start with the lessons in Learn, then come back and play. Chips are pretend and always free.</p>' : '') + '<button class="btn main wide" data-a="close">' + (first ? 'Start playing' : 'Close') + '</button>';
  }

  /* ---------- navigation and input ---------- */
  var tab = 'play', TABS = [['play', 'Play'], ['live', 'Live'], ['drill', 'Learn'], ['count', 'Count'], ['chart', 'Chart'], ['report', 'Report']];
  function render() {
    ({ play: renderPlay, live: renderLive, drill: renderDrill, count: renderCount, chart: renderChart, report: renderReport })[tab]();
    $('nav').innerHTML = TABS.map(function (t) { return '<button data-a="tab" data-v="' + t[0] + '" class="' + (tab === t[0] ? 'on' : '') + '"' + (tab === t[0] ? ' aria-current="page"' : '') + '>' + ICON[t[0]] + t[1] + '</button>'; }).join('');
  }
  function go(t) {
    if (tab === 'count' && t !== 'count') { runId++; C.mode = 'menu'; }
    if (tab === 'drill' && t !== 'drill') { L = null; if (D.secs && D.on) D.on = false; }
    tab = t; render(); $('screen').scrollTop = 0;
    if (t === 'live' && S.liveSeen !== 2) {
      S.liveSeen = 2; save();
      sheet('<h2>Before you use this tab</h2><p>Tap every card you see: the dealer’s, yours, and other players’ with the Others button. The app remembers them, and the best move follows the cards that are left. Tap Restart shoe when the dealer shuffles.</p><p><b>Many computer-dealt games shuffle after every hand.</b> Counting does nothing there. Tap your score at the top left and choose “This hand only”.</p><p><b>Check your casino’s terms.</b> Some online casinos don’t allow help like this during real-money hands and can close your account. Don’t use it at a table in a real casino: devices are generally banned there, and in some places it’s a crime.</p><p>Best play lowers the house edge. It doesn’t remove it.</p><button class="btn wide" data-a="settings" data-v="online">Set my casino’s rules</button><button class="btn main wide" data-a="close">Got it</button>');
    }
  }
  var DO = {
    tab: go, act: act, deal: deal, answer: answer,
    ins: function (v) { insurance(v === '1'); },
    chip: function (v) { sound('chip'); S.bet = Math.min(S.bet + +v, Math.floor(S.bank / 5) * 5); save(); render(); },
    clear: function () { S.bet = 0; render(); },
    bet: function () { G = { phase: 'bet', dealer: [], hands: [], bots: [], log: [] }; render(); },
    refill: function () { S.bank = START; S.bet = S.set.unit; save(); render(); },
    review: function () { sheet('<h2>This hand</h2><p class="dim">Tap a decision to see the reasoning.</p>' + logList(G.log) + '<button class="btn main wide" data-a="close">Close</button>'); },
    log: function (v) { sheet(paper(logs[+v], '<button class="btn main wide" data-a="close">Close</button>')); },
    peek: function () { sheet('<h2>Running count ' + signed(rc) + '</h2><p>True count ' + signed(tc()) + ', with ' + (shoe.length ? shoe.length / 52 : S.set.decks).toFixed(1) + ' decks left.</p><p class="dim">Suggested bet: ' + money(E.gradeBet(5, S.set.unit, tc(), Math.max(5, S.bank)).best) + '. Bet one ' + money(S.set.unit) + ' unit up to a true count of +1, then one unit per point, up to 8.</p><button class="btn main wide" data-a="close">Close</button>'); },
    settings: function (v) { if (v === 'online') { v = 'table'; if (!midHand()) { setOnline(true); render(); } } sheet(settingsSheet()); if (v) $('sheet').scrollTop = $(v).offsetTop - 16; },
    hint: hint, ready: startReady,
    card: function (v) { liveCard(+v); }, lact: liveAct, lwhy: liveWhy, lbj: liveBJ, lrec: liveRecord,
    lins: function () { keep(); V.ins = V.ins ? null : 'I'; saveLive(); render(); },
    loth: function () { V.oth = !V.oth; saveLive(); render(); },
    lbet: function (v) { var i = BETS.indexOf(S.live.bet); S.live.bet = BETS[Math.max(0, Math.min(BETS.length - 1, (i < 0 ? 4 : i) + +v))]; save(); render(); },
    lnew: function () { keep(); nextHand(); saveLive(); render(); },
    lskip: function () { keep(); V.skip = true; settle(); saveLive(); render(); },
    lshoe: function () { if (closer) closeSheet(); keep(); V = blankLive(); saveLive(); render(); },
    lcarry: function (v) { S.live.carry = v === '1'; save(); liveRecord(); },
    lclear: function (v, el) { if (!el.dataset.sure) { el.dataset.sure = 1; el.textContent = 'Tap again to clear every result'; return; } S.live.rec = []; past = []; saveLive(); liveRecord(); render(); },
    lundo: function () { if (past.length) { var o = JSON.parse(past.pop()); V = o[0]; S.live.rec.length = Math.min(S.live.rec.length, o[1]); saveLive(); } render(); },
    preset: function (v) { useRules(PRESETS[v][2]); DO.redraw(); },
    redraw: function () { var y = $('sheet').scrollTop; $('sheet').innerHTML = settingsSheet(); $('sheet').scrollTop = y; render(); },
    set: function (v, el) {
      var k = el.getAttribute('data-k'), o = {}; o[k] = JSON.parse(v);
      if (k === 'online') {
        setOnline(o.online);
      } else if (RULES.indexOf(k) >= 0) useRules(o);
      else { S.set[k] = o[k]; save(); if (needShuffle()) newShoe(); }
      if (k === 'coach') K = null;
      if (k === 'sound') sound('right');
      DO.redraw();
    },
    help: function () { sheet(helpHtml()); },
    reset: function (v, el) {
      if (el.dataset.sure) { S = fresh(); S.intro = true; S.live = { bet: 10, carry: true, rec: [], v: null }; V = blankLive(); past = []; save(); rebuild(); D = { on: false, focus: 'smart', len: 20 }; shoe = []; rc = 0; closeSheet(); DO.bet(); }
      else { el.dataset.sure = 1; el.textContent = 'Tap again to erase everything'; el.style.color = 'var(--pen)'; }
    },
    close: closeSheet,
    focus: function (v) { D.focus = v; render(); },
    start: function () { begin('drill'); },
    exam: function () { begin('exam', examCells()); },
    lesson: function (v) { D.on = false; L = { i: +v, p: 0 }; render(); $('screen').scrollTop = 0; },
    page: function () { if (L.p + 1 < LESSONS[L.i].pages.length) { L.p++; render(); } else if (LESSONS[L.i].ask) { L.q = 0; L.right = 0; L.picked = null; render(); } else { var i = L.i; L = null; begin('lesson', LESSONS[i].quiz, i); } },
    pick: function (v) {
      if (L.picked !== null) return;
      L.picked = +v; if (L.picked === LESSONS[L.i].ask[L.q].a) { L.right++; sound('right'); } else buzz(40);
      render(); $('screen').scrollTop = $('screen').scrollHeight; // small phones: bring the reason into view
    },
    nextAsk: function () {
      L.q++; L.picked = null; L.cards = null;
      if (L.q >= LESSONS[L.i].ask.length) { today().drill = true; if (L.right >= L.q - 1) S.lessons[L.i] = true; save(); }
      render(); $('screen').scrollTop = 0;
    },
    leave: function () { L = null; render(); },
    day: function (v) { picked = +v; render(); }, days: function () { tableView = !tableView; render(); },
    fix: function () { if (closer) closeSheet(); D.focus = 'smart'; tab = 'drill'; DO.start(); },
    quit: function () { D.on = false; render(); if (D.mode === 'ready') $('screen').scrollTop = 0; },
    step: function (v) { guess += +v; $('guess').textContent = signed(guess); },
    speed: function (v) { C.speed = +v; render(); }, ncards: function (v) { C.n = +v; render(); },
    startCount: startCount, startTC: startTC, cmenu: function () { runId++; C.mode = 'menu'; render(); },
    checkCount: function () {
      logCount(countGrade(guess - C.real));
      if (guess === C.real && C.n > 50 && C.speed <= 450) { S.fullDeck = true; save(); }
      C.mode = 'done'; render(); $('screen').scrollTop = 0;
    },
    tcpick: function (v) { pickTC(+v); },
    cmode: function (v) { chartMode = v; render(); }, cell: cellSheet
  };
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-a]');
    // "Change bet" sits where "Stand" was: ignore a late tap so the result isn't skipped.
    if (b && e.isTrusted && tab === 'play' && !closer && G.phase === 'over' && Date.now() - G.endedAt < 600 && b.closest('.acts')) return;
    if (b && !b.disabled) DO[b.getAttribute('data-a')](b.getAttribute('data-v'), b);
    else if (e.target.id === 'scrim') closeSheet();
  });
  addEventListener('resize', function () { if (tab === 'play' || tab === 'live') render(); });
  window.onBack = function () {
    if (closer) { closeSheet(); return true; }
    if (tab === 'drill' && L) { DO.leave(); return true; }
    if (tab === 'drill' && D.on) { DO.quit(); return true; }
    if (tab === 'count' && C.mode !== 'menu') { DO.cmenu(); return true; }
    if (tab !== 'play') { go('play'); return true; }
    return false;
  };
  newShoe(); render();
  if (!S.intro) { S.intro = true; save(); sheet(helpHtml(true)); }

  // Lets the browser test stack the shoe and read state.
  window.__game = { get L() { return L; }, LESSONS: LESSONS, get S() { return S; }, get G() { return G; }, get rc() { return rc; }, get shoe() { return shoe; }, get busy() { return busy; }, get D() { return D; }, get C() { return C; }, get model() { return model; }, get V() { return V; }, coach: coachNow, late: function () { D.ends = 0; }, rcSet: function (n) { rc = n; },
    stack: function (names) { if (shoe.length < 100) newShoe(); names.slice().reverse().forEach(function (r) { shoe.push(mk(RANKS.indexOf(r), rnd(4))); }); } };
})();
