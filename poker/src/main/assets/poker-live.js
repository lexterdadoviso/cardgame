/* A six-player cash game: dealing, betting rounds, side pots, computer players, and the coach's sums.
   No screen code here. Player 0 is you. */
(function (root) {
  'use strict';
  var P = typeof module !== 'undefined' && module.exports ? require('./poker-engine.js') : root.PokerEngine;
  var N = 6, SB = 1, BB = 2, BUY = 200, OPEN = 6, MAX_RAISES = 3, STREETS = { 0: 'Before the flop', 3: 'Flop', 4: 'Turn', 5: 'River' };
  var NAMES = ['You', 'Ana', 'Ben', 'Carl', 'Dee', 'Eli'];
  var POS = ['Button', 'Small blind', 'Big blind', 'Under the gun', 'Hijack', 'Cutoff'], SHORT = ['BTN', 'SB', 'BB', 'UTG', 'HJ', 'CO'];
  var CHART = [3, 2, null, 0, 1, 2]; // which column of the starting chart each position uses when nobody has raised

  /* ---------- before the flop ---------- */
  var RE = { tight: P.range('QQ+,AKs'), aggro: P.range('TT+,AQs+,AKo,A5s-A4s'), station: P.range('KK+') };
  var VS3 = { tight: P.range('TT+,AQs+,AKo'), aggro: P.range('99+,AJs+,KQs,AQo+'), station: P.range('66+,ATs+,KJs+,AJo+,KQo') };
  var KINGS = P.range('KK+');
  function botOpen(style, pos, raises, name) {
    if (!raises) { var c = CHART[pos]; return P.TIER[name] <= Math.max(0, Math.min(3, c + (style === 'tight' ? -1 : style === 'aggro' ? 1 : 0))) ? 'raise' : 'fold'; }
    if (raises === 1) return RE[style][name] ? 'raise' : (style === 'aggro' && pos !== 2 ? P.STYLES.tight : P.STYLES[style]).call[name] ? 'call' : 'fold';
    return KINGS[name] ? 'raise' : VS3[style][name] ? 'call' : 'fold';
  }
  /* What the coach teaches against a raise. "either" hands are fine as a call or a raise. */
  var ADVICE = { raise: P.range('QQ+,AKs,AKo'), either: P.range('JJ,AQs'), call: P.range('22+,ATs+,A5s-A4s,KTs+,QTs+,JTs,T9s,98s,AQo+,KQo'),
    blind: P.range('22+,A2s+,K7s+,Q8s+,J8s+,T8s+,97s+,87s,76s,65s,54s,A9o+,KTo+,QTo+,JTo'), big: P.range('TT+,AQs+,AKo') };
  function adviseFacing(name, pos, raises, canRaise) {
    var a;
    if (raises === 1) a = ADVICE.raise[name] ? ['raise'] : ADVICE.either[name] ? ['call', 'raise'] : (pos === 2 ? ADVICE.blind : ADVICE.call)[name] ? ['call'] : ['fold'];
    else a = KINGS[name] ? ['raise', 'call'] : ADVICE.big[name] ? ['call'] : ['fold'];
    if (!canRaise) a = a.map(function (x) { return x === 'raise' ? 'call' : x; }).filter(function (x, i, l) { return l.indexOf(x) === i; });
    return a;
  }
  function gradeFacing(name, pos, raises, canRaise, chosen) {
    var good = adviseFacing(name, pos, raises, canRaise), ok = good.indexOf(chosen) >= 0, best = ok ? chosen : good[0], g = 'A+';
    var near = raises === 1 ? ADVICE.blind[name] : ADVICE.call[name];
    if (!ok) g = chosen === 'fold' ? (KINGS[name] || ADVICE.raise[name] ? 'F' : ADVICE.big[name] ? 'D' : 'C') : best === 'fold' ? (chosen === 'call' ? (near ? 'C' : 'D') : near ? 'D' : 'F') : chosen === 'call' ? 'B' : 'C';
    return { kind: 'face', name: name, pos: pos, raises: raises, chosen: chosen, best: best, ok: ok, grade: g, score: P.SCORE[g], loss: 0, leak: ok ? null : chosen === 'fold' ? 'tight' : best === 'fold' ? 'loose' : chosen === 'call' ? 'passive' : 'wild' };
  }

  /* ---------- the table ---------- */
  function newTable(styles) {
    return { btn: Math.floor(Math.random() * N), hand: 0, players: NAMES.map(function (n, i) { return { name: n, style: i ? styles[i - 1] : null, stack: BUY }; }) };
  }
  function pos(t, i) { return (i - t.btn + N) % N; }
  function pot(t) { return t.players.reduce(function (a, p) { return a + p.total; }, 0); }
  function live(t) { return t.players.filter(function (p) { return !p.folded; }); }
  function start(t, deck) {
    var d = deck || P.shuffled();
    t.btn = (t.btn + 1) % N; t.hand++; t.board = []; t.runout = d.slice(2 * N, 2 * N + 5); t.cur = BB; t.step = BB; t.raises = 0; t.over = false; t.win = null; t.shown = false; t.aggressor = -1; t.info = null;
    t.players.forEach(function (p, i) {
      if (i && p.stack < 40) p.stack = BUY; // computer players buy back in
      p.before = p.stack; p.cards = d.slice(i * 2, i * 2 + 2); p.bet = p.total = 0; p.folded = p.acted = false; p.last = ''; p.won = 0;
      p.w = i ? new Float64Array(1326).fill(1) : null; p.id = P.COMBOS.findIndex(function (c) { return p.cards.indexOf(c[0]) >= 0 && p.cards.indexOf(c[1]) >= 0; });
    });
    [SB, BB].forEach(function (b, k) { var p = t.players[(t.btn + 1 + k) % N]; put(p, Math.min(b, p.stack)); p.last = k ? 'Big blind' : 'Small blind'; });
    t.turn = -1; seek(t, (t.btn + 3) % N);
  }
  function put(p, n) { p.stack -= n; p.bet += n; p.total += n; }
  function owes(t, p) { return Math.min(t.cur - p.bet, p.stack); }
  /* A raise needs room under the cap, someone left to call it, and no shorter all-in since your last turn. */
  function canRaise(t, i) { var p = t.players[i]; return !p.acted && t.raises < MAX_RAISES && p.stack > owes(t, p) && t.players.some(function (o, k) { return k !== i && !o.folded && o.stack > 0; }); }
  function waiting(t, p) { return !p.folded && p.stack > 0 && (p.bet < t.cur || !p.acted); }
  function seek(t, from) {
    if (live(t).length === 1) return end(t);
    var able = live(t).filter(function (p) { return p.stack > 0; });
    for (var k = 0; k < N; k++) {
      var i = (from + k) % N, p = t.players[i];
      // Nobody left to bet against: only ask for chips that are owed.
      if (waiting(t, p) && (able.length > 1 || p.bet < t.cur)) { t.turn = i; return; }
    }
    t.turn = -1; // betting is finished: next() deals the next card
  }
  /* Deal the next street, or finish. */
  function next(t) {
    if (t.over || t.turn >= 0) return;
    if (t.board.length === 5) return end(t);
    t.board = t.runout.slice(0, t.board.length ? t.board.length + 1 : 3); t.cur = 0; t.step = BB; t.raises = 0; t.aggressor = -1; t.info = P.readBoard(t.board);
    t.players.forEach(function (p) { p.bet = 0; p.acted = false; if (!p.folded) { p.last = p.stack ? '' : 'All in'; if (p.w) p.w = P.clear(p.w, t.board); } });
    seek(t, (t.btn + 1) % N);
  }
  function raiseTo(t, i, size) { // size: fraction of the pot for a first bet
    var p = t.players[i], to = t.cur === 0 ? Math.max(BB, Math.round(pot(t) * size)) : !t.board.length && !t.raises ? OPEN : t.cur * 3;
    return Math.min(p.bet + p.stack, to);
  }
  /* move: fold, check, call or raise (with `to`, the total for this round). */
  function act(t, move, to) {
    var i = t.turn, p = t.players[i];
    if (move === 'fold') { p.folded = true; p.last = 'Fold'; }
    else if (move === 'check') p.last = 'Check';
    else if (move === 'call') { put(p, owes(t, p)); p.last = p.stack ? 'Call' : 'All in'; }
    else {
      var first = t.cur === 0, by = to - t.cur;
      put(p, to - p.bet); p.last = p.stack ? (first ? 'Bet ' : 'Raise ') + '$' + to : 'All in';
      if (by >= t.step) { t.step = by; t.players.forEach(function (o) { o.acted = false; }); }
      t.cur = to; t.raises++; t.aggressor = i;
    }
    p.acted = true; seek(t, (i + 1) % N);
  }
  function reraise(style, x) { return x > 0.93 ? (style === 'station' ? 0.2 : 0.4) : 0; }
  /* A computer player's turn. Their possible hands shrink to the ones that would have done the same. */
  function bot(t) {
    var i = t.turn, p = t.players[i], st = P.STYLES[p.style], owe = owes(t, p), up = canRaise(t, i), ps = pos(t, i), r = Math.random(), move, to, chance;
    if (!t.board.length) {
      var plan = function (k) { var m = botOpen(p.style, ps, t.raises, P.NAMES[k]); return m === 'raise' && !up ? 'call' : m; };
      move = plan(p.id); p.w = p.w.map(function (w, k) { return w && plan(k) === move ? w : 0; });
    } else {
      var n = t.info, f = owe / Math.max(1, pot(t) - owe);
      if (!owe) {
        chance = function (k) { var b = up ? st.bet(n.p[k], n.draw[k]) : 0; return { raise: b, check: 1 - b }; };
        move = r < chance(p.id).raise ? 'raise' : 'check';
      } else {
        chance = function (k) { var c = P.callChance(st, n.p[k], n.draw[k], f), x = up ? reraise(p.style, n.p[k]) : 0; return { fold: 1 - c, call: c * (1 - x), raise: c * x }; };
        var c = chance(p.id); move = r < c.raise ? 'raise' : r < c.raise + c.call ? 'call' : 'fold';
      }
      p.w = p.w.map(function (w, k) { return w && w * chance(k)[move]; });
    }
    if (move === 'raise') to = raiseTo(t, i, st.size);
    act(t, move, to);
  }
  /* Split every pot level between the best hands that paid into it. totals, folded and ranks are per player. */
  function settle(totals, folded, ranks) {
    var won = totals.map(function () { return 0; }), left = totals.slice(), last = [], any = true;
    while (any) {
      var low = Infinity, sum = 0, best = -1, who = [], i;
      for (i = 0; i < left.length; i++) if (left[i] > 0 && !folded[i] && left[i] < low) low = left[i];
      any = low < Infinity; if (!any) low = Math.max.apply(null, left);
      if (low <= 0) break;
      for (i = 0; i < left.length; i++) if (left[i] > 0) {
        if (!folded[i]) { if (ranks[i] > best) { best = ranks[i]; who = [i]; } else if (ranks[i] === best) who.push(i); }
        sum += Math.min(low, left[i]); left[i] -= Math.min(low, left[i]);
      }
      if (!who.length) who = last; // chips from folded players above everyone else's: they go with the last pot
      last = who;
      for (i = 0; i < who.length; i++) won[who[i]] += sum / who.length;
    }
    return won;
  }
  function end(t) {
    var l = live(t); t.turn = -1; t.over = true; t.shown = l.length > 1;
    var won = settle(t.players.map(function (p) { return p.total; }), t.players.map(function (p) { return p.folded; }), t.players.map(function (p) { return t.shown && !p.folded ? P.rank(p.cards.concat(t.board)) : 0; }));
    // Whole chips only: leftovers go to the winner nearest the button's left.
    var spare = 0; won = won.map(function (x) { var f = Math.floor(x + 1e-9); spare += x - f; return f; }); spare = Math.round(spare);
    for (var k = 1; spare > 0; k++) { var i = (t.btn + k) % N; if (won[i] > 0) { won[i]++; spare--; } }
    t.players.forEach(function (p, i) { p.won = won[i]; p.stack += won[i]; p.net = p.stack - p.before; });
    t.win = won.map(function (x, i) { return x > t.players[i].total || (x > 0 && t.players[i].net >= 0) ? i : -1; }).filter(function (i) { return i >= 0; });
  }

  /* ---------- the coach's sums ---------- */
  function choices(t) {
    var p = t.players[0], owe = owes(t, p), up = canRaise(t, 0), list = [];
    if (owe) list.push({ a: 'fold' }, { a: 'call', amount: owe, allin: owe === p.stack });
    else list.push({ a: 'check' });
    if (up) (t.cur ? [['raise', 0]] : [['half', 0.5], ['pot', 1]]).forEach(function (x) { var to = raiseTo(t, 0, x[1]); if (!list.some(function (y) { return y.amount === to; })) list.push({ a: x[0], amount: to, allin: to === p.bet + p.stack }); });
    return list;
  }
  /* Deal the rest of the hand out many times, with each opponent's cards drawn from what they could still hold.
     Everyone who owes chips calls or folds by their style, and then there is no more betting. */
  function analyse(t, runs) {
    var n = runs || 5000, me = t.players[0], opp = [], list = choices(t), owe = owes(t, me), now = pot(t), dead = me.cards.concat(t.board), i, k, s;
    for (k = 1; k < N; k++) if (!t.players[k].folded) opp.push(k); // seat order is acting order after you
    var dist = opp.map(function (o) { var w = P.clear(t.players[o].w, me.cards), ids = [], cum = [], a = 0; for (var q = 0; q < 1326; q++) if (w[q] > 0) { a += w[q]; ids.push(q); cum.push(a); } return { w: w, ids: ids, cum: cum, all: a }; });
    function pick(d) { var x = Math.random() * d.all, lo = 0, hi = d.ids.length - 1; while (lo < hi) { var m = lo + hi >> 1; if (d.cum[m] > x) hi = m; else lo = m + 1; } return d.ids[lo]; }
    var sums = list.map(function () { return { ev: 0, folds: 0, called: 0, n: 0 }; }), win = 0, used = new Uint8Array(52);
    var base = t.players.map(function (p) { return p.total; }), out0 = t.players.map(function (p) { return p.folded; });
    for (s = 0; s < n; s++) {
      var hands, ok = false, tries = 0;
      while (!ok && tries++ < 200) {
        used.fill(0); dead.forEach(function (c) { used[c] = 1; }); hands = []; ok = true;
        for (k = 0; k < opp.length && ok; k++) { var id = pick(dist[k]), c = P.COMBOS[id]; if (used[c[0]] || used[c[1]]) ok = false; else { used[c[0]] = used[c[1]] = 1; hands.push(id); } }
      }
      if (!ok) continue;
      var b = t.board.slice(); while (b.length < 5) { var x = Math.floor(Math.random() * 52); if (!used[x]) { used[x] = 1; b.push(x); } }
      var ranks = [P.rank(me.cards.concat(b)), 0, 0, 0, 0, 0], best = 0, tie = 1, dice = [];
      for (k = 0; k < opp.length; k++) { var v = ranks[opp[k]] = P.rank(P.COMBOS[hands[k]].concat(b)); if (v > best) best = v; if (v === ranks[0]) tie++; dice.push(Math.random()); }
      win += ranks[0] > best ? 1 : ranks[0] === best ? 1 / tie : 0;
      for (i = 0; i < list.length; i++) {
        var o = list[i], r = sums[i]; if (o.a === 'fold') continue;
        var add = o.a === 'check' ? 0 : o.a === 'call' ? owe : o.amount - me.bet, tot = base.slice(), out = out0.slice(), pool = now + add, cur = Math.max(t.cur, me.bet + add), stay = 0;
        tot[0] += add;
        for (k = 0; k < opp.length; k++) {
          var q = t.players[opp[k]], need = Math.min(cur - q.bet, q.stack);
          if (need > 0 && t.info && dice[k] >= P.callChance(P.STYLES[q.style], t.info.p[hands[k]], t.info.draw[hands[k]], need / Math.max(1, pool - need))) out[opp[k]] = true;
          else { if (need > 0) { tot[opp[k]] += need; pool += need; } stay++; }
        }
        r.ev += settle(tot, out, ranks)[0] - add;
        if (!stay) r.folds++; else { var hi = 0, eq = 1; for (k = 0; k < opp.length; k++) if (!out[opp[k]]) { if (ranks[opp[k]] > hi) hi = ranks[opp[k]]; if (ranks[opp[k]] === ranks[0]) eq++; } r.n++; r.called += ranks[0] > hi ? 1 : ranks[0] === hi ? 1 / eq : 0; }
      }
    }
    list.forEach(function (o, i) { o.ev = sums[i].ev / n; o.folds = sums[i].folds / n; o.called = sums[i].n ? sums[i].called / sums[i].n : 0; });
    // If you are short, you can only win chips you can match.
    var reach = t.players.reduce(function (a, p, i) { return a + Math.min(p.total, me.total + owe); }, 0);
    var who = t.aggressor > 0 && owe ? [opp.indexOf(t.aggressor)] : opp.map(function (x, i) { return i; }), mix = [0, 0, 0, 0];
    if (t.info) who.forEach(function (i) { P.mix(dist[i].w, t.info).forEach(function (x, j) { mix[j] += x / who.length; }); });
    return { list: list, win: win / n, need: owe ? owe / (reach + owe) : 0, mix: mix, rivals: opp.length, from: t.aggressor, reach: reach, draw: t.info ? P.isDraw(me.cards[0], me.cards[1], t.board) : false };
  }
  function gradePost(t, o, chosen) {
    var g = P.grade({ hero: t.players[0].cards, board: t.board, pot: o.reach, toCall: owes(t, t.players[0]), slack: t.board.length === 5 ? 0.025 : 0.04 }, o, chosen);
    g.live = true; g.rivals = o.rivals; g.who = o.from > 0 ? t.players[o.from].name : null; return g;
  }

  var api = { N: N, BUY: BUY, OPEN: OPEN, POS: POS, SHORT: SHORT, CHART: CHART, STREETS: STREETS, newTable: newTable, start: start, next: next, act: act, bot: bot, pos: pos, pot: pot, live: live, owes: owes, canRaise: canRaise, raiseTo: raiseTo,
    settle: settle, choices: choices, analyse: analyse, gradePost: gradePost, gradeFacing: gradeFacing, adviseFacing: adviseFacing, botOpen: botOpen, ADVICE: ADVICE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PokerLive = api;
})(this);
