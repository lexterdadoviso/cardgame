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
    return { bank: START, bet: 25, set: { h17: true, surrender: true, feedback: 'now', count: false }, cells: {}, log: [],
      hands: 0, decisions: 0, right: 0, lost: 0, wagered: 0, fullDeck: false, tcBest: 0, intro: false };
  }
  var S = fresh();
  try {
    var old = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (old) { for (var k in old) S[k] = old[k]; S.set = Object.assign(fresh().set, old.set); }
  } catch (e) { /* unreadable save: start clean */ }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* storage full or blocked */ } }
  var model;
  function rebuild() { model = E.build({ h17: S.set.h17, surrender: S.set.surrender }); }
  rebuild();

  function record(g, from) {
    S.decisions++; if (g.ok) S.right++;
    S.log.push({ k: g.key, s: g.score, f: from }); if (S.log.length > 600) S.log.shift();
    if (from === 'play') S.lost += g.loss * (g.stake || 0);
    var c = S.cells[g.key] || (S.cells[g.key] = { n: 0, ok: 0, run: 0, loss: 0 });
    c.n++; c.loss += g.loss;
    if (g.ok) { c.ok++; c.run++; } else c.run = 0;
    save();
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
    gear: svg('<path d="M4 7h9M18 7h2M4 17h2M11 17h9"/><circle cx="15.500" cy="7" r="2.500"/><circle cx="8.500" cy="17" r="2.500"/>')
  };
  function mark(letter) {
    return '<div class="mark' + (/^A/.test(letter) ? ' ok' : '') + '">' + letter +
      '<svg viewBox="0 0 72 66" aria-hidden="true"><path d="M50 7C30 1 5 12 5 35s22 28 38 25 27-18 23-34S44 3 24 10"/></svg></div>';
  }
  function cardHtml(c, hidden) {
    var cls = c.fresh ? ' in' : ''; c.fresh = false;
    if (hidden) return '<div class="card back' + cls + '" role="img" aria-label="Face-down card"></div>';
    var red = c.s === '♥' || c.s === '♦';
    return '<div class="card' + (red ? ' red' : '') + cls + '" role="img" aria-label="' + c.r + c.s + '"><i>' + c.r + '<small>' + c.s + '\uFE0E</small></i><u>' + c.s + '\uFE0E</u></div>';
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
  function stamp(letter) {
    $('stamp').innerHTML = mark(letter); $('stamp').className = 'show';
    clearTimeout(stampT); stampT = setTimeout(function () { $('stamp').className = ''; }, 650);
  }
  function buzz(ms) { if (navigator.vibrate) navigator.vibrate(ms); }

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
  function paper(g, btn) {
    if (g.key === 'INS') return '<div class="row"><div><h2>' + (g.ok ? 'Right call on insurance' : 'The play was ' + (g.best === 'N' ? 'no insurance' : 'insurance')) + '</h2><p class="dim">Dealer showing an ace</p></div>' + mark(g.grade) + '</div><p>' + g.why + '</p>' + btn;
    var head = g.ok ? E.NAMES[g.chosen] + ' was right' : 'The play was ' + E.NAMES[g.best].toLowerCase();
    var act = g.viaIndex ? 'You used the count: ' + E.NAMES[g.chosen].toLowerCase() + ' beats the basic play here.' : E.explain(model, g.key, g.best, g.allowed);
    return '<div class="row"><div><h2>' + head + '</h2><p class="dim">' + E.describe(g.key) + (g.ok ? '' : '. You chose ' + E.NAMES[g.chosen].toLowerCase() + '.') + '</p></div>' + mark(g.grade) + '</div>' +
      '<p>' + act + '</p>' + evBars(g) + (g.ok ? '' : '<p>That choice costs about <b>' + (g.loss < 0.005 ? 'under $1' : money(Math.max(1, Math.round(g.loss * 100)))) + ' per $100 bet</b> on average, whatever happens this time.</p>') + indexNote(g) + btn;
  }
  var CONT = '<button class="btn main wide" data-a="close">Continue</button>';
  var logs = [];
  function logList(list) {
    logs = list;
    return '<div>' + list.map(function (g, i) {
      return '<button class="log" data-a="log" data-v="' + i + '"><b class="' + (g.ok ? 'ok' : '') + '">' + g.grade + '</b><span>' +
        (g.key === 'INS' ? 'Insurance: ' + (g.chosen === 'I' ? 'took it' : 'declined') : E.describe(g.key) + ': ' + E.NAMES[g.chosen].toLowerCase()) +
        (g.ok || g.key === 'INS' ? '' : '<br><span class="small dim">Best: ' + E.NAMES[g.best].toLowerCase() + '</span>') + '</span></button>';
    }).join('') + '</div>';
  }

  /* ---------- play ---------- */
  var G = { phase: 'bet', dealer: [], hands: [], active: 0, hole: true, log: [], msg: '' };
  var shoe = [], rc = 0, sinceQuiz = 0, busy = false;
  var tc = function () { return Math.floor(rc / Math.max(0.5, shoe.length / 52)); };
  function draw(unseen) { var c = shoe.pop(); if (!unseen) rc += E.hilo(c.v); return c; }
  function up() { return G.dealer[0].v; }

  function allowedNow() {
    var h = G.hands[G.active], a = ['H', 'S'];
    if (h.cards.length === 2) {
      if (S.bank >= h.bet) {
        a.push('D');
        if (h.cards[0].v === h.cards[1].v && G.hands.length < 4) a.push('P');
      }
      if (S.set.surrender && G.hands.length === 1) a.push('R');
    }
    return a;
  }

  async function deal() {
    if (busy || S.bet < 5 || S.bet > S.bank) return;
    busy = true;
    if (shoe.length < 78) { shoe = shuffled(E.DECKS); rc = 0; }
    S.bank -= S.bet; S.wagered += S.bet; S.hands++; save();
    G = { phase: 'deal', dealer: [], hands: [{ cards: [], bet: S.bet }], active: 0, hole: true, log: [], msg: '' };
    var h = G.hands[0];
    for (var i = 0; i < 4; i++) {
      if (i % 2) G.dealer.push(draw(i === 3)); else h.cards.push(draw());
      renderPlay(); await sleep(230);
    }
    if (up() === 1) { G.phase = 'ins'; busy = false; renderPlay(); return; }
    await afterPeek();
  }
  async function insurance(take) {
    if (busy || G.phase !== 'ins') return;
    busy = true;
    var should = S.set.count && tc() >= 3, ok = take === should, half = G.hands[0].bet / 2;
    var g = { key: 'INS', chosen: take ? 'I' : 'N', best: should ? 'I' : 'N', ok: ok, loss: ok ? 0 : 0.037, stake: G.hands[0].bet, grade: ok ? 'A+' : 'C', score: ok ? 100 : 60,
      why: should ? 'At a true count of +3 or more, over a third of the remaining cards are tens, so insurance pays for itself.' :
        'Insurance is a separate bet that the hole card is a ten. It pays 2 to 1, but only about 4 cards in 13 are tens, so it loses about 7¢ per dollar. That holds even when you have blackjack.' };
    if (take) { G.ins = half; S.bank -= half; }
    await judged(g); await afterPeek();
  }
  async function judged(g) {
    record(g, 'play'); G.log.push(g);
    if (S.set.feedback !== 'now') return;
    if (g.ok) stamp('A+'); else { buzz(40); await sheet(paper(g, CONT)); }
  }
  async function afterPeek() {
    var dBJ = E.total(vals(G.dealer)).t === 21, pBJ = E.total(vals(G.hands[0].cards)).t === 21;
    if (dBJ || pBJ) return finish();
    G.phase = 'play'; busy = false; renderPlay();
  }
  async function act(a) {
    if (busy || G.phase !== 'play') return;
    var allowed = allowedNow(); if (allowed.indexOf(a) < 0) return;
    busy = true;
    var h = G.hands[G.active], key = E.cellKey(vals(h.cards), up(), allowed.indexOf('P') >= 0);
    var g = E.grade(model, key, allowed, a, S.set.count ? tc() : null); g.stake = h.bet;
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
    await finish();
  }
  async function finish() {
    G.phase = 'dealer'; G.active = -1; G.hole = false; rc += E.hilo(G.dealer[1].v);
    renderPlay(); await sleep(450);
    var natural = G.hands.length === 1 && G.hands[0].cards.length === 2 && E.total(vals(G.hands[0].cards)).t === 21;
    var dealerBJ = E.total(vals(G.dealer)).t === 21 && G.dealer.length === 2;
    var live = !natural && !dealerBJ && G.hands.some(function (h) { return !h.gaveUp && E.total(vals(h.cards)).t <= 21; });
    if (live) for (;;) {
      var d = E.total(vals(G.dealer));
      if (d.t > 17 || (d.t === 17 && !(d.soft && S.set.h17))) break;
      G.dealer.push(draw()); renderPlay(); await sleep(420);
    }
    var dt = E.total(vals(G.dealer)).t, net = 0;
    G.hands.forEach(function (h) {
      var t = E.total(vals(h.cards)).t, back;
      if (h.gaveUp) { back = h.bet / 2; h.res = 'Surrendered'; }
      else if (t > 21) { back = 0; h.res = 'Bust'; }
      else if (natural && !dealerBJ) { back = h.bet * 2.5; h.res = 'Blackjack'; }
      else if (dealerBJ && !natural) { back = 0; h.res = 'Lost'; }
      else if (dt > 21 || t > dt) { back = h.bet * 2; h.res = 'Won'; }
      else if (t === dt) { back = h.bet; h.res = 'Push'; }
      else { back = 0; h.res = 'Lost'; }
      h.net = back - h.bet; S.bank += back; net += h.net;
    });
    if (G.ins) { if (dealerBJ) { S.bank += G.ins * 3; net += G.ins * 2; } else net -= G.ins; }
    G.msg = (dealerBJ ? 'Dealer has blackjack. ' : '') + (net > 0 ? 'You win ' + money(net) : net < 0 ? 'You lose ' + money(-net) : 'You break even');
    G.phase = 'over'; busy = false; save(); renderPlay();
    if (S.set.count && ++sinceQuiz >= 5) { sinceQuiz = 0; await sleep(700); if (tab === 'play' && G.phase === 'over' && !closer) countQuiz(); }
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

  function renderPlay() {
    if (tab !== 'play') return;
    var over = G.phase === 'over', idle = G.phase === 'bet', multi = G.hands.length > 1;
    var small = innerHeight <= 660, scale = G.hands.length > 2 ? 0.62 : multi ? 0.84 : 1;
    // Fit every hand on the row: the width left per hand limits the card size.
    if (multi) {
      var room = (Math.min(innerWidth, 560) - 16 - G.hands.length * 26) / G.hands.length;
      var most = Math.max.apply(null, G.hands.map(function (h) { return h.cards.length; }));
      scale = Math.min(scale, room / (1 + (Math.max(2, most) - 1) * 0.48) / (small ? 64 : 76));
    }
    var recent = S.log.filter(function (x) { return x.f === 'play'; }).slice(-100);
    var h = '<div class="bar"><div><span>Play chips</span><b class="num">' + money(S.bank) + '</b></div><div><span>Your grade</span><b>' + gradeText(recent) + '</b></div>' +
      (S.set.count ? '<button class="btn small" style="min-height:44px;padding:0 12px" data-a="peek">Show count</button>' : '') +
      '<button class="icon" data-a="settings" aria-label="Settings">' + ICON.gear + '</button></div><div class="table">';
    if (idle) h += '<div class="mid" style="gap:8px"><h1>Every decision gets graded</h1><p class="small dim" style="max-width:300px">Not on whether you won, but on whether you made the right play.</p></div>';
    else {
      h += '<div class="seat"><div class="tot">Dealer ' + (G.hole ? '' : totText(G.dealer)) + '</div><div class="cards' + (G.dealer.length < 4 ? ' few' : '') + '">' + G.dealer.map(function (c, i) { return cardHtml(c, i === 1 && G.hole); }).join('') + '</div></div>';
      h += '<div class="mid" aria-live="polite">' + (over ? G.msg : G.phase === 'ins' ? 'Insurance?<span class="small dim">Side bet of ' + money(G.hands[0].bet / 2) + ' that the dealer has blackjack</span>' : '') +
        (over && G.log.length ? '<span class="small dim">Decision grade: <b style="color:var(--gold)">' + gradeText(G.log.map(function (g) { return { s: g.score }; })) + '</b></span>' : '') + '</div>';
      h += '<div class="hands' + (multi ? ' multi' : '') + (over ? ' over' : '') + '" style="' + (multi ? 'gap:4px;' : '') + '--cw:' + Math.round((small ? 64 : 76) * scale) + 'px">' + G.hands.map(function (x, i) {
        var res = over ? '<span class="res ' + (x.net > 0 ? 'win' : x.net < 0 ? 'lose' : '') + '">' + x.res + '</span>' : '<span class="small dim num">' + money(x.bet) + (x.dbl ? ' doubled' : '') + '</span>';
        return '<div class="hand seat' + (i === G.active ? ' active' : '') + '"><div class="cards' + (!multi && x.cards.length < 4 ? ' few' : '') + '">' + x.cards.map(function (c) { return cardHtml(c); }).join('') + '</div><div class="tot" style="margin-top:6px">' + totText(x.cards) + '</div>' + res + '</div>';
      }).join('') + '</div>';
    }
    h += '</div><div class="acts">';
    if (idle && S.bank < 5) h += '<p style="text-align:center">You’re out of chips. They’re free, so take some more.</p><button class="btn main" data-a="refill">Get ' + money(START) + ' in chips</button>';
    else if (idle) {
      if (S.bet > S.bank) S.bet = Math.floor(S.bank / 5) * 5;
      h += '<div class="chips">' + [5, 25, 100, 500].map(function (c) { return '<button class="chip num" data-a="chip" data-v="' + c + '" aria-label="Add ' + c + ' dollars">' + c + '</button>'; }).join('') + '</div>' +
        '<div class="g"><button class="btn" style="flex:.5" data-a="clear">Clear</button><button class="btn main num" data-a="deal"' + (S.bet < 5 ? ' disabled' : '') + '>Deal ' + money(S.bet) + '</button></div>';
    } else if (over) {
      var can = S.bank >= S.bet && S.bet >= 5;
      h += '<div class="g">' + (G.log.length ? '<button class="btn" data-a="review">Review hand</button>' : '') + '<button class="btn" data-a="bet">Change bet</button></div>' +
        '<button class="btn main num" data-a="' + (can ? 'deal' : 'bet') + '">' + (can ? 'Deal ' + money(S.bet) : 'New bet') + '</button>';
    } else if (G.phase === 'ins') h += '<div class="g"><button class="btn" data-a="ins" data-v="1">Take insurance</button><button class="btn" data-a="ins" data-v="0">No insurance</button></div>';
    else h += actionButtons(G.phase === 'play' && !busy ? allowedNow() : [], 'act');
    $('screen').innerHTML = h + '</div>';
  }
  function actionButtons(allowed, name) {
    var b = function (a) { return '<button class="btn" data-a="' + name + '" data-v="' + a + '"' + (allowed.indexOf(a) < 0 ? ' disabled' : '') + '>' + E.NAMES[a] + '</button>'; };
    return '<div class="g">' + b('H') + b('S') + '</div><div class="g">' + b('D') + b('P') + (S.set.surrender ? b('R') : '') + '</div>';
  }

  /* ---------- drill ---------- */
  var D = { on: false, focus: 'smart' }, LEN = 20;
  function cellsOf(kinds) {
    var out = [];
    kinds.split('').forEach(function (k) { E.ROWS[k].forEach(function (n) { E.UPS.forEach(function (u) { out.push(k + n + '-' + u); }); }); });
    return out;
  }
  var mastered = function (k) { return !!S.cells[k] && S.cells[k].run >= 2; };
  function share(kinds) { var c = cellsOf(kinds); return c.filter(mastered).length / c.length; }
  function cellAllowed(key) { return ['H', 'S', 'D'].concat(key[0] === 'P' ? 'P' : [], S.set.surrender ? 'R' : []); }
  /* Missed hands come up most, then unseen ones; close decisions beat obvious ones. */
  function pickCell() {
    var recent = D.log.slice(-3).map(function (g) { return g.key; });
    var done = D.log.filter(function (g) { return g.ok; }).map(function (g) { return g.key; });
    var pool = cellsOf(D.focus === 'smart' ? 'HSP' : D.focus).filter(function (k) { return recent.indexOf(k) < 0 && done.indexOf(k) < 0; });
    var ws = pool.map(function (k) {
      var c = S.cells[k], ev = model.table[k], al = cellAllowed(k), b = E.bestOf(ev, al);
      var gap = ev[b] - ev[E.bestOf(ev, al.filter(function (a) { return a !== b; }))];
      var w = !c ? 3 : c.run >= 2 ? 0.4 : c.run === 0 ? 9 : 2;
      return w * (gap < 0.1 ? 2 : gap > 0.35 ? 0.35 : 1);
    });
    var r = Math.random() * ws.reduce(function (a, b) { return a + b; }, 0);
    for (var i = 0; i < pool.length; i++) if ((r -= ws[i]) <= 0) return pool[i];
    return pool[pool.length - 1];
  }
  function nextQ() {
    var key = pickCell(), m = /^(.)(\d+)-(\d+)$/.exec(key), n = +m[2], pair = [n, n];
    if (m[1] === 'S') pair = [1, n - 11];
    if (m[1] === 'H') { var lo = Math.max(2, n - 10), opts = []; for (var a = lo; a < n / 2; a++) opts.push(a); a = opts[rnd(opts.length)]; pair = [a, n - a]; }
    if (rnd(2)) pair.reverse();
    D.key = key; D.cards = pair.map(anyCard); D.up = anyCard(+m[3]); D.lock = false;
  }
  async function answer(a) {
    if (D.lock) return; D.lock = true;
    var run = D, g = E.grade(model, D.key, cellAllowed(D.key), a, null);
    record(g, 'drill'); D.log.push(g);
    if (g.ok) { stamp('A+'); await sleep(550); } else { buzz(40); await sheet(paper(g, CONT)); }
    if (run !== D || !D.on) return;
    if (D.log.length >= LEN) D.on = false; else nextQ();
    render();
  }
  function renderDrill() {
    var h;
    if (D.on) {
      h = '<div class="bar"><div><span>Hand</span><b class="num">' + (D.log.length + 1) + ' of ' + LEN + '</b></div><div><span>Grade so far</span><b>' + gradeText(D.log.map(function (g) { return { s: g.score }; })) + '</b></div><button class="btn small" style="min-height:44px" data-a="quit">Stop</button></div>' +
        '<div class="table"><div class="seat"><div class="tot">Dealer shows</div><div class="cards">' + cardHtml(D.up) + '</div></div><div class="mid">What’s the play?</div><div class="seat"><div class="cards few">' + D.cards.map(function (c) { return cardHtml(c); }).join('') + '</div><div class="tot" style="margin-top:6px">You have ' + totText(D.cards) + '</div></div></div><div class="acts">' + actionButtons(cellAllowed(D.key), 'answer') + '</div>';
    } else {
      h = '<div class="page">';
      if (D.log && D.log.length) {
        var miss = D.log.filter(function (g) { return !g.ok; });
        h += '<div class="report"><div class="row"><div><h2>' + (D.log.length - miss.length) + ' of ' + D.log.length + ' right</h2><p class="dim">' + (miss.length ? 'Tap a miss to see why.' : 'No mistakes.') + '</p></div>' + mark(gradeText(D.log.map(function (g) { return { s: g.score }; }))) + '</div>' + (miss.length ? '<div style="margin-top:12px">' + logList(miss) + '</div>' : '') + '</div>';
      }
      h += '<h1>Strategy drill</h1><p class="dim">' + LEN + ' quick hands. The ones you get wrong come back until you know them.</p><div class="seg">' +
        [['smart', 'Weak spots'], ['H', 'Hard'], ['S', 'Soft'], ['P', 'Pairs']].map(function (f) { return '<button data-a="focus" data-v="' + f[0] + '" class="' + (D.focus === f[0] ? 'on' : '') + '">' + f[1] + '</button>'; }).join('') + '</div>' +
        '<button class="btn main wide" data-a="start">Start drill</button>' +
        [['H', 'Hard totals'], ['S', 'Soft hands'], ['P', 'Pairs']].map(function (r) { var p = Math.round(share(r[0]) * 100); return '<div><div class="row small" style="margin-bottom:6px"><span>' + r[1] + '</span><span class="dim num">' + p + '% mastered</span></div><div class="meter"><i style="width:' + p + '%"></i></div></div>'; }).join('') +
        '<p class="small dim">A situation counts as mastered after two right answers in a row.</p></div>';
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
    if (C.mode === 'flash') h = '<div class="bar"><div><span>Card</span><b class="num">' + C.i + ' of ' + C.n + '</b></div><button class="btn small" style="min-height:44px" data-a="cmenu">Stop</button></div><div class="flash">' + cardHtml(C.card) + '</div>';
    else if (C.mode === 'ask') h = '<div class="flash"><h1>What’s the count?</h1>' + stepper() + '<button class="btn main" style="width:240px" data-a="checkCount">Check</button></div>';
    else if (C.mode === 'tc') h = '<div class="bar"><div><span>Question</span><b class="num">' + C.q + ' of 10</b></div><div><span>Right</span><b class="num">' + C.right + '</b></div><button class="btn small" style="min-height:44px" data-a="cmenu">Stop</button></div><div class="flash" style="text-align:center"><div><p class="dim">Running count</p><p class="num" style="font:700 52px var(--serif)">' + signed(C.rc) + '</p><p class="dim">with ' + C.decks + (C.decks === 1 ? ' deck' : ' decks') + ' left</p></div><p style="min-height:48px">' +
      (C.picked === null ? 'What’s the true count, rounded down?' : (C.picked === C.real ? 'Right. ' : 'It’s ' + signed(C.real) + '. ') + signed(C.rc) + ' ÷ ' + C.decks + ' = ' + (C.rc / C.decks).toFixed(1).replace('-', '−')) + '</p></div><div class="acts"><div class="g">' + C.opts.map(function (o) { return '<button class="btn num" data-a="tcpick" data-v="' + o + '"' + (C.picked !== null && o !== C.real ? ' disabled' : '') + '>' + signed(o) + '</button>'; }).join('') + '</div></div>';
    else {
      h = '<div class="page">';
      if (C.mode === 'done') h += '<div class="report row"><div><h2>' + (guess === C.real ? 'Exactly right' : 'It was ' + signed(C.real)) + '</h2><p class="dim">You said ' + signed(guess) + ' after ' + C.n + ' cards.</p></div>' + mark(countGrade(guess - C.real)) + '</div>';
      if (C.mode === 'tcdone') h += '<div class="report row"><div><h2>' + C.right + ' of 10 right</h2><p class="dim">True count conversion</p></div>' + mark(E.letter(C.right * 10)) + '</div>';
      h += '<h1>Card counting</h1><p class="dim">Start at 0 and add the value of every card you see. A high count means more tens and aces are left, which favors you.</p>' +
        '<div class="row" style="text-align:center">' + [['2–6', '+1'], ['7–9', '0'], ['10–A', '−1']].map(function (x) { return '<div class="btn" style="flex:1;padding:8px"><div class="small dim">' + x[0] + '</div><div style="font-size:22px">' + x[1] + '</div></div>'; }).join('') + '</div>' +
        '<h2>Running count</h2>' + seg('speed', C.speed, [[1200, 'Slow'], [800, 'Medium'], [450, 'Fast']]) + seg('ncards', C.n, [[13, '13 cards'], [26, '26 cards'], [51, 'Full deck']]) +
        '<p class="small dim">A full deck always counts to 0, so the last card stays hidden.</p><button class="btn main wide" data-a="startCount">Flash the cards</button>' +
        '<h2>True count</h2><p class="dim">Divide the running count by the decks left. This is the number that changes your bets and plays.</p><button class="btn wide" data-a="startTC">Practice true count</button></div>';
    }
    $('screen').innerHTML = h;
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
            var cls = chartMode === 'plan' ? 'a' + b : !c ? 'm0' : c.run === 0 ? 'mb' : c.run === 1 ? 'm1' : 'm2';
            var tx = chartMode === 'plan' ? b : !c ? '' : c.run === 0 ? '✗' : c.run === 1 ? '1' : '✓';
            return '<button class="' + cls + '" data-a="cell" data-v="' + k + '" aria-label="' + E.describe(k) + '">' + tx + '</button>';
          }).join('');
        }).join('') + '</div>';
    });
    $('screen').innerHTML = h + '<p class="small dim">Dealer’s card across the top. Tap any square for the reason. Six decks, dealer ' + (S.set.h17 ? 'hits' : 'stands on') + ' soft 17, double after split' + (S.set.surrender ? ', late surrender' : '') + '. If you can’t double, hit; on soft 18 and 19, stand.</p></div>';
  }
  function cellSheet(k) {
    var al = cellAllowed(k), b = E.bestOf(model.table[k], al), c = S.cells[k];
    sheet('<h2>' + E.describe(k) + ': ' + E.NAMES[b].toLowerCase() + '</h2><p>' + E.explain(model, k, b, al) + '</p>' + evBars({ ev: model.table[k], allowed: al, best: b }) +
      '<p class="dim">' + (c ? 'You’ve got this right ' + c.ok + ' of ' + c.n + (c.n === 1 ? ' time.' : ' times.') : 'You haven’t faced this one yet.') + '</p><button class="btn main wide" data-a="close">Close</button>');
  }

  /* ---------- report ---------- */
  function goals() {
    var pl = S.log.filter(function (x) { return x.f === 'play'; }).slice(-100);
    var pct = function (k) { var v = share(k); return [v >= 0.8, Math.round(v * 100) + '% mastered, goal 80%']; };
    var a = avg(pl);
    return [['Know your hard totals'].concat(pct('H')), ['Know your soft hands'].concat(pct('S')), ['Know your pairs'].concat(pct('P')),
      ['Play 100 decisions at an A', pl.length >= 100 && a >= 93, pl.length < 100 ? pl.length + ' of 100 decisions at the table' : 'Last 100 graded ' + E.letter(a)],
      ['Count a full deck at fast speed', S.fullDeck, S.fullDeck ? 'Done' : 'Finish with the exact count'],
      ['Convert to true count', S.tcBest >= 9, 'Best ' + S.tcBest + ' of 10, goal 9']];
  }
  function renderReport() {
    var g = goals(), done = g.filter(function (x) { return x[1]; }).length, last = S.log;
    var rank = ['Beginner', 'Apprentice', 'Regular', 'Sharp', 'Expert', 'Counter', 'Master'][done];
    var cat = function (name, f) { var l = last.filter(f); return '<tr><td>' + name + '</td><td class="num">' + (l.length ? Math.round(l.filter(function (x) { return x.s === 100; }).length / l.length * 100) + '% right' : 'No hands yet') + '</td><td>' + gradeText(l) + '</td></tr>'; };
    var kind = function (c) { return function (x) { return x.k[0] === c && /-/.test(x.k); }; };
    var leaks = Object.keys(S.cells).filter(function (k) { return k !== 'INS' && S.cells[k].run < 2 && S.cells[k].loss > 0; }).sort(function (a, b) { return S.cells[b].loss - S.cells[a].loss; }).slice(0, 4);
    var cost = S.wagered ? S.lost / S.wagered * 100 : 0;
    $('screen').innerHTML = '<div class="page"><div class="row"><h1>Report card</h1><button class="icon" data-a="settings" aria-label="Settings">' + ICON.gear + '</button></div>' +
      '<div class="report"><div class="row"><div><h2>' + rank + '</h2><p class="dim num">' + S.decisions + ' decisions, ' + (S.decisions ? Math.round(S.right / S.decisions * 100) + '% right' : 'none graded yet') + '</p></div>' + mark(gradeText(last)) + '</div><table>' +
      cat('Hard totals', kind('H')) + cat('Soft hands', kind('S')) + cat('Pairs', kind('P')) + cat('Insurance', function (x) { return x.k === 'INS'; }) + cat('Counting', function (x) { return x.k === 'CNT'; }) + '</table></div>' +
      (S.hands ? '<div><h2>What mistakes cost you</h2><p style="margin-top:6px">Over ' + S.hands + (S.hands === 1 ? ' hand' : ' hands') + ', wrong plays cost about <b class="num">$' + cost.toFixed(2) + ' per $100 bet</b>. With perfect play under these rules the house still keeps about $' + (model.edge * 100).toFixed(2) + '.</p></div>' : '') +
      (leaks.length ? '<div><h2>Fix these first</h2>' + leaks.map(function (k) { return '<button class="log" style="border-color:var(--line)" data-a="cell" data-v="' + k + '"><span>' + E.describe(k) + '</span><span class="dim small" style="flex:none">missed ' + (S.cells[k].n - S.cells[k].ok) + ' of ' + S.cells[k].n + '</span></button>'; }).join('') + '<button class="btn main wide" data-a="fix">Drill my weak spots</button></div>' : '') +
      '<div><h2 style="margin-bottom:10px">Path to Master</h2>' + g.map(function (x, i) { return '<div class="goal' + (x[1] ? ' done' : '') + '"><span class="n">' + (x[1] ? '✓' : i + 1) + '</span><div>' + x[0] + '<div class="small dim">' + x[2] + '</div></div></div>'; }).join('') + '</div></div>';
  }

  /* ---------- settings ---------- */
  function settingsSheet() {
    var live = busy || ['deal', 'ins', 'play', 'dealer'].indexOf(G.phase) >= 0 || D.on;
    var opt = function (label, key, a, b, off) {
      return '<div><p style="margin-bottom:6px">' + label + '</p><div class="seg">' + [a, b].map(function (o) { return '<button data-a="set" data-k="' + key + '" data-v=\'' + JSON.stringify(o[0]) + '\' class="' + (S.set[key] === o[0] ? 'on' : '') + '"' + (off ? ' disabled' : '') + '>' + o[1] + '</button>'; }).join('') + '</div></div>';
    };
    return '<h2>Settings</h2>' + opt('Show grades', 'feedback', ['now', 'After each decision'], ['end', 'After the hand']) +
      opt('Card counting at the table', 'count', [false, 'Off'], [true, 'On']) + '<p class="small dim">When on, you’re quizzed on the count every five hands, and count-based plays are accepted as correct.</p>' +
      opt('Dealer on soft 17', 'h17', [true, 'Hits'], [false, 'Stands'], live) + opt('Surrender', 'surrender', [true, 'Allowed'], [false, 'Not allowed'], live) +
      (live ? '<p class="small dim">Finish this hand or drill to change the rules.</p>' : '') +
      '<button class="btn wide" data-a="help">How grading works</button>' + (live ? '' : '<button class="btn wide" data-a="reset">Reset all progress</button>') + '<button class="btn main wide" data-a="close">Done</button>';
  }
  function helpHtml(first) {
    var r = function (g, t) { return '<div class="log" style="cursor:default"><b class="' + (g === 'A+' ? 'ok' : '') + '">' + g + '</b><span>' + t + '</span></div>'; };
    return '<h2>' + (first ? 'Welcome to the table' : 'How grading works') + '</h2><p>Each decision is compared with the mathematically best play. Mistakes are graded by what they cost on average, not by whether you won the hand.</p><div>' +
      r('A+', 'The best play') + r('B', 'Close call, costs under $2 per $100') + r('C', 'Costs $2 to $6') + r('D', 'Costs $6 to $15') + r('F', 'Costs more than $15') + '</div>' +
      (first ? '<p>New to strategy? Start with Drill, then come back and play. Chips are pretend and always free.</p>' : '') + '<button class="btn main wide" data-a="close">' + (first ? 'Start playing' : 'Close') + '</button>';
  }

  /* ---------- navigation and input ---------- */
  var tab = 'play', TABS = [['play', 'Play'], ['drill', 'Drill'], ['count', 'Count'], ['chart', 'Chart'], ['report', 'Report']];
  function render() {
    ({ play: renderPlay, drill: renderDrill, count: renderCount, chart: renderChart, report: renderReport })[tab]();
    $('nav').innerHTML = TABS.map(function (t) { return '<button data-a="tab" data-v="' + t[0] + '" class="' + (tab === t[0] ? 'on' : '') + '"' + (tab === t[0] ? ' aria-current="page"' : '') + '>' + ICON[t[0]] + t[1] + '</button>'; }).join('');
  }
  function go(t) {
    if (tab === 'count' && t !== 'count') { runId++; C.mode = 'menu'; }
    tab = t; render(); $('screen').scrollTop = 0;
  }
  var DO = {
    tab: go, act: act, deal: deal, answer: answer,
    ins: function (v) { insurance(v === '1'); },
    chip: function (v) { S.bet = Math.min(S.bet + +v, Math.floor(S.bank / 5) * 5); save(); render(); },
    clear: function () { S.bet = 0; render(); },
    bet: function () { G = { phase: 'bet', dealer: [], hands: [], log: [] }; render(); },
    refill: function () { S.bank = START; S.bet = 25; save(); render(); },
    review: function () { sheet('<h2>This hand</h2><p class="dim">Tap a decision to see the reasoning.</p>' + logList(G.log) + '<button class="btn main wide" data-a="close">Close</button>'); },
    log: function (v) { sheet(paper(logs[+v], '<button class="btn main wide" data-a="close">Close</button>')); },
    peek: function () { sheet('<h2>Running count ' + signed(rc) + '</h2><p>True count ' + signed(tc()) + ', with ' + (shoe.length ? shoe.length / 52 : E.DECKS).toFixed(1) + ' decks left.</p><p class="dim">Rule of thumb: bet your minimum until the true count passes +1, then add one unit for each point above it.</p><button class="btn main wide" data-a="close">Close</button>'); },
    settings: function () { sheet(settingsSheet()); },
    set: function (v, el) {
      S.set[el.getAttribute('data-k')] = JSON.parse(v); save(); rebuild();
      var y = $('sheet').scrollTop; $('sheet').innerHTML = settingsSheet(); $('sheet').scrollTop = y; render();
    },
    help: function () { sheet(helpHtml()); },
    reset: function (v, el) {
      if (el.dataset.sure) { S = fresh(); S.intro = true; save(); rebuild(); D = { on: false, focus: 'smart' }; shoe = []; rc = 0; closeSheet(); DO.bet(); }
      else { el.dataset.sure = 1; el.textContent = 'Tap again to erase everything'; el.style.color = 'var(--pen)'; }
    },
    close: closeSheet,
    focus: function (v) { D.focus = v; render(); },
    start: function () { D = { on: true, focus: D.focus, log: [] }; nextQ(); render(); $('screen').scrollTop = 0; },
    fix: function () { D.focus = 'smart'; tab = 'drill'; DO.start(); },
    quit: function () { D.on = false; render(); },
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
    if (b && !b.disabled) DO[b.getAttribute('data-a')](b.getAttribute('data-v'), b);
    else if (e.target.id === 'scrim') closeSheet();
  });
  addEventListener('resize', function () { if (tab === 'play') render(); });
  window.onBack = function () {
    if (closer) { closeSheet(); return true; }
    if (tab === 'drill' && D.on) { DO.quit(); return true; }
    if (tab === 'count' && C.mode !== 'menu') { DO.cmenu(); return true; }
    if (tab !== 'play') { go('play'); return true; }
    return false;
  };
  render();
  if (!S.intro) { S.intro = true; save(); sheet(helpHtml(true)); }

  // Lets the browser test stack the shoe and read state.
  window.__game = { get S() { return S; }, get G() { return G; }, get rc() { return rc; }, get busy() { return busy; }, get D() { return D; }, get C() { return C; },
    stack: function (names) { while (shoe.length < 100) shoe = shuffled(6); names.slice().reverse().forEach(function (r) { shoe.push(mk(RANKS.indexOf(r), rnd(4))); }); } };
})();
