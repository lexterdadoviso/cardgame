/* The poker trainer's screens and saved progress. */
(function () {
  'use strict';
  var kit = window.PokerKit, P = window.PokerEngine, $ = kit.$, KEY = 'poker-trainer-1', STACK = 200, OPEN = 6;
  var rnd = function (n) { return Math.floor(Math.random() * n); };
  var cash = function (x) { return (x < 0 ? '−$' : '$') + Math.abs(Math.round(x)); };
  var pc = function (x) { return Math.round(x * 100) + '%'; };
  var plural = function (n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); };

  /* ---------- saved progress ---------- */
  function fresh() { return { intro: false, sound: true, foe: 'mix', net: 0, hands: 0, n: 0, right: 0, helped: 0, log: [], leaks: {}, drills: {}, missed: {}, done: {}, live: null, coach: 'ask', liveNet: 0, liveHands: 0 }; }
  var S = fresh();
  try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* unreadable save: start clean */ }
  kit.useSoundSetting(function () { return S.sound; });
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* storage full or blocked */ } }
  function avgGrade(list) {
    if (!list.length) return '–';
    var a = list.reduce(function (t, x) { return t + x.s; }, 0) / list.length;
    return kit.letter(a);
  }

  /* ---------- playing a hand ---------- */
  var G = { phase: 'idle', log: [] };
  var deck = null; // tests can set the next deck
  function deal() {
    var d, name, seat, foe = S.foe === 'mix' ? Object.keys(P.STYLES)[rnd(3)] : S.foe, style = P.STYLES[foe], set = deck;
    deck = null;
    if (set) { d = set.cards; seat = set.seat; foe = set.foe; style = P.STYLES[foe]; }
    else {
      seat = rnd(4);
      // More playable hands, and more callers, than a real table: folding all night teaches little.
      var playable = rnd(10) < 7, called = rnd(10) < 7, tries = 0;
      do { d = P.shuffled(); name = P.className(d[0], d[1]); } while (playable && !P.opens(name, seat) || called && !style.call[P.className(d[2], d[3])] && ++tries < 400);
    }
    G = { phase: 'pre', hero: d.slice(0, 2), vil: d.slice(2, 4), runout: d.slice(4, 9), board: [], seat: seat, foe: foe, style: style, pot: 3, put: 0, stack: STACK, toCall: 0, log: [], hint: false, note: '' };
    kit.sound('card'); render();
  }
  var STREET = { 3: 'the flop', 4: 'the turn', 5: 'the river' };
  function spot() { return { hero: G.hero, board: G.board, w: G.w, style: G.style, pot: G.pot, toCall: G.toCall, stack: G.stack, info: G.info, eq: G.eq }; }
  function calc() { if (!G.eq) G.eq = P.shares(G.hero, G.board, G.w); return G.opt || (G.opt = P.options(spot())); }
  function street() {
    G.board = G.runout.slice(0, G.board.length ? G.board.length + 1 : 3); G.newFrom = G.board.length === 3 ? 0 : G.board.length - 1;
    G.toCall = 0; G.w = P.clear(G.w, G.board); G.eq = G.opt = null; G.info = P.readBoard(G.board);
    kit.sound('card');
    if (G.stack === 0) { if (G.board.length < 5) return street(); return showdown(); }
    // They act first. What they do changes which hands they can have.
    var i = P.COMBOS.findIndex(function (c) { return G.vil.indexOf(c[0]) >= 0 && G.vil.indexOf(c[1]) >= 0; }), chance = function (k) { return G.style.bet(G.info.p[k], G.info.draw[k]); };
    var bets = Math.random() < chance(i);
    G.w = G.w.map(function (x, k) { return x && x * (bets ? chance(k) : 1 - chance(k)); });
    if (bets) { G.toCall = Math.min(G.stack, Math.max(1, Math.round(G.pot * G.style.size))); G.pot += G.toCall; }
    G.i = i; G.phase = 'play'; G.hint = false; render();
  }
  function finish(net, msg, shown) {
    G.phase = 'over'; G.net = net; G.msg = msg; G.shown = shown; G.endedAt = Date.now();
    S.net += net; S.hands++; save();
    if (net > 0) kit.sound('win');
    render();
  }
  function showdown() {
    var a = P.rank(G.hero.concat(G.board)), b = P.rank(G.vil.concat(G.board)), net = a > b ? G.pot - G.put : a < b ? -G.put : G.pot / 2 - G.put;
    G.names = [P.describe(a), P.describe(b)];
    finish(net, a > b ? 'You win ' + cash(net) : a < b ? 'You lose ' + cash(-net) : 'Split pot', true);
  }
  function record(g, hand) {
    if (hand.hint) g.help = true;
    hand.log.push(g);
    if (g.help) S.helped++;
    else {
      S.n++; if (g.ok) S.right++;
      S.log.push({ s: g.score, k: g.kind !== 'post' ? 'Starting hands' : g.toCall ? 'Facing a bet' : 'Checked to you' }); if (S.log.length > 500) S.log.shift();
      if (g.leak) { var l = S.leaks[g.leak] || (S.leaks[g.leak] = { n: 0, cost: 0 }); l.n++; l.cost += g.loss; }
      if (g.kind === 'open') noteOpen(g);
    }
    save();
  }
  function noteOpen(g) { var k = g.name + '|' + g.seat; if (!g.ok) S.missed[k] = 2; else if (S.missed[k] && !--S.missed[k]) delete S.missed[k]; }
  async function act(a) {
    var g, x, r;
    if (G.busy) return;
    if (G.phase === 'pre') g = P.gradeOpen(P.className(G.hero[0], G.hero[1]), G.seat, a === 'open');
    else if (G.phase === 'play') g = P.grade(spot(), calc(), a);
    else return;
    G.busy = true; record(g, G);
    var mine = G;
    if (g.ok) kit.stamp(g.help ? '✓' : g.grade, DID[a]);
    else { kit.buzz(60); await kit.sheet(paper(g, '<button class="btn main wide" data-a="close">Continue</button>')); }
    if (G !== mine) return;
    G.busy = false; G.hint = false;
    if (g.kind === 'open') {
      if (a === 'fold') return finish(0, 'You folded', false);
      if (!G.style.call[P.className(G.vil[0], G.vil[1])]) return finish(3, 'Everyone folds. You win $3', false);
      G.put = OPEN; G.stack = STACK - OPEN; G.pot = OPEN * 2 + 1; G.w = P.startWeights(G.style, G.hero); G.note = 'They call.';
      return street();
    }
    if (a === 'fold') return finish(-G.put, 'You fold and lose ' + cash(G.put), false);
    x = G.opt.list.filter(function (o) { return o.a === a; })[0];
    if (a === 'check') G.note = 'You both check.';
    else if (a === 'call') { pay(G.toCall); G.note = 'You call.'; }
    else {
      var more = x.amount - G.toCall;
      r = Math.random() < P.callChance(G.style, G.info.p[G.i], G.info.draw[G.i], more / (G.pot + G.toCall));
      pay(x.amount);
      if (!r) { G.pot -= more; G.put -= more; var won = G.pot - G.put; return finish(won, 'They fold. You win ' + cash(won), false); }
      G.pot += more; G.w = x.w; G.note = 'They call.';
    }
    if (G.board.length === 5) return showdown();
    street();
  }
  function pay(n) { G.pot += n; G.put += n; G.stack -= n; kit.sound('chip'); }

  /* ---------- explaining a decision ---------- */
  var DID = { open: 'Good raise', fold: 'Good fold', check: 'Good check', half: 'Good bet', pot: 'Good bet', call: 'Good call', raise: 'Good raise' };
  function label(x) { if (x.allin && x.a !== 'call') return 'All in ' + cash(x.amount); return ({ check: 'Check', fold: 'Fold', call: 'Call ' + cash(x.amount), half: 'Bet ' + cash(x.amount), pot: 'Bet ' + cash(x.amount), raise: 'Raise to ' + cash(x.amount) })[x.a]; }
  function find(g, a) { return g.opt.list.filter(function (x) { return x.a === a; })[0]; }
  function lower(x) { return x.charAt(0).toLowerCase() + x.slice(1); }
  function aHand(x) { x = lower(x); return (/^(pair|straight|flush|full)/.test(x) ? 'a ' : '') + x; }
  function cardsText(cards) { return cards.map(function (c) { var r = P.RANK[c >> 2], s = '♠♥♦♣'[c & 3]; return (r === 'T' ? '10' : r) + (c & 3 && (c & 3) < 3 ? '<span style="color:var(--pen)">' + s + '</span>' : s); }).join(' '); }
  function openWhy(g) {
    var t = P.TIER[g.name], seat = P.SEATS[g.seat][1].toLowerCase(), behind = [5, 4, 3, 2][g.seat];
    return g.best === 'raise' ? '<p>' + g.name + ' is strong enough to raise from the ' + seat + (g.seat === 0 ? ', even with ' + behind + ' players still to act.' : t < g.seat ? '. You could raise it from as early as the ' + P.SEATS[t][1].toLowerCase() + '.' : '. This is the earliest seat for it.') + '</p>' :
      '<p>' + g.name + (t < 4 ? ' is only worth raising from the ' + P.SEATS[t][1].toLowerCase() + (t < 3 ? ' or later' : '') + '. Here ' + behind + ' players are still to act, so someone holds a better hand too often.' : ' isn’t on the chart from any seat. It rarely makes a hand good enough to win a big pot.') + '</p>';
  }
  function why(g) {
    var o = g.opt, best = find(g, g.best), out = '<p>', many = g.live && g.rivals > 1, they = g.live ? 'everyone folds ' : 'they fold ';
    if (g.toCall) {
      out += 'Calling ' + cash(g.toCall) + ' could win a pot of ' + cash(g.pot + g.toCall) + ', so you need to win <b>' + pc(o.need) + '</b> of the time. ' + (many ? 'Against everyone still in' : 'Against the hands ' + (g.who || 'this player') + ' bets with') + ', you win <b>' + pc(o.win) + '</b>.';
      out += best.a === 'fold' ? ' That isn’t enough.' : best.a === 'call' ? ' That’s enough to call.' : '';
      if (best.a === 'raise') out += ' Raising earns more: ' + they + pc(best.folds) + ' of the time, and when they call you still win ' + pc(best.called) + '.';
    } else {
      out += 'You win <b>' + pc(o.win) + '</b> of the time against ' + (many ? 'the ' + g.rivals + ' players still in.' : g.live ? 'the hands they could have.' : 'the hands this player checks with.');
      if (best.a === 'check') { var b = find(g, g.chosen === 'check' ? 'half' : g.chosen) || o.list[1]; if (b) out += ' If you bet ' + cash(b.amount) + ', ' + they + pc(b.folds) + ' of the time, and when they call you win ' + pc(b.called) + '. ' + (b.called < 0.5 ? 'Better hands call and worse hands fold, so checking is better.' : 'Checking does at least as well.'); }
      else out += ' If you bet ' + cash(best.amount) + ', ' + they + pc(best.folds) + ' of the time, and when they call you win ' + pc(best.called) + '. ' + (best.called >= 0.5 ? 'Enough worse hands pay you to make betting better.' : 'The folds win you enough pots to make betting better.');
    }
    return out + '</p>';
  }
  var MIX = ['Two pair or better', 'One pair', 'Draw', 'Nothing yet'];
  function mixHtml(m, river, title) {
    return '<div><p class="small dim" style="margin-bottom:8px">' + (title || 'Hands they could have here') + '</p><div class="mixbar" aria-hidden="true">' + m.map(function (x, i) { return x > 0.004 ? '<i class="mx' + i + '" style="width:' + x * 100 + '%"></i>' : ''; }).join('') + '</div><div class="mixkey num">' +
      m.map(function (x, i) { return i === 2 && river ? '' : '<span><i class="mx' + i + '"></i>' + (i === 3 && river ? 'Nothing' : MIX[i]) + ' ' + pc(x) + '</span>'; }).join('') + '</div></div>';
  }
  function bars(g) {
    var rows = g.opt.list.slice().sort(function (a, b) { return b.ev - a.ev; }), max = Math.max.apply(null, rows.map(function (x) { return Math.abs(x.ev); }).concat(1));
    return '<div><p class="small dim" style="margin-bottom:8px">What each choice is worth on average</p><div class="ev num">' + rows.map(function (x) {
      var w = Math.abs(x.ev) / max * 50;
      return '<span>' + ({ check: 'Check', fold: 'Fold', call: 'Call', raise: 'Raise', half: 'Bet ' + cash(x.amount), pot: 'Bet ' + cash(x.amount) })[x.a] + '</span><div class="' + (x.a === g.best ? 'best' : x.a === g.chosen ? 'you' : '') + '"><i style="width:' + w + '%;left:' + (x.ev < 0 ? 50 - w : 50) + '%"></i></div><span>' + (Math.abs(x.ev) < 0.5 ? '$0' : (x.ev > 0 ? '+' : '') + cash(x.ev)) + '</span>';
    }).join('') + '</div></div>';
  }
  function paper(g, btn) {
    var open = g.kind !== 'post', head = g.ok ? (open ? DID[g.chosen] : DID[g.chosen]) : 'Better: ' + (open ? g.best : lower(label(find(g, g.best))));
    var did = open ? ({ raise: 'raised', fold: 'folded', call: 'called' })[g.chosen] : ({ fold: 'folded', check: 'checked', call: 'called', half: 'bet ' + cash((find(g, 'half') || {}).amount || 0), pot: 'bet ' + cash((find(g, 'pot') || {}).amount || 0), raise: 'raised to ' + cash((find(g, 'raise') || {}).amount || 0) })[g.chosen];
    return '<div class="row"><div><h2>' + head + '</h2><p class="dim">' + (open ? g.name + ' from the ' + (g.seatName || P.SEATS[g.seat][1].toLowerCase()) : 'You had ' + cardsText(g.hero) + ' on ' + cardsText(g.board)) + '. You ' + did + '.</p></div>' + kit.mark(g.help && g.ok ? '✓' : g.grade) + '</div>' +
      (g.why ? '<p>' + g.why + '</p>' : open ? openWhy(g) : why(g) + mixHtml(g.opt.mix, g.board.length === 5, g.live && (g.who && g.toCall ? 'Hands ' + g.who + ' could have here' : g.rivals > 1 ? 'Hands the others could have, on average' : '')) + bars(g) + (g.ok ? '' : '<p>Your choice costs about <b>' + (g.loss < 1 ? 'under $1' : cash(g.loss)) + '</b> on average, whatever happens this time.</p>') +
        (g.board.length < 5 ? '<p class="small dim">An estimate: it assumes no more betting after ' + STREET[g.board.length] + '.</p>' : '')) +
      (g.help ? '<p class="small dim">' + (g.coached ? 'The coach helped' : 'You looked at the odds first') + ', so this doesn’t count toward your grade.</p>' : '') + btn;
  }
  function odds() {
    if (G.busy || G.phase !== 'pre' && G.phase !== 'play') return;
    G.hint = true;
    if (G.phase === 'pre') {
      var n = P.className(G.hero[0], G.hero[1]);
      return kit.sheet('<h2>Your hand is ' + n + '</h2><p>You’re in the ' + P.SEATS[G.seat][1].toLowerCase() + ' seat. The chart raises ' + Math.round(share(G.seat)) + '% of hands from here' + (G.seat < 3 ? ', and ' + Math.round(share(3)) + '% from the button.' : ', the most of any seat.') + '</p><p class="small dim">Looking at the odds means this decision won’t count toward your grade.</p><button class="btn main wide" data-a="close">Close</button>');
    }
    var o = calc(), outs = G.board.length < 5 ? P.outs(G.hero, G.board).length : 0, made = P.rank(G.hero.concat(G.board));
    kit.sheet('<h2>The odds right now</h2><p>You have ' + aHand(P.describe(made)) + '. ' + (outs && P.cat(made) < 4 ? plural(outs, 'card') + ' would give you a straight or better next.' : '') + '</p>' +
      '<div class="log" style="cursor:default"><span>You win against their likely hands</span><b class="num" style="width:auto">' + pc(o.win) + '</b></div>' + (G.toCall ? '<div class="log" style="cursor:default"><span>You need this much to call ' + cash(G.toCall) + '</span><b class="num" style="width:auto">' + pc(o.need) + '</b></div>' : '') +
      mixHtml(o.mix, G.board.length === 5) + '<p class="small dim">Looking at the odds means this decision won’t count toward your grade.</p><button class="btn main wide" data-a="close">Close</button>');
  }
  function share(seat) { return P.NAMES.filter(function (n) { return P.opens(n, seat); }).length / 13.26; }

  /* ---------- table ---------- */
  function cards(list, hidden, from) { return list.map(function (n, i) { var c = kit.card(n); c.fresh = from !== undefined && i >= from; return kit.cardHtml(c, hidden); }).join(''); }
  function slots(n) { return new Array(n + 1).join('<div class="slot"></div>'); }
  function bar(title, val, second) { return '<div class="bar"><div><span>' + title + '</span><b class="num">' + val + '</b></div><div><span>Your grade</span><b class="gr8">' + second + '</b></div><button class="icon" data-a="pSettings" aria-label="Settings">' + kit.ICON.gear + '</button></div>'; }
  function renderTable() {
    var over = G.phase === 'over', idle = G.phase === 'idle', low = innerHeight <= 660;
    var fixed = 57 + 56 + (low ? 82 : 92) + (low ? 22 * 3 + 36 + 26 : 26 * 3 + 50 + 60), cw = Math.floor(Math.max(26, Math.min(70, (Math.min(innerWidth, 560) - 44) / 5, (innerHeight - fixed) / 4.05)));
    var from = G.newFrom; G.newFrom = undefined;
    var h = bar('Won or lost', (S.net > 0 ? '+' : '') + cash(S.net), avgGrade(S.log.slice(-100))) + '<div class="table pk" style="--cw:' + cw + 'px;--fw:' + Math.round(cw * 0.8) + 'px">';
    if (idle) h += '<div class="mid" style="font-size:22px">Texas Hold’em<span class="small dim">You against one opponent at a six-player table.<br>Blinds $1 and $2, ' + cash(STACK) + ' each hand.</span></div><div class="cards">' + slots(5) + '</div><div class="cards">' + slots(2) + '</div>';
    else {
      h += (over ? '' : '<button class="cbtn" data-a="pOdds" aria-label="Show the odds">' + kit.ICON.coach + '<span>Odds</span></button>') +
        '<div class="seat foe"><div class="tot">' + (G.phase === 'pre' ? 'Big blind: ' : '') + '<b style="font-size:16px">' + G.style.name + '</b></div><div class="cards">' + cards(G.vil, !(over && G.shown)) + '</div></div>';
      h += '<div><div class="cards">' + cards(G.board, false, from) + slots(5 - G.board.length) + '</div><div class="pot num" style="margin-top:6px">' + kit.stack(G.pot, 4) + 'Pot ' + cash(G.pot) + '</div></div>';
      var msg = G.phase === 'pre' ? 'Everyone folds to you<span class="small dim">' + G.style.read + '</span>' : over ? G.msg + (G.names && G.shown ? '<span class="small dim">You: ' + lower(G.names[0]) + '<br>Them: ' + lower(G.names[1]) + '</span>' : '') :
        (G.toCall ? 'They bet ' + cash(G.toCall) + (G.toCall === G.stack ? ', all in' : '') : 'They check to you') + '<span class="small dim">' + G.style.read + '</span>';
      h += '<div class="mid' + (over ? (G.net > 0 ? ' won' : '') : '') + '" aria-live="polite">' + msg + '</div>';
      h += '<div class="seat"><div class="cards">' + cards(G.hero, false, G.phase === 'pre' && !G.drawn ? 0 : undefined) + '</div>' + (G.phase === 'pre' ? '<div class="seats" style="margin-top:6px" aria-label="Your seat: ' + P.SEATS[G.seat][1] + '">' + P.SEATS.map(function (s, i) { return '<i class="' + (i === G.seat ? 'on' : i < G.seat ? 'out' : '') + '">' + (i === G.seat ? 'You: ' + s[1] : s[0]) + '</i>'; }).join('') + '</div>' :
        '<div class="tot num" style="margin-top:2px">You <b style="font-size:15px">' + P.describe(P.rank(G.hero.concat(G.board))) + '</b>' + (over ? '' : ', ' + cash(G.stack) + ' left') + '</div>') + '</div>';
      G.drawn = true;
    }
    h += '</div><div class="acts" style="min-height:0">';
    var b = function (v, t, main) { return '<button class="btn' + (main ? ' main' : '') + '" data-a="pAct" data-v="' + v + '">' + t + '</button>'; };
    if (idle) h += '<button class="btn main wide" data-a="pDeal">Deal</button>';
    else if (over) h += '<div class="g">' + (G.log.length ? '<button class="btn" data-a="pReview">Review</button>' : '') + '<button class="btn main" data-a="pDeal">Next hand</button></div>';
    else if (G.phase === 'pre') h += '<div class="g">' + b('fold', 'Fold') + b('open', 'Raise to ' + cash(OPEN)) + '</div>';
    else h += '<div class="g">' + calc().list.map(function (x) { return b(x.a, label(x)); }).join('') + '</div>';
    $('screen').innerHTML = h + '</div>';
  }
  var shownLog = [];
  function review() {
    kit.sheet('<h2>This hand</h2>' + (G.shown ? '' : '<p class="dim">They had ' + cardsText(G.vil) + '.</p>') + logHtml(G.log));
  }
  function logHtml(list) {
    shownLog = list;
    return '<p class="dim">Tap a decision to see the reasoning.</p><div>' + list.map(function (g, i) {
      return '<button class="log" data-a="pLog" data-v="' + i + '"><b class="' + (g.ok ? 'ok' : g.grade === 'B' ? 'mid2' : '') + '">' + (g.help && g.ok ? '✓' : g.grade) + '</b><span>' + (g.kind !== 'post' ? 'Before the flop: ' + g.chosen : STREET[g.board.length].replace('the ', '').replace(/^./, function (x) { return x.toUpperCase(); }) + ': ' + lower(label(find(g, g.chosen)))) + '</span></button>';
    }).join('') + '</div><button class="btn main wide" data-a="close">Close</button>';
  }

  /* ---------- live table: six players, chips that carry over, and a coach to ask ---------- */
  var R = window.PokerLive, T = null, V = { on: false, log: [] }, PACE = 420, liveDeck = null;
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  if (S.live) { T = R.newTable(S.live.styles); T.btn = S.live.btn; T.players.forEach(function (p, i) { p.stack = S.live.stacks[i]; }); }
  function keepTable() { S.live = T && { styles: T.players.slice(1).map(function (p) { return p.style; }), btn: T.btn, stacks: T.players.map(function (p) { return p.stack; }) }; save(); }
  function sit() {
    var mixed = ['tight', 'tight', 'station', 'aggro', rnd(2) ? 'aggro' : 'station'];
    for (var i = 4; i > 0; i--) { var j = rnd(i + 1), x = mixed[i]; mixed[i] = mixed[j]; mixed[j] = x; }
    T = R.newTable(mixed); V = { on: false, log: [] }; keepTable(); liveHand();
  }
  function topUp() { if (T && !V.on && T.players[0].stack < R.BUY) { T.players[0].stack = R.BUY; keepTable(); kit.sound('chip'); liveHand(); } }
  function leaveTable() { if (V.on) return; T = null; V = { on: false, log: [] }; keepTable(); render(); }
  async function liveHand() {
    if (V.on || T.players[0].stack < 1) return;
    V = { on: true, log: [], level: 0, hint: false };
    var d = liveDeck; liveDeck = null;
    if (d) { T.btn = (d.btn + 5) % 6; if (d.styles) d.styles.forEach(function (s, i) { T.players[i + 1].style = s; }); }
    R.start(T, d && P.parse(d.cards).concat(P.shuffled(P.parse(d.cards))));
    V.deal = true; kit.sound('card'); liveRender(); await run();
  }
  function liveRender() { if (tab === 'live') render(); }
  /* Let everyone else act until it's your turn or the hand is over. */
  async function run() {
    var me = V;
    while (!T.over && T.turn !== 0) {
      await wait(T.players[0].folded ? PACE / 4 : PACE);
      if (me !== V) return; // table was left or reset meanwhile
      if (T.turn < 0) { var from = T.board.length; R.next(T); if (T.board.length > from) { V.newFrom = from; kit.sound('card'); } } else { R.bot(T); if (/\$|Call|All/.test(T.players[lastActor()].last)) kit.sound('chip'); }
      if (!T.over && T.turn !== 0) liveRender();
    }
    V.level = S.coach === 'on' ? 3 : 0; V.hint = V.level > 0; V.sum = null;
    if (T.over) {
      V.on = false; V.over = true; V.endedAt = Date.now(); var net = T.players[0].net;
      S.liveNet += net; S.liveHands++; keepTable(); if (net > 0) kit.sound('win');
    }
    liveRender();
  }
  function lastActor() { for (var i = T.turn < 0 ? 5 : T.turn - 1, k = 0; k < 6; k++, i--) { var p = T.players[(i + 6) % 6]; if (p.acted && !p.folded) return (i + 6) % 6; } return 0; }
  var myTurn = function () { return V.on && !V.busy && T.turn === 0; };
  function sums() { return V.sum || (V.sum = R.analyse(T)); }
  function preflop(chosen) {
    var me = T.players[0], name = P.className(me.cards[0], me.cards[1]), ps = R.pos(T, 0), seat = R.POS[ps].toLowerCase(), up = R.canRaise(T, 0), g, c = R.CHART[ps];
    if (!T.raises) { g = P.gradeOpen(name, c, chosen === 'raise'); if (ps === 1) g.why = name + (g.best === 'raise' ? ' is worth raising from the small blind when everyone has folded.' : ' is too weak to raise from the small blind. You’d act first for the rest of the hand.') + ' The trainer uses the cutoff chart here.'; }
    else {
      g = R.gradeFacing(name, ps, T.raises, up, chosen);
      var who = T.players[T.aggressor].name, big = T.raises > 1;
      g.why = g.best === 'fold' ? (big ? 'There have been ' + T.raises + ' raises, so ' + who + ' usually has a very strong hand. ' + name + ' isn’t good enough to continue.' : ps === 2 ? name + ' is too weak to defend, even though you’ve already paid $2.' : name + ' isn’t strong enough to call ' + who + '’s raise. Calling takes a better hand than raising first does, because you can’t win the pot right away.') :
        g.best === 'call' ? (big ? name + ' is strong enough to see the flop after ' + T.raises + ' raises' + (up ? ', but not to raise again.' : '.') : ps === 2 ? name + ' is good enough to defend your big blind. You’ve already paid $2, so the price is lower.' : name + ' is good enough to call ' + who + '’s raise, but not to raise again.') :
          name + ' is one of the best starting hands. Raise again to build the pot while you’re ahead.';
    }
    g.seatName = seat; g.coached = true; return g;
  }
  function bestPre() { var g = preflop('fold'); return g.ok ? 'fold' : g.best; }
  function bestNow() {
    if (!T.board.length) { var b = bestPre(); return R.choices(T).filter(function (x) { return x.a === b; })[0]; }
    return sums().list.reduce(function (a, x) { return x.ev > a.ev ? x : a; });
  }
  async function liveAct(a) {
    if (!myTurn()) return;
    var g, me = V, x = R.choices(T).filter(function (o) { return o.a === a; })[0]; if (!x) return;
    V.busy = true;
    g = T.board.length ? R.gradePost(T, sums(), a) : preflop(a); g.coached = true;
    record(g, V);
    if (g.ok) kit.stamp(g.help ? '✓' : g.grade, DID[a]);
    else { kit.buzz(60); await kit.sheet(paper(g, '<button class="btn main wide" data-a="close">Continue</button>')); }
    if (me !== V) return;
    V.busy = false; V.hint = false; V.level = 0;
    R.act(T, a === 'half' || a === 'pot' ? 'raise' : a, x.amount); if (a !== 'fold' && a !== 'check') kit.sound('chip');
    liveRender(); await run();
  }
  /* The coach gives a little more each time you ask: what to think about, the numbers, then the play. */
  function askCoach() {
    if (!myTurn()) return;
    if (V.level >= 3) return coachSheet();
    V.level++; V.hint = true; render();
  }
  function coachText() {
    var me = T.players[0], owe = R.owes(T, me), lv = V.level, o, name, ps = R.pos(T, 0), best;
    if (!lv) return '';
    if (lv === 3) { best = bestNow(); return 'Best: <b>' + lower(label(best)) + '</b>. Tap for the reason.'; }
    if (!T.board.length) {
      name = P.className(me.cards[0], me.cards[1]);
      if (lv === 1) return T.raises ? (T.raises > 1 ? 'Two or more raises mean real strength. Is ' + name + ' one of the very best hands?' : T.players[T.aggressor].name + ' raised. Would ' + name + ' be happy to see a flop for ' + cash(owe) + '?') : 'Nobody has raised. Is ' + name + ' strong enough from the ' + R.POS[ps].toLowerCase() + '?';
      return T.raises > 1 ? 'Continue with tens or better, ace-king and suited ace-queen.' : T.raises ? (ps === 2 ? 'From the big blind, defend any pair, suited aces and most suited or connected high cards.' : 'Raise queens or better and ace-king. Call with pairs, suited high cards and ace-queen.') : 'The chart raises the top ' + Math.round(share(R.CHART[ps])) + '% of hands from here.';
    }
    o = sums(); var n = T.board.length < 5 ? P.outs(me.cards, T.board).length : 0, made = aHand(P.describe(P.rank(me.cards.concat(T.board))));
    if (lv === 1) return 'You have ' + made + (n && P.cat(P.rank(me.cards.concat(T.board))) < 4 ? ', with ' + plural(n, 'out') + ' to a straight or better' : '') + '. ' + (owe ? 'Is that enough for the price?' : 'Would worse hands call a bet?');
    return 'You win about <b>' + pc(o.win) + '</b> against ' + (o.rivals === 2 ? 'both of them' : o.rivals > 2 ? 'all ' + o.rivals + ' of them' : 'their likely hands') + '.' + (owe ? ' Calling needs <b>' + pc(o.need) + '</b>.' : '');
  }
  function coachSheet() {
    if (!myTurn()) return;
    V.level = 3; V.hint = true;
    var b = bestNow(), g = T.board.length ? R.gradePost(T, sums(), b.a) : preflop(b.a);
    render();
    kit.sheet('<h2>Coach: ' + lower(label(b)) + '</h2>' + (T.board.length ? why(g) + mixHtml(g.opt.mix, T.board.length === 5, g.who && g.toCall ? 'Hands ' + g.who + ' could have here' : g.rivals > 1 ? 'Hands the others could have, on average' : '') + bars(g) + '<p class="small dim">' + (T.board.length < 5 ? 'An estimate: it assumes no more betting after ' + STREET[T.board.length] + '.' : 'Worked out from thousands of simulated deals.') + '</p>' : '<p>' + (g.why || openWhy(g).replace(/<\/?p>/g, '')) + '</p>') +
      '<p class="small dim">The coach helped, so this decision won’t count toward your grade.</p><button class="btn main wide" data-a="close">Close</button>');
  }
  var TYPE = { tight: 'Tight', station: 'Station', aggro: 'Aggressive' };
  function renderLive() {
    var low = innerHeight <= 660, me = T && T.players[0], turn = T && myTurn();
    var h = bar('Your stack', T ? cash(me.stack) : '–', avgGrade(S.log.slice(-100)));
    if (!T) {
      $('screen').innerHTML = h + '<div class="page"><h1>Live table</h1><p>A six-player cash game. You sit down with ' + cash(R.BUY) + ' in play chips, and your stack carries over from hand to hand.</p><p><b>Ask the coach</b> whenever it’s your turn. The first tap gives a hint, the second the numbers, and the third the best play. Decisions it helps with aren’t graded.</p>' +
        '<div class="seg">' + [['ask', 'Coach when I ask'], ['on', 'Coach always on']].map(function (x) { return '<button data-a="pSet" data-k="coach" data-v="' + x[0] + '" class="' + (S.coach === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div><button class="btn main wide" data-a="vSit">Sit down</button><p class="small dim">For practice before you play. It can’t follow a real game, and most poker sites ban help while you play.</p></div>';
      return;
    }
    var fixed = 57 + 56 + 76 + (low ? 90 + 28 + 62 + 24 + 8 : 92 + 26 + 76 + 26 + 50), cw = Math.floor(Math.max(26, Math.min(66, (Math.min(innerWidth, 560) - 44) / 5, (innerHeight - fixed) / 2.85)));
    var started = V.on || V.over, from = V.newFrom; V.newFrom = undefined;
    h += '<div class="table pk lv" style="--cw:' + cw + 'px"><div class="foes">' + T.players.slice(1).map(function (p, i) {
      i++; var won = V.over && T.win.indexOf(i) >= 0;
      return '<div class="fo' + (started && p.folded ? ' out' : '') + (V.on && T.turn === i ? ' turn' : '') + (won ? ' won' : '') + '"><b>' + p.name + (started && T.btn === i ? ' <i class="db" aria-label="has the button">D</i>' : '') + '</b><small>' + TYPE[p.style] + '</small><div class="bc">' + (started && !p.folded ? cards(p.cards, !(V.over && T.shown)) : '') + '</div><span class="num">' + cash(p.stack) + '</span><em>' + (won ? 'Wins' : started ? p.last.replace(' blind', '') : '') + '</em></div>';
    }).join('') + '</div>';
    h += '<div><div class="cards">' + (started ? cards(T.board, false, from) : '') + slots(5 - (started ? T.board.length : 0)) + '</div><div class="pot num" style="margin-top:6px">' + (started ? kit.stack(R.pot(T), 4) + 'Pot ' + cash(R.pot(T)) : '') + '</div></div>';
    var say = turn && V.level ? '<button class="say" data-a="' + (V.level === 3 ? 'vWhy' : 'vCoach') + '">' + coachText() + '</button>' : '', owe = turn ? R.owes(T, me) : 0, msg;
    if (V.over) msg = liveResult();
    else if (turn) msg = say || (!T.board.length && !T.raises ? 'Raise or fold?' : owe ? cash(owe) + ' to call' : 'Your turn: check or bet') + '<span class="small dim">' + (T.aggressor > 0 ? T.players[T.aggressor].name + ' ' + (T.cur && T.raises === 1 && T.board.length ? 'bet' : 'raised') + ' to ' + cash(T.cur) + '.' : T.board.length ? 'Nobody has bet.' : 'Everyone has folded to you.') + ' Tap Coach if you’re stuck.</span>';
    else msg = V.on ? (me.folded ? 'You folded' : '<span class="small dim">' + (T.turn > 0 ? T.players[T.turn].name + ' is thinking' : 'Dealing') + '</span>') : me.stack ? 'Welcome back<span class="small dim">Your table is waiting.</span>' : 'You’re out of chips<span class="small dim">Buy in again to keep playing.</span>';
    h += '<div class="mid' + (V.over && me.net > 0 ? ' won' : '') + '" aria-live="polite">' + msg + '</div>';
    h += '<div class="seat' + (started && me.folded ? ' gone' : '') + '"><div class="cards">' + (started ? cards(me.cards, false, V.deal ? 0 : undefined) : slots(2)) + '</div><div class="tot num" style="margin-top:2px">' + (started ? R.POS[R.pos(T, 0)] + (T.board.length && !me.folded ? ', <b style="font-size:15px">' + lower(P.describe(P.rank(me.cards.concat(T.board)))) + '</b>' : '') : '') + '</div>' +
      (V.on ? '<button class="cbtn lc' + (V.level ? ' on' : '') + '" data-a="vCoach"' + (turn ? '' : ' disabled') + '>' + kit.ICON.coach + '<span>Coach</span></button>' : '') + '</div></div><div class="acts" style="min-height:0">';
    V.deal = false;
    if (V.on) {
      var best = turn && V.level === 3 ? bestNow().a : '', list = T.turn === 0 && !me.folded ? R.choices(T) : [];
      if (list.length && !T.board.length && !T.raises) list = list.filter(function (x) { return x.a !== 'call'; }); // raise or fold when first in
      h += '<div class="g">' + (list.length ? list.map(function (x) { return '<button class="btn' + (x.a === best ? ' main' : '') + '" data-a="vAct" data-v="' + x.a + '">' + label(x) + '</button>'; }).join('') : '<button class="btn" disabled>' + (me.folded ? 'Finishing the hand' : me.stack ? 'Waiting' : 'You’re all in') + '</button>') + '</div>';
    } else if (me.stack < 1) h += '<div class="g"><button class="btn" data-a="vLeave">Leave</button><button class="btn main" data-a="vTop">Buy in for ' + cash(R.BUY) + '</button></div>';
    else h += '<div class="g">' + (V.log.length ? '<button class="btn" data-a="vReview">Review</button>' : '<button class="btn" data-a="vLeave">Leave</button>') + (me.stack < 100 ? '<button class="btn" data-a="vTop">Top up</button>' : '') + '<button class="btn main" data-a="vDeal">' + (started ? 'Next hand' : 'Deal') + '</button></div>';
    $('screen').innerHTML = h + '</div>';
  }
  function liveResult() {
    var me = T.players[0], names = T.win.map(function (i) { return T.players[i].name; }), top = T.win[0], w = T.players[top];
    var head = me.net > 0 ? 'You win ' + cash(me.net) : me.net < 0 ? 'You lose ' + cash(-me.net) : me.folded ? 'You folded' : 'You break even';
    var line = T.shown ? (names.length > 1 ? names.join(' and ') + ' win' : top ? w.name + ' wins' : 'You win') + ' with ' + lower(P.describe(P.rank(w.cards.concat(T.board)))) : (top ? w.name + ' wins' : 'You win') + ' without a showdown';
    return head + '<span class="small dim">' + line + '.</span>';
  }
  /* ---------- drills ---------- */
  var DRILLS = {
    win: ['Who wins?', 'Read the board and name the winner.', 10], open: ['Starting hands', 'Raise or fold, from any seat.', 20],
    odds: ['Odds and outs', 'Work out the price and your chances.', 10], call: ['Call or fold', 'They’re all in. Do you have the price?', 10]
  };
  var D = null, L = null;
  function choices(right, pool) {
    var out = [right]; pool = pool.filter(function (x) { return x !== right; });
    while (out.length < 4) out.push(pool.splice(rnd(pool.length), 1)[0]);
    return out.sort(function (a, b) { return a - b; });
  }
  function question(kind) {
    var d, a, b, i, board, hero;
    if (kind === 'win') {
      var want = rnd(6); // about one in six is a split pot
      do { d = P.shuffled(); board = d.slice(0, 5); a = P.rank(d.slice(5, 7).concat(board)); b = P.rank(d.slice(7, 9).concat(board)); } while ((a === b) !== (want === 0) || a !== b && P.cat(a) + P.cat(b) < 2);
      return { stage: '<p class="lbl">Board</p><div class="cards">' + cards(board) + '</div><div class="duo" style="margin-top:12px"><div><p class="lbl">Hand 1</p><div class="cards">' + cards(d.slice(5, 7)) + '</div></div><div><p class="lbl">Hand 2</p><div class="cards">' + cards(d.slice(7, 9)) + '</div></div></div>',
        ask: 'Which hand wins?', opts: ['Hand 1', 'Hand 2', 'Split pot'], a: a > b ? 0 : a < b ? 1 : 2, test: [a, b],
        why: 'Hand 1: ' + lower(P.describe(a)) + '. Hand 2: ' + lower(P.describe(b)) + '. ' + (a === b ? 'The best five cards are equal, so the pot is split.' : P.describe(a) === P.describe(b) ? 'They match, so the next highest card decides it.' : '') };
    }
    if (kind === 'open') {
      var miss = Object.keys(S.missed), name, seat;
      if (miss.length && rnd(3) === 0) { i = miss[rnd(miss.length)].split('|'); name = i[0]; seat = +i[1]; }
      else { seat = rnd(4); var near = rnd(3) > 0; do { d = P.shuffled(); name = P.className(d[0], d[1]); } while (near && Math.abs(P.TIER[name] - seat - 0.5) > 1); }
      do { d = P.shuffled(); } while (P.className(d[0], d[1]) !== name);
      var up = P.opens(name, seat);
      return { stage: '<div class="cards" style="--cw:76px">' + cards(d.slice(0, 2)) + '</div><div class="seats" style="margin-top:14px">' + P.SEATS.map(function (s, i) { return '<i class="' + (i === seat ? 'on' : i < seat ? 'out' : '') + '">' + (i === seat ? 'You: ' + s[1] : s[0]) + '</i>'; }).join('') + '</div>',
        ask: 'Everyone folds to you. Raise or fold?', opts: ['Fold', 'Raise'], a: up ? 1 : 0, name: name, seat: seat, why: openWhy({ name: name, seat: seat, best: up ? 'raise' : 'fold' }).replace(/<\/?p>/g, '') };
    }
    if (kind === 'call') {
      var x = P.allinSpot(rnd(2) === 0), s = x.s, call = x.opt.win > x.opt.need, g = { opt: x.opt, toCall: s.toCall, pot: s.pot, best: call ? 'call' : 'fold' };
      return { stage: '<p class="lbl"><b style="color:var(--text)">' + s.style.name + '</b>. ' + s.style.read + '</p><div class="cards">' + cards(s.board) + '</div><p class="lbl">Your hand</p><div class="cards">' + cards(s.hero) + '</div>',
        ask: 'The pot was ' + cash(x.before) + '. They bet ' + cash(s.toCall) + ' and are all in. Call or fold?', opts: ['Fold', 'Call'], a: call ? 1 : 0, spot: x,
        why: why(g).replace(/<\/?p>/g, '') + ' On average a call ' + (call ? 'makes ' : 'loses ') + '<b>' + cash(Math.abs(x.opt.list[1].ev)) + '</b>.', more: '<div class="report">' + mixHtml(x.opt.mix, s.board.length === 5) + '</div>' };
    }
    i = rnd(3);
    if (i === 0) {
      var pot = 10 * (2 + rnd(19)), f = [[1, 3], [1, 2], [2, 3], [3, 4], [1, 1], [2, 1]][rnd(6)]; pot = Math.round(pot / 12) * 12 || 12;
      var bet = pot * f[0] / f[1], need = Math.round(bet / (pot + 2 * bet) * 100);
      return { stage: '<div class="mid" style="font-size:26px">Pot ' + cash(pot) + '<br>They bet ' + cash(bet) + '</div>', ask: 'How often must you win for a call to break even?', opts: choices(need, [20, 25, 29, 30, 33, 40, 50].filter(function (v) { return Math.abs(v - need) > 2; })).map(function (v) { return v + '%'; }), val: need + '%',
        why: 'You pay ' + cash(bet) + '. With your call the pot is ' + cash(pot) + ' + ' + cash(bet) + ' + ' + cash(bet) + ' = ' + cash(pot + 2 * bet) + '. ' + cash(bet) + ' ÷ ' + cash(pot + 2 * bet) + ' is about ' + need + '%.' };
    }
    var len = 3 + rnd(2), n;
    do { d = P.shuffled(); hero = d.slice(0, 2); board = d.slice(2, 2 + len); n = P.outs(hero, board).length; } while (P.cat(P.rank(hero.concat(board))) >= 4 || n < 4 || P.outs([], board).length || (i === 2 && !P.isDraw(hero[0], hero[1], board)));
    var stage = '<p class="lbl">' + (len === 3 ? 'Flop' : 'Turn') + '</p><div class="cards">' + cards(board) + '</div><p class="lbl">Your hand</p><div class="cards">' + cards(hero) + '</div>';
    if (i === 1) return { stage: stage, ask: 'How many cards would give you a straight or better on the next card?', opts: choices(n, [4, 7, 8, 9, 10, 12, 15, 6]).map(String), val: String(n), test: [hero, board], why: 'The cards are ' + cardsText(P.outs(hero, board).sort(function (a, b) { return b - a; })) + '. That’s ' + n + ' outs.' };
    var two = len === 3, p = Math.round(P.hit(n, two ? 2 : 1) * 100), rule = n * (two ? 4 : 2);
    return { stage: stage, ask: 'You have ' + n + ' outs to a straight or better. About how often do you hit ' + (two ? 'by the river?' : 'on the river?'), opts: choices(p, [6, 13, 20, 28, 35, 42, 50, 58, 68].filter(function (v) { return Math.abs(v - p) > 5; })).map(function (v) { return v + '%'; }), val: p + '%', test: [hero, board],
      why: n + ' outs hit ' + p + '% of the time. Shortcut: outs × ' + (two ? 4 + ' with two cards to come' : 2 + ' with one card to come') + ' gives ' + rule + '%.' + (two && n > 8 ? ' It runs a little high with many outs.' : '') };
  }
  function next() { D.q = question(D.kind); if (D.q.val !== undefined) D.q.a = D.q.opts.indexOf(D.q.val); D.picked = null; render(); $('screen').scrollTop = 0; }
  function startDrill(k) { L = null; D = { kind: k, i: 0, right: 0, n: DRILLS[k][2] }; tab = 'learn'; next(); }
  function pick(v) {
    if (!D || D.picked !== null || D.done) return;
    D.picked = +v; var ok = D.picked === D.q.a;
    if (ok) { D.right++; kit.sound('right'); } else kit.buzz(40);
    if (D.kind === 'open') noteOpen({ name: D.q.name, seat: D.q.seat, ok: ok });
    save(); render(); $('screen').scrollTop = $('screen').scrollHeight;
  }
  function nextQ() {
    if (!D || D.picked === null) return;
    if (++D.i < D.n) return next();
    var r = S.drills[D.kind] || (S.drills[D.kind] = { best: 0, runs: 0 }); r.runs++; r.last = D.right / D.n; r.best = Math.max(r.best, r.last); save();
    D.done = true; render(); $('screen').scrollTop = 0;
  }
  function renderDrill() {
    var q = D.q, done = D.picked !== null;
    if (D.done) {
      $('screen').innerHTML = '<div class="page"><h1>' + D.right + ' of ' + D.n + ' right</h1><p class="dim">' + (D.right === D.n ? 'Perfect. Try the next drill.' : D.right >= D.n * 0.8 ? 'Strong result. One more run will lock it in.' : 'Read the lesson again, then take another run.') + '</p><button class="btn main wide" data-a="pDrill" data-v="' + D.kind + '">Go again</button><button class="btn wide" data-a="pQuit">Back to Learn</button></div>';
      return;
    }
    $('screen').innerHTML = '<div class="bar"><div><span>' + DRILLS[D.kind][0] + '</span><b class="num">' + (D.i + 1) + ' of ' + D.n + '</b></div><div><span>Right</span><b class="num">' + D.right + '</b></div><button class="btn small" style="min-height:44px;padding:0 14px" data-a="pQuit">Quit</button></div><div class="stage quiz">' + q.stage + '</div>' +
      '<div class="page" style="padding-top:16px"><p style="font-size:18px">' + q.ask + '</p><div class="pick2">' + q.opts.map(function (o, i) { return '<button class="btn' + (done ? (i === q.a ? ' yes' : i === D.picked ? ' no' : '') : '') + '" data-a="pPick" data-v="' + i + '"' + (done ? ' disabled' : '') + '>' + o + '</button>'; }).join('') + '</div>' +
      (done ? '<div class="tbl" aria-live="polite"><p><b>' + (D.picked === q.a ? 'Right. ' : 'Not quite. ') + '</b>' + q.why + '</p></div>' + (q.more || '') + '<button class="btn main wide" data-a="pNext">' + (D.i + 1 < D.n ? 'Next' : 'See result') + '</button>' : '') + '</div>';
  }

  /* ---------- lessons ---------- */
  var BOOK = window.PokerLessons, LESSONS = [], FINAL = 20;
  BOOK.LEVELS.forEach(function (v, n) { v.l.forEach(function (l) { l.level = n; LESSONS.push(l); }); });
  var isDone = function (l) { return S.done[l.id] !== undefined; }, doneCount = function () { return LESSONS.filter(isDone).length; };
  var CHECK = '<svg class="ck" viewBox="0 0 24 24" role="img" aria-label="Finished"><circle cx="12" cy="12" r="11"/><path d="M7 12.500l3.500 3.500L17 9"/></svg>';
  /* Cards beside a lesson page or question: labelled groups, two-card hands side by side, and what they make. */
  function exhibit(text) {
    if (!text) return '';
    var parts = text.split(';'), last = parts[parts.length - 1], name = last[0] === '=' ? parts.pop() : '', g = parts.map(function (x) { var k = x.split(':'); return { t: k[0], c: P.parse(k[1]) }; });
    var box = function (x) { return '<div><p class="lbl">' + x.t + '</p><div class="cards">' + cards(x.c) + '</div></div>'; }, rows = [], row = [];
    g.forEach(function (x) { var w = row.reduce(function (a, y) { return a + y.c.length; }, 0); if (row.length && (w + x.c.length > 5 || (x.c.length > 2) !== (row[0].c.length > 2) && !/Turn|River/.test(x.t))) { rows.push(row); row = []; } row.push(x); });
    rows.push(row);
    var made = function (own, board) { return aHand(P.describe(P.rank(own.c.concat.apply(own.c, board.map(function (b) { return b.c; }))))); };
    return '<div class="stage quiz ex">' + rows.map(function (r) { return '<div class="duo">' + r.map(box).join('') + '</div>'; }).join('') +
      (name === '=' ? '<p class="made">You have <b>' + made(g[0], g.slice(1)) + '</b></p>' : name === '==' ? '<p class="made">' + g[0].t + ': <b>' + made(g[0], g.slice(2)) + '</b><br>' + g[1].t + ': <b>' + made(g[1], g.slice(2)) + '</b></p>' : '') + '</div>';
  }
  function mixUp(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = rnd(i + 1), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function startTest() {
    var list = L.final ? mixUp(LESSONS.reduce(function (a, l, i) { return a.concat(l.q.map(function (q) { return { q: q, i: i }; })); }, [])).slice(0, FINAL) : LESSONS[L.i].q.map(function (q) { return { q: q, i: L.i }; });
    L.test = list.map(function (x) { return { q: x.q, i: x.i, o: mixUp([x.q[1]].concat(x.q[2])) }; }); L.n = 0; L.right = 0; L.picked = null; L.over = false; L.missed = []; render(); $('screen').scrollTop = 0;
  }
  function openLesson(v) { D = null; L = { i: +v, p: 0 }; tab = 'learn'; render(); $('screen').scrollTop = 0; }
  function lessonPick(v) {
    if (!L || !L.test || L.over || L.picked !== null) return;
    var t = L.test[L.n]; L.picked = t.o[+v];
    if (L.picked === t.q[1]) { L.right++; kit.sound('right'); } else { kit.buzz(40); if (L.missed.indexOf(t.i) < 0) L.missed.push(t.i); }
    render(); $('screen').scrollTop = $('screen').scrollHeight;
  }
  function lessonNext() {
    if (!L || !L.test || L.picked === null) return;
    L.picked = null;
    if (++L.n >= L.test.length) {
      L.over = true;
      if (L.final) S.final = Math.max(S.final || 0, L.right); else S.done[LESSONS[L.i].id] = Math.max(S.done[LESSONS[L.i].id] || 0, L.right);
      save(); kit.sound('win');
    }
    render(); $('screen').scrollTop = 0;
  }
  function lessonBar(small, big) { return '<div class="bar"><div><span>' + small + '</span><b>' + big + '</b></div><button class="btn small" style="min-height:44px;padding:0 14px" data-a="pQuit">Close</button></div>'; }
  function renderTest() {
    var l = LESSONS[L.i], title = L.final ? 'Final test' : 'Lesson ' + (L.i + 1) + ' test';
    if (L.over) {
      var all = L.right === L.test.length, next = L.final ? -1 : LESSONS.findIndex(function (x, i) { return i > L.i && !isDone(x); });
      $('screen').innerHTML = '<div class="page">' + (L.final ? '' : '<div class="fin">' + CHECK + '<span>Lesson finished</span></div>') + '<h1>' + L.right + ' of ' + L.test.length + ' right</h1><p>' + (L.final ? (L.right >= L.test.length * 0.8 ? 'You know this course well. Now practice at the live table until it feels automatic.' : 'Good practice. Go over the lessons below, then try again.') : '<b>' + l.t + '</b> is checked off. ' + (all ? 'You got everything right.' : 'Read it again any time, or retake the test for a better score.')) + '</p>' +
        (L.final && L.missed.length ? '<div><h2 style="margin-bottom:10px">Worth another look</h2>' + L.missed.slice().sort(function (a, b) { return a - b; }).map(lessonRow).join('') + '</div>' : '') +
        (next >= 0 ? '<button class="btn main wide" data-a="pLesson" data-v="' + next + '">Next: ' + LESSONS[next].t + '</button>' : '') + (!L.final && l.d ? '<button class="btn wide" data-a="pDrill" data-v="' + l.d + '">Practice: ' + DRILLS[l.d][0].replace('?', '') + '</button>' : '') +
        '<button class="btn wide" data-a="pTest">' + (L.final ? 'Take it again' : 'Retake the test') + '</button><button class="btn wide" data-a="pQuit">Back to Learn</button></div>';
      return;
    }
    var t = L.test[L.n], done = L.picked !== null;
    $('screen').innerHTML = lessonBar(title, 'Question ' + (L.n + 1) + ' of ' + L.test.length) + exhibit(t.q[4]) + '<div class="page"><p style="font-size:19px;font-weight:600">' + t.q[0] + '</p><div class="opts">' +
      t.o.map(function (o, i) { return '<button class="btn wide' + (done ? (o === t.q[1] ? ' yes' : o === L.picked ? ' no' : '') : '') + '" data-a="pAnswer" data-v="' + i + '"' + (done ? ' disabled' : '') + '>' + o + '</button>'; }).join('') + '</div>' +
      (done ? '<div class="tbl" aria-live="polite"><p><b>' + (L.picked === t.q[1] ? 'Right. ' : 'Not quite. ') + '</b>' + t.q[3] + '</p></div><button class="btn main wide" data-a="pNextQ">' + (L.n + 1 < L.test.length ? 'Next question' : 'Finish') + '</button>' : '') + '</div>';
  }
  function lessonRow(i) {
    var l = LESSONS[i], ok = isDone(l);
    return '<button class="card7' + (ok ? ' ok' : '') + '" data-a="pLesson" data-v="' + i + '"><span><b>' + (i + 1) + '. ' + l.t + '</b><small>' + l.s + '</small></span>' + (ok ? '<span class="num">' + S.done[l.id] + '/' + l.q.length + '</span>' + CHECK : '') + '</button>';
  }
  function renderLearn() {
    if (D) return renderDrill();
    if (L && (L.test)) return renderTest();
    if (L) {
      var l = LESSONS[L.i], p = l.p[L.p];
      $('screen').innerHTML = lessonBar('Lesson ' + (L.i + 1) + ', page ' + (L.p + 1) + ' of ' + l.p.length, l.t) + exhibit(p[2]) +
        '<div class="page" style="flex:1 0 auto"><div class="dots" aria-hidden="true">' + l.p.map(function (x, i) { return '<i' + (i <= L.p ? ' class="on"' : '') + '></i>'; }).join('') + '</div><h1>' + p[0] + '</h1><div style="font-size:18px">' + p[1] + '</div></div>' +
        '<div class="acts" style="min-height:0"><div class="g">' + (L.p ? '<button class="btn" data-a="pBack">Back</button>' : '') + '<button class="btn main" data-a="pPage">' + (L.p + 1 < l.p.length ? 'Next' : 'Take the test') + '</button></div></div>';
      return;
    }
    var n = doneCount(), next = LESSONS.findIndex(function (x) { return !isDone(x); }), at = 0;
    $('screen').innerHTML = '<div class="page"><h1>Learn poker</h1><div class="hero"><p class="small">' + n + ' of ' + LESSONS.length + ' lessons finished</p><div class="meter" style="margin:8px 0 12px"><i style="width:' + n / LESSONS.length * 100 + '%"></i></div><h2>' + (next < 0 ? 'You finished the course' : LESSONS[next].t) + '</h2>' +
      (next < 0 ? '<button class="btn main wide" data-a="pFinal">Take the final test</button>' : '<button class="btn main wide" data-a="pLesson" data-v="' + next + '">' + (n ? 'Continue with lesson ' + (next + 1) : 'Start lesson 1') + '</button>') + '</div>' +
      BOOK.LEVELS.map(function (v, k) { var from = at; at += v.l.length; return '<div><div class="row"><h2>Level ' + (k + 1) + ': ' + v.t + '</h2><span class="dim small num" style="flex:none">' + v.l.filter(isDone).length + '/' + v.l.length + '</span></div><p class="dim small" style="margin:2px 0 10px">' + v.s + '</p>' + v.l.map(function (l, i) { return lessonRow(from + i); }).join('') + '</div>'; }).join('') +
      '<div><h2 style="margin-bottom:10px">Test and look up</h2><button class="card7" data-a="pFinal"><span><b>Final test</b><small>' + FINAL + ' questions from every lesson</small></span><span class="num">' + (S.final === undefined ? '' : 'Best ' + S.final + '/' + FINAL) + '</span></button><button class="card7" data-a="pWords"><span><b>Poker words</b><small>' + BOOK.WORDS.length + ' terms in plain English</small></span></button></div>' +
      '<div><h2 style="margin-bottom:10px">Drills</h2>' + Object.keys(DRILLS).map(function (k) { var r = S.drills[k]; return '<button class="card7" data-a="pDrill" data-v="' + k + '"><span><b>' + DRILLS[k][0] + '</b><small>' + DRILLS[k][1] + '</small></span><span class="num">' + (r ? 'Best ' + pc(r.best) : DRILLS[k][2] + ' questions') + '</span></button>'; }).join('') + '</div></div>';
  }
  function page() {
    if (!L || L.test) return;
    if (++L.p < LESSONS[L.i].p.length) { render(); $('screen').scrollTop = 0; return; }
    startTest();
  }
  function words() {
    kit.sheet('<h2>Poker words</h2><dl class="words">' + BOOK.WORDS.slice().sort(function (a, b) { return a[0].localeCompare(b[0]); }).map(function (w) { return '<dt>' + w[0] + '</dt><dd>' + w[1] + '</dd>'; }).join('') + '</dl><button class="btn main wide" data-a="close">Close</button>');
  }

  /* ---------- starting hand chart ---------- */
  var seatView = 3;
  function renderHands() {
    var g = '';
    for (var r = 12; r >= 0; r--) for (var c = 12; c >= 0; c--) {
      var n = P.RANK[Math.max(r, c)] + P.RANK[Math.min(r, c)] + (r === c ? '' : r > c ? 's' : 'o');
      g += '<button data-a="pHand" data-v="' + n + '" class="' + (P.TIER[n] === seatView && seatView ? 'n' : P.opens(n, seatView) ? 'o' : '') + '" aria-label="' + n + (P.opens(n, seatView) ? ', raise' : ', fold') + '">' + n.slice(0, 2) + '</button>';
    }
    $('screen').innerHTML = '<div class="page" style="padding-left:10px;padding-right:10px"><h1>Starting hands</h1><p class="dim">What to raise when everyone before you has folded.</p><div class="seg">' + P.SEATS.map(function (s, i) { return '<button data-a="pSeat" data-v="' + i + '" class="' + (i === seatView ? 'on' : '') + '">' + ['First seat', 'Hijack', 'Cutoff', 'Button'][i] + '</button>'; }).join('') + '</div>' +
      '<div class="grid13">' + g + '</div><div class="key"><span><i style="background:#8CCDB0"></i>Raise</span>' + (seatView ? '<span><i style="background:#D9BC74"></i>Raise, new in this seat</span>' : '') + '<span><i style="background:#1F3B42"></i>Fold</span></div>' +
      '<p>' + P.SEATS[seatView][1] + ' raises <b>' + Math.round(share(seatView)) + '%</b> of hands. Above the diagonal both cards share a suit, and below it they don’t.</p><p class="small dim">A simple starter chart for a six-player table, not a computer solution. Experts differ on the closest hands.</p></div>';
  }
  function handSheet(n) {
    var t = P.TIER[n];
    kit.sheet('<h2>' + n + '</h2><p>' + (t === 0 ? 'Raise from every seat.' : t < 4 ? 'Raise from the ' + P.SEATS[t][1].toLowerCase() + (t < 3 ? ' or later' : ' only') + '. Fold in earlier seats.' : 'Fold from every seat.') + '</p><p class="dim">' + (n.length === 2 ? 'A pair: 6 ways to be dealt it.' : n[2] === 's' ? 'Both cards one suit: 4 ways to be dealt it.' : 'Different suits: 12 ways to be dealt it.') + '</p><button class="btn main wide" data-a="close">Close</button>');
  }

  /* ---------- report ---------- */
  function renderReport() {
    var row = function (k) { var l = S.log.filter(function (x) { return x.k === k; }), g = avgGrade(l); return '<tr><td>' + k + '</td><td class="num">' + (l.length ? Math.round(l.filter(function (x) { return x.s === 100; }).length / l.length * 100) + '% right' : 'No hands yet') + '</td><td class="g' + g.charAt(0) + '">' + g + '</td></tr>'; };
    var leaks = Object.keys(S.leaks).sort(function (a, b) { return S.leaks[b].cost - S.leaks[a].cost || S.leaks[b].n - S.leaks[a].n; });
    $('screen').innerHTML = '<div class="page"><div class="row"><h1>Report card</h1><button class="icon" data-a="pSettings" aria-label="Settings">' + kit.ICON.gear + '</button></div><div class="report"><div class="row"><div><h2>Your decisions</h2><p class="dim num">' + plural(S.n, 'decision') + (S.n ? ', ' + Math.round(S.right / S.n * 100) + '% right' : '') + (S.helped ? '<br>' + S.helped + ' with the odds shown' : '') + '</p></div>' + kit.mark(avgGrade(S.log)) + '</div><table>' + ['Starting hands', 'Checked to you', 'Facing a bet'].map(row).join('') + '</table></div>' +
      '<div><h2>Results</h2><p style="margin-top:6px">Over ' + plural(S.hands, 'hand') + ' you’re ' + (S.net < 0 ? 'down' : 'up') + ' <b class="num">' + cash(Math.abs(S.net)) + '</b> in play money. Luck moves this a lot, so trust your grade first.</p>' + (S.liveHands ? '<p style="margin-top:6px">At the live table: <b class="num">' + (S.liveNet < 0 ? '' : '+') + cash(S.liveNet) + '</b> over ' + plural(S.liveHands, 'hand') + '.</p>' : '') + '</div>' +
      '<div><h2>Your leaks</h2>' + (leaks.length ? leaks.map(function (k) { var l = S.leaks[k]; return '<div class="log" style="border-color:var(--line)"><span>' + P.LEAKS[k] + '</span><span class="dim small num" style="flex:none">' + plural(l.n, 'time') + (l.cost >= 1 ? ', ' + cash(l.cost) : '') + '</span></div>'; }).join('') : '<p class="dim" style="margin-top:6px">None yet. Mistakes at the table are sorted here by what they cost.</p>') + '</div>' +
      '<div><h2>Course</h2><p style="margin-top:6px">' + doneCount() + ' of ' + LESSONS.length + ' lessons finished' + (S.final === undefined ? '' : ', final test best ' + S.final + ' of ' + FINAL) + '.</p></div><div><h2>Drills</h2>' + Object.keys(DRILLS).map(function (k) { var r = S.drills[k]; return '<button class="log" style="border-color:var(--line)" data-a="pDrill" data-v="' + k + '"><span>' + DRILLS[k][0] + '</span><span class="dim small num" style="flex:none">' + (r ? 'Last ' + pc(r.last) + ', best ' + pc(r.best) : 'Not tried') + '</span></button>'; }).join('') + '</div></div>';
  }

  /* ---------- settings and help ---------- */
  function settingsHtml() {
    var seg = function (k, now, list) { return '<div class="seg" style="flex-wrap:wrap">' + list.map(function (x) { return '<button data-a="pSet" data-k="' + k + '" data-v="' + x[0] + '" class="' + (String(now) === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div>'; };
    return '<h2>Settings</h2><div><p class="small dim" style="margin-bottom:6px">Opponent in Play, from the next hand</p>' + seg('foe', S.foe, [['mix', 'Mixed'], ['tight', 'Tight'], ['station', 'Station'], ['aggro', 'Aggressive']]) + '</div><div><p class="small dim" style="margin-bottom:6px">Coach at the live table</p>' + seg('coach', S.coach, [['ask', 'When I ask'], ['on', 'Always on']]) + '</div><div><p class="small dim" style="margin-bottom:6px">Sound</p>' + seg('sound', S.sound, [['true', 'On'], ['false', 'Off']]) + '</div>' +
      '<button class="btn wide" data-a="pHelp">How it works</button><button class="btn wide" data-a="pReset">Reset all progress</button><button class="btn main wide" data-a="close">Done</button>';
  }
  function helpHtml(first) {
    return '<h2>' + (first ? 'Welcome to the poker trainer' : 'How it works') + '</h2><p>Play hands against one opponent. After each decision you see how often you win, the price you’re getting and what your choice costs on average.</p><ul class="lst"><li>Opponents have fixed styles, so their likely hands can be worked out. Real players are less predictable.</li><li>They act first and never re-raise. You choose from two bet sizes or one raise.</li><li>River numbers are exact against these opponents. Flop and turn numbers assume no more betting, so near-ties count as right.</li><li>Play gives you more playable hands, and more callers, than a real table. Don’t expect these results there.</li><li>Live deals real random hands at a six-player table, with a coach you can ask. Its numbers come from thousands of simulated deals, so they can be a point or so off.</li></ul>' +
      (first ? '<p>New to poker? Start with the lessons in Learn.</p>' : '<p>Mistakes are graded by their cost as a share of the pot: B under 7%, C under 15%, D under 30%, F above that.</p>') + '<button class="btn main wide" data-a="close">' + (first ? 'Start' : 'Close') + '</button>';
  }

  /* ---------- navigation ---------- */
  var tab = 'play', TABS = [['play', 'Play', 'play'], ['live', 'Live', 'live'], ['learn', 'Learn', 'learn'], ['hands', 'Hands', 'chart'], ['report', 'Report', 'report']];
  function render() {
    ({ play: renderTable, live: renderLive, learn: renderLearn, hands: renderHands, report: renderReport })[tab]();
    $('nav').innerHTML = TABS.map(function (t) { return '<button data-a="pTab" data-v="' + t[0] + '" class="' + (tab === t[0] ? 'on' : '') + '"' + (tab === t[0] ? ' aria-current="page"' : '') + '>' + kit.ICON[t[2]] + t[1] + '</button>'; }).join('');
  }
  function go(t) { if (t !== 'learn' || tab === 'learn') { D = null; L = null; } tab = t; render(); $('screen').scrollTop = 0; }
  function welcome() { if (!S.intro) { S.intro = true; save(); kit.sheet(helpHtml(true)); } }
  window.__poker = { get S() { return S; }, get G() { return G; }, get D() { return D; }, get tab() { return tab; }, get L() { return L; }, get T() { return T; }, get V() { return V; }, pace: function (ms) { PACE = ms; }, nextLive: function (d, btn, styles) { liveDeck = { cards: d, btn: btn, styles: styles }; }, LESSONS: LESSONS, question: question, next: function (cards, seat, foe) { deck = { cards: P.parse(cards), seat: seat, foe: foe }; } };
  var DO = {
    close: function () { kit.closeSheet(); },
    pTab: go, pAct: act, pOdds: odds, pReview: review, pPick: pick, pNext: nextQ, pPage: page, pHand: handSheet,
    pDeal: function (v, el) { if (G.phase === 'over' && Date.now() - G.endedAt < 500) return; if (G.phase === 'idle' || G.phase === 'over') deal(); }, // a late tap must not skip the result
    pLog: function (v) { kit.sheet(paper(shownLog[+v], '<button class="btn main wide" data-a="close">Close</button>')); },
    pDrill: startDrill, pQuit: function () { D = L = null; render(); $('screen').scrollTop = 0; }, pLesson: openLesson, pBack: function () { if (L && L.p) { L.p--; render(); $('screen').scrollTop = 0; } }, pTest: startTest, pAnswer: lessonPick, pNextQ: lessonNext, pWords: words,
    pFinal: function () { D = null; L = { final: true, i: 0 }; startTest(); },
    vSit: sit, vDeal: function () { if (V.over && Date.now() - V.endedAt < 500) return; if (T && !V.on) liveHand(); }, vAct: liveAct, vCoach: askCoach, vWhy: coachSheet, vTop: topUp, vLeave: leaveTable, vReview: function () { kit.sheet('<h2>This hand</h2>' + logHtml(V.log)); },
    pSeat: function (v) { seatView = +v; render(); }, pSettings: function () { kit.sheet(settingsHtml()); }, pHelp: function () { kit.sheet(helpHtml()); },
    pSet: function (v, el) { if (el.getAttribute('data-k') === 'sound') { S.sound = v === 'true'; save(); kit.sound('right'); } else { S[el.getAttribute('data-k')] = v; save(); if (tab === 'live') render(); } $('sheet').innerHTML = settingsHtml(); },
    pReset: function (v, el) { if (el.dataset.sure) { S = fresh(); S.intro = true; save(); G = { phase: 'idle', log: [] }; T = null; V = { on: false, log: [] }; D = L = null; kit.closeSheet(); render(); } else { el.dataset.sure = 1; el.textContent = 'Tap again to erase everything'; el.style.color = 'var(--pen)'; } }
  };
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-a]');
    if (b && !b.disabled) DO[b.getAttribute('data-a')](b.getAttribute('data-v'), b);
    else if (e.target.id === 'scrim') kit.closeSheet();
  });
  addEventListener('resize', render);
  // Android's back button. True means it was used here; false leaves the app.
  window.onBack = function () {
    if (kit.isOpen()) { kit.closeSheet(); return true; }
    if (tab === 'learn' && L && !L.test && L.p) { L.p--; render(); return true; }
    if (tab === 'learn' && (D || L)) { D = L = null; render(); return true; }
    if (tab !== 'play') { go('play'); return true; }
    return false;
  };
  render(); welcome();
})();
