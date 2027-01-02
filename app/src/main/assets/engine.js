/* Blackjack maths: hand totals, expected values, correct play, grading.
   No DOM here, so it runs in Node for tests as well as in the app.

   Cards are values 1..10 (1 = ace, 10 = ten/J/Q/K). EVs are in units of the
   original bet. For every starting composition we remove the visible cards from
   the shoe, solve the hand, and average by total: that is what a printed
   basic-strategy chart represents. */
(function (root) {
  'use strict';
  var NAMES = { H: 'Hit', S: 'Stand', D: 'Double', P: 'Split', R: 'Surrender' };

  function total(cards) {
    var t = 0, ace = false;
    for (var i = 0; i < cards.length; i++) { t += cards[i]; if (cards[i] === 1) ace = true; }
    return ace && t + 10 <= 21 ? { t: t + 10, soft: true } : { t: t, soft: false };
  }
  function add(t, soft, c) {
    if (c === 1) {
      if (t + 11 <= 21) return [t + 11, true];
      t += 1;
    } else t += c;
    if (t > 21 && soft) return [t - 10, false];
    return [t, soft];
  }

  /* decks: a full shoe of that many decks, or the cards left as counts by value (index 1 to 10). */
  function shoeProbs(removed, decks) {
    var n = [0], sum = 0, c;
    for (c = 1; c <= 10; c++) n[c] = typeof decks === 'number' ? (c === 10 ? 16 : 4) * decks : decks[c];
    removed.forEach(function (x) { n[x] = Math.max(0, n[x] - 1); });
    for (c = 1; c <= 10; c++) sum += n[c];
    return n.map(function (x) { return x / sum; });
  }

  /* Chance of the dealer finishing on 17..21 or busting. Index 0 is bust.
     peek: the dealer has already checked and does not have blackjack.
     No peek (no hole card): blackjack is still possible, held in index 6. It beats
     everything, and doubled and split bets lose to it too. */
  function dealerDist(up, p, h17, peek) {
    var memo = {};
    function go(t, soft) {
      if (t > 21) return [1, 0, 0, 0, 0, 0];
      if (t > 17 || (t === 17 && !(soft && h17))) {
        var d = [0, 0, 0, 0, 0, 0]; d[t - 16] = 1; return d;
      }
      var k = t * 2 + (soft ? 1 : 0);
      if (memo[k]) return memo[k];
      return (memo[k] = mix(t, soft, 0));
    }
    function mix(t, soft, banned) {
      var out = [0, 0, 0, 0, 0, 0], scale = banned ? 1 / (1 - p[banned]) : 1;
      for (var c = 1; c <= 10; c++) {
        if (c === banned) continue;
        var n = add(t, soft, c), d = go(n[0], n[1]);
        for (var i = 0; i < 6; i++) out[i] += p[c] * scale * d[i];
      }
      return out;
    }
    var other = up === 1 ? 10 : up === 10 ? 1 : 0, dist = mix(up === 1 ? 11 : up, up === 1, other);
    if (peek !== false || !other) return dist;
    return dist.map(function (x) { return x * (1 - p[other]); }).concat(p[other]);
  }
  /* dbl: 'any' two cards, or '9-11' for hard totals of 9 to 11 only. */
  function canDouble(dbl, t, soft) { return dbl !== '9-11' || (!soft && t >= 9 && t <= 11); }

  function solver(up, p, rules) {
    var dist = dealerDist(up, p, rules.h17, rules.peek), das = rules.das, memo = {};
    function stand(t) {
      if (t > 21) return -1;
      var ev = dist[0] - (dist[6] || 0);
      for (var i = 1; i < 6; i++) ev += t > i + 16 ? dist[i] : t < i + 16 ? -dist[i] : 0;
      return ev;
    }
    function hit(t, soft) {
      var ev = 0;
      for (var c = 1; c <= 10; c++) { var n = add(t, soft, c); ev += p[c] * best(n[0], n[1]); }
      return ev;
    }
    function best(t, soft) {
      if (t > 21) return -1;
      var k = t * 2 + (soft ? 1 : 0);
      if (memo[k] === undefined) memo[k] = Math.max(stand(t), t === 21 ? -1 : hit(t, soft));
      return memo[k];
    }
    function dbl(t, soft) {
      var ev = 0;
      for (var c = 1; c <= 10; c++) ev += p[c] * stand(add(t, soft, c)[0]);
      return 2 * ev;
    }
    function split(r) {
      function oneHand(again) {
        var ev = 0;
        for (var c = 1; c <= 10; c++) {
          var n = add(r === 1 ? 11 : r, r === 1, c), v;
          if (r === 1) v = stand(n[0]);                       // split aces get one card
          else {
            v = Math.max(best(n[0], n[1]), das && canDouble(rules.dbl, n[0], n[1]) ? dbl(n[0], n[1]) : -9);
            if (c === r && again !== undefined) v = Math.max(v, 2 * again);
          }
          ev += p[c] * v;
        }
        return ev;
      }
      return 2 * oneHand(r === 1 ? undefined : oneHand());
    }
    return { dist: dist, stand: stand, hit: hit, dbl: dbl, split: split };
  }

  function weight(a, b, decks) {
    var na = a === 10 ? 16 : 4, nb = b === 10 ? 16 : 4;
    return a === b ? na * (na * decks - 1) / decks : 2 * na * nb;
  }

  /* rules: { h17, surrender, das, peek: bool, decks: 1..8, bj: blackjack payout, dbl: 'any' | '9-11' } */
  function build(given) {
    var rules = { h17: true, surrender: false, das: true, decks: 6, bj: 1.5, peek: true, dbl: 'any' };
    for (var r in given) rules[r] = given[r];
    var acc = {}, table = {}, dealer = {}, edge = 0, wsum = 0;
    for (var up = 1; up <= 10; up++) {
      dealer[up] = dealerDist(up, shoeProbs([up], rules.decks), rules.h17, rules.peek);
      for (var a = 1; a <= 10; a++) for (var b = a; b <= 10; b++) {
        var h = total([a, b]), sv = solver(up, shoeProbs([a, b, up], rules.decks), rules);
        var ev = { S: sv.stand(h.t), H: sv.hit(h.t, h.soft), R: -0.5 };
        if (canDouble(rules.dbl, h.t, h.soft)) ev.D = sv.dbl(h.t, h.soft);
        var w = weight(a, b, rules.decks), nat = a === 1 && b === 10;
        if (!nat) {
          var k = (h.soft ? 'S' : 'H') + h.t;
          // A pair only stands in for its total when nothing else makes it.
          if (a !== b || h.t === 4 || h.t === 20 || (h.t === 12 && h.soft)) put(k + '-' + up, ev, w);
          if (a === b) {
            ev.P = sv.split(a);
            put('P' + a + '-' + up, ev, 1);
          }
        }
        var top = nat ? rules.bj : Math.max(ev.S, ev.H, ev.D === undefined ? -9 : ev.D, ev.P === undefined ? -9 : ev.P, rules.surrender ? -0.5 : -9);
        var upW = up === 10 ? 4 / 13 : 1 / 13;
        var bj = up === 1 ? 4 / 13 : up === 10 ? 1 / 13 : 0;
        // Without a peek, the plays' values already include losing to blackjack.
        edge += w * upW * (nat || rules.peek ? bj * (nat ? 0 : -1) + (1 - bj) * top : top);
        wsum += w * upW;
      }
    }
    function put(k, ev, w) {
      var o = acc[k] || (acc[k] = { w: 0 });
      o.w += w;
      for (var x in ev) o[x] = (o[x] || 0) + ev[x] * w;
    }
    for (var key in acc) {
      table[key] = {};
      for (var m in acc[key]) if (m !== 'w') table[key][m] = acc[key][m] / acc[key].w;
    }
    /* Drawing with replacement can flip near-ties when there are few decks.
       In those cells the published chart decides. */
    var pins = rules.decks === 1 ? [['P7-10', 'S']].concat(rules.das ? [] : [['P2-3', 'P']], rules.h17 ? [] : [['S18-1', 'S']]) :
      rules.decks === 2 ? [['S17-2', 'H']].concat(rules.das ? [['P6-7', 'P']] : []) : [];
    pins.forEach(function (p) {
      var ev = table[p[0]], top = Math.max(ev.H, ev.S, ev.D === undefined ? -9 : ev.D, ev.P === undefined ? -9 : ev.P);
      if (ev[p[1]] < top) ev[p[1]] = top + 1e-6;
    });
    return { rules: rules, table: table, dealer: dealer, edge: -edge / wsum };
  }

  /* ---------- a shoe that isn't reshuffled ----------
     left: cards still unseen, counts by value (index 1 to 10). */
  function shoeModel(rules, left, cards, up) {
    var p = shoeProbs([], left), sv = solver(up, p, rules), t = total(cards), ev = { S: sv.stand(t.t), H: sv.hit(t.t, t.soft), R: -0.5 };
    if (cards.length === 2) {
      if (canDouble(rules.dbl, t.t, t.soft)) ev.D = sv.dbl(t.t, t.soft);
      if (cards[0] === cards[1]) ev.P = sv.split(cards[0]);
    }
    return { rules: rules, p: p, dealer: sv.dist, ev: ev };
  }
  /* The chart play, unless the cards left make another play better by more than rounding noise. */
  function shoePlay(model, left, cards, up, allowed) {
    var key = cellKey(cards, up, allowed.indexOf('P') >= 0), base = bestOf(model.table[key], allowed), m = shoeModel(model.rules, left, cards, up), top = bestOf(m.ev, allowed);
    var table = {}, dealer = {}; table[key] = m.ev; dealer[up] = m.dealer;
    return { key: key, base: base, best: m.ev[top] - m.ev[base] > 0.003 ? top : base, ev: m.ev, model: { rules: m.rules, table: table, dealer: dealer, p: m.p } };
  }
  /* House edge on the next hand from the cards left. Negative means the player is ahead. */
  function shoeEdge(rules, left) {
    var n = 0, sum = 0, w = 0, a, b, up; for (a = 1; a <= 10; a++) n += left[a];
    for (up = 1; up <= 10; up++) {
      if (!left[up]) continue;
      var l = left.slice(); l[up]--; var p = shoeProbs([], l), sv = solver(up, p, rules), other = up === 1 ? 10 : up === 10 ? 1 : 0, bj = other ? p[other] : 0;
      for (a = 1; a <= 10; a++) for (b = a; b <= 10; b++) {
        var ways = a === b ? l[a] * (l[a] - 1) : 2 * l[a] * l[b]; if (ways <= 0) continue;
        ways *= left[up];
        var t = total([a, b]), v;
        if (t.t === 21) v = (1 - bj) * rules.bj;
        else {
          v = Math.max(sv.stand(t.t), sv.hit(t.t, t.soft), canDouble(rules.dbl, t.t, t.soft) ? sv.dbl(t.t, t.soft) : -9, a === b ? sv.split(a) : -9, rules.surrender ? -0.5 : -9);
          if (rules.peek) v = -bj + (1 - bj) * v;
        }
        sum += ways * v; w += ways;
      }
    }
    return -sum / w;
  }

  /* Where a hand sits on the chart. canSplit=false files a pair under its total. */
  function cellKey(cards, up, canSplit) {
    if (canSplit && cards.length === 2 && cards[0] === cards[1]) return 'P' + cards[0] + '-' + up;
    var h = total(cards);
    return (h.soft ? 'S' : 'H') + h.t + '-' + up;
  }

  function bestOf(ev, allowed) {
    var b = null;
    allowed.forEach(function (a) { if (ev[a] !== undefined && (b === null || ev[a] > ev[b])) b = a; });
    return b;
  }

  // Each score sits inside its own letter's band in letter(), so an average of one is unchanged.
  var SCORE = { 'A+': 100, B: 85, C: 75, D: 65, F: 0 };
  function gradeLoss(loss) {
    return loss < 0.02 ? 'B' : loss < 0.06 ? 'C' : loss < 0.15 ? 'D' : 'F';
  }
  function letter(score) {
    var steps = [[97, 'A+'], [93, 'A'], [90, 'A−'], [87, 'B+'], [83, 'B'], [80, 'B−'], [77, 'C+'], [73, 'C'], [70, 'C−'], [60, 'D']];
    for (var i = 0; i < steps.length; i++) if (score >= steps[i][0]) return steps[i][1];
    return 'F';
  }

  /* Hi-Lo index plays (Illustrious 18). Returns the count-adjusted action or null. */
  function indexPlay(key, tc, rules, allowed, base) {
    var over = {
      'H16-10': [0, 'S'], 'H15-10': [4, 'S'], 'H16-9': [4, 'S'], 'H12-3': [2, 'S'], 'H12-2': [3, 'S'],
      'H10-10': [4, 'D'], 'H10-1': [rules.h17 ? 3 : 4, 'D'], 'H11-1': [1, 'D'], 'H9-2': [1, 'D'], 'H9-7': [3, 'D'],
      'P10-5': [5, 'P'], 'P10-6': [4, 'P']
    };
    var under = { 'H13-2': -1, 'H13-3': -2, 'H12-4': 0, 'H12-5': -2, 'H12-6': rules.h17 ? -3 : -1 };
    var a = null, why = '';
    if (over[key] && tc >= over[key][0] && base !== 'R') { a = over[key][1]; why = over[key][0]; }
    else if (key in under && tc < under[key]) { a = 'H'; why = under[key]; }
    if (!a || a === base || allowed.indexOf(a) < 0) return null;
    return { action: a, index: why, dir: over[key] ? 'at or above' : 'below' };
  }

  function grade(model, key, allowed, chosen, tc) {
    var ev = model.table[key], best = bestOf(ev, allowed);
    var idx = tc === undefined || tc === null ? null : indexPlay(key, tc, model.rules, allowed, best);
    var viaIndex = !!idx && chosen === idx.action;
    var ok = chosen === best || viaIndex;
    var loss = ok ? 0 : ev[best] - ev[chosen];
    var g = ok ? 'A+' : gradeLoss(loss);
    return { key: key, chosen: chosen, best: best, ok: ok, loss: loss, grade: g, score: SCORE[g], ev: ev, allowed: allowed.slice(), index: idx, viaIndex: viaIndex };
  }

  /* Bet spread for a counter: one unit up to a true count of +1, then one more per point, to 8. */
  function idealUnits(tc) { return Math.max(1, Math.min(8, tc)); }
  function gradeBet(bet, unit, tc, bank) {
    var ideal = Math.max(5, Math.min(idealUnits(tc) * unit, Math.floor(bank / 5) * 5)), ratio = Math.max(bet / ideal, ideal / bet);
    var g = ratio <= 1.5 ? 'A+' : ratio <= 2 ? 'B' : ratio <= 3 ? 'C' : ratio <= 5 ? 'D' : 'F';
    return { key: 'BET', chosen: bet, best: ideal, ok: g === 'A+', loss: 0, grade: g, score: SCORE[g], tc: tc, unit: unit, units: idealUnits(tc) };
  }
  /* True count where insurance starts to pay. Fewer decks need a lower count. */
  function insuranceIndex(decks) { return decks === 1 ? 2 : 3; }

  function up2(u) { return u === 1 ? 'an ace' : u === 8 ? 'an 8' : 'a ' + u; }
  function pct(x) { return Math.round(x * 100) + '%'; }

  /* Plain-language reason for the best play. */
  function explain(model, key, best, allowed) {
    var why = reason(model, key, best, allowed);
    if (model.rules.peek === false && best === 'H' && /^(P8|P1|H11)-(10|1)$/.test(key))
      why += ' And with no hole card, a second bet could still lose to a blackjack.';
    return why;
  }
  function reason(model, key, best, allowed) {
    var m = /^([HSP])(\d+)-(\d+)$/.exec(key), kind = m[1], n = +m[2], up = +m[3];
    var ev = model.table[key], d = model.dealer[up], bust = pct(d[0]), U = up2(up);
    var t = kind === 'P' ? (n === 1 ? 12 : n * 2) : n;
    var myBust = pct(Math.max(0, t - 11 > 0 ? (t === 11 ? 0 : Math.min(13, t - 8) / 13) : 0));
    if (model.p) { myBust = 0; for (var c = 22 - t; c <= 10; c++) if (c > 0) myBust += model.p[c]; myBust = pct(myBust); }
    if (best === 'R') {
      var alt = bestOf(ev, allowed.filter(function (a) { return a !== 'R'; }));
      return 'Even your best alternative, ' + NAMES[alt].toLowerCase() + ', loses ' + Math.round(-ev[alt] * 100) +
        '¢ of every dollar bet here. Surrender caps the damage at 50¢.';
    }
    if (kind === 'P' && best === 'P') {
      if (n === 1) return 'Together two aces are a weak 12. Apart, each one starts a hand at 11, and almost a third of the shoe turns it into 21.';
      if (n === 8) return '16 is the worst total in the game. Two hands starting from 8 lose less, or win more, than one hand stuck on 16.';
      if (n === 9) return '18 is decent, but against ' + U + ' two hands starting from 9 earn more than one 18.';
      return 'The dealer busts ' + bust + ' of the time showing ' + U + '. Splitting swaps a poor ' + t + ' for two live hands, and each new hand can improve.';
    }
    if (kind === 'P' && n === 10) return '20 wins most of the time already. Splitting breaks up a great hand to gamble on two ordinary ones.';
    if (kind === 'P' && n === 9 && best === 'S')
      return up === 7 ? 'The dealer’s likeliest total is 17, and your 18 already beats it.' : 'Against ' + U + ' two hands from 9 would lose more than one 18 does.';
    if (kind === 'P' && n === 5 && best === 'D') return 'Never split fives. A 10 is a great doubling hand; two fives are two bad starts.';
    if (kind === 'S' || (kind === 'P' && n === 1)) {
      if (best === 'D') return 'One card can’t bust a soft hand, and the dealer busts ' + bust + ' of the time showing ' + U + '. That’s when you want more money out.';
      if (best === 'S') return t >= 19 ? 'Soft ' + t + ' is already strong. Drawing is more likely to spoil it than improve it.' : 'Against ' + U + ', 18 holds up well enough that another card costs you more than it gains.';
      return t === 18 ? 'It looks finished, but 18 is behind against ' + U + '. You can’t bust, so draw to improve it.' :
        'Soft ' + t + ' beats nothing the dealer stands on, and the next card can’t bust you. A free draw.';
    }
    if (best === 'D') return 'One card can’t bust you, and about ' + pct(model.p ? model.p[10] : 4 / 13) + ' of the shoe is worth ten. You’re ahead against ' + U + ', so double the bet while you are.';
    if (best === 'S') return t >= 17 ? 'Hitting ' + t + ' busts you ' + myBust + ' of the time. Standing isn’t pretty, but it’s cheaper.' :
      'Hitting busts you ' + myBust + ' of the time. The dealer busts ' + bust + ' of the time showing ' + U + ', so make them take the risk.';
    if (t <= 11) return 'You can’t bust, so always take a card.' + (t >= 9 ? ' Against ' + U + ' you’re not far enough ahead to be limited to one card by doubling.' : '');
    return 'Standing on ' + t + ' only wins when the dealer busts, and showing ' + U + ' that’s just ' + bust + '. Hitting busts you ' + myBust + ', but it still loses less.';
  }

  function describe(key) {
    var m = /^([HSP])(\d+)-(\d+)$/.exec(key), u = m[3] === '1' ? 'A' : m[3], n = m[2];
    if (m[1] === 'P') n = n === '1' ? 'A' : n;
    return (m[1] === 'P' ? 'Pair ' + n + ',' + n : (m[1] === 'S' ? 'Soft ' : 'Hard ') + n) + ' vs ' + u;
  }

  /* ---------- coach ---------- */
  function parse(key) { var m = /^([HSP])(\d+)-(\d+)$/.exec(key); return { kind: m[1], n: +m[2], up: +m[3] }; }
  function handName(key) {
    var k = parse(key);
    return k.kind === 'P' ? 'Pair of ' + (k.n === 1 ? 'aces' : k.n + 's') : (k.kind === 'S' ? 'Soft ' : 'Hard ') + k.n;
  }
  function list(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
  /* The whole chart row in words, read from the model so it is right under any rules. */
  function rowRule(model, key, allowed) {
    var row = key.split('-')[0], by = {}, order = [];
    UPS.forEach(function (u, i) {
      var a = bestOf(model.table[row + '-' + u], allowed);
      if (!by[a]) { by[a] = []; order.push(a); }
      var runs = by[a], last = runs[runs.length - 1];
      if (last && last[1] === i - 1) last[1] = i; else runs.push([i, i]);
    });
    var say = function (i) { return UPS[i] === 1 ? 'ace' : '' + UPS[i]; };
    if (order.length === 1) return handName(key) + ': always ' + NAMES[order[0]].toLowerCase() + '.';
    return handName(key) + ': ' + order.map(function (a) {
      var parts = [];
      by[a].forEach(function (r) { if (r[1] - r[0] > 1) parts.push(say(r[0]) + ' to ' + say(r[1])); else for (var i = r[0]; i <= r[1]; i++) parts.push(say(i)); });
      return NAMES[a].toLowerCase() + ' vs ' + list(parts);
    }).join('; ') + '.';
  }
  /* A question that points at what matters without giving the play away. */
  function nudge(key, allowed) {
    var k = parse(key), n = k.n, U = k.up === 1 ? 'ace' : k.up, can = function (a) { return allowed.indexOf(a) >= 0; };
    if (k.kind === 'P') {
      if (n === 1) return 'Together they’re a weak 12. What could each ace become alone?';
      if (n === 10) return 'You already have 20. Is it worth breaking up?';
      if (n === 5) return 'Two fives make 10. Are they better together or apart?';
      return 'Keep ' + n * 2 + ', or start two hands from ' + n + '. Which is better against the dealer’s ' + U + '?';
    }
    if (k.kind === 'S') return n >= 18 ? 'One card can’t bust you. Is ' + n + ' already good enough against the dealer’s ' + U + '?' :
      'One card can’t bust you. ' + (can('D') ? 'Is the dealer’s ' + U + ' weak enough to bet more?' : 'How often does ' + n + ' win if you stop here?');
    if (n <= 8) return 'One card can’t bust you. What do you gain from it?';
    if (n <= 11) return 'One card can’t bust you, and tens are common. ' + (can('D') ? 'Is the dealer’s ' + U + ' weak enough to bet more?' : 'Why stop now?');
    if (n >= 17) return 'How many cards would improve ' + n + ' without busting it?';
    if (k.up === 2 || k.up === 3) return 'The dealer’s ' + U + ' is only a little weak. How often would one card bust your ' + n + '?';
    if (k.up >= 4 && k.up <= 6) return 'The dealer’s ' + U + ' is weak. Who should take the risk here?';
    return 'The dealer’s ' + U + ' is strong. Can ' + n + ' win by standing still' + (can('R') ? ', or is it time to cut your loss?' : '?');
  }

  function hilo(v) { return v === 1 || v === 10 ? -1 : v <= 6 ? 1 : 0; }

  /* The 28 chart rows a player has to know. */
  var ROWS = { H: [17, 16, 15, 14, 13, 12, 11, 10, 9, 8], S: [20, 19, 18, 17, 16, 15, 14, 13], P: [1, 10, 9, 8, 7, 6, 5, 4, 3, 2] };
  var UPS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 1];

  var api = { NAMES: NAMES, ROWS: ROWS, UPS: UPS, SCORE: SCORE, total: total, build: build, cellKey: cellKey, bestOf: bestOf,
    grade: grade, letter: letter, explain: explain, describe: describe, hilo: hilo, gradeBet: gradeBet, insuranceIndex: insuranceIndex, indexPlay: indexPlay,
    canDouble: canDouble, shoePlay: shoePlay, shoeEdge: shoeEdge, rowRule: rowRule, nudge: nudge, handName: handName };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Engine = api;
})(this);
