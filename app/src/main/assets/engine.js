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

  function shoeProbs(removed, decks) {
    var n = [0], sum = 0, c;
    for (c = 1; c <= 10; c++) n[c] = (c === 10 ? 16 : 4) * decks;
    removed.forEach(function (x) { n[x]--; });
    for (c = 1; c <= 10; c++) sum += n[c];
    return n.map(function (x) { return x / sum; });
  }

  /* Chance of the dealer finishing on 17..21 or busting, given that they have
     already peeked and do not have blackjack. Index 0 is bust. */
  function dealerDist(up, p, h17) {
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
    return mix(up === 1 ? 11 : up, up === 1, up === 1 ? 10 : up === 10 ? 1 : 0);
  }

  function solver(up, p, h17, das) {
    var dist = dealerDist(up, p, h17), memo = {};
    function stand(t) {
      if (t > 21) return -1;
      var ev = dist[0];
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
            v = Math.max(best(n[0], n[1]), das ? dbl(n[0], n[1]) : -9);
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

  /* rules: { h17, surrender, das: bool, decks: 1..8, bj: blackjack payout } */
  function build(given) {
    var rules = { h17: true, surrender: false, das: true, decks: 6, bj: 1.5 };
    for (var r in given) rules[r] = given[r];
    var acc = {}, table = {}, dealer = {}, edge = 0, wsum = 0;
    for (var up = 1; up <= 10; up++) {
      dealer[up] = dealerDist(up, shoeProbs([up], rules.decks), rules.h17);
      for (var a = 1; a <= 10; a++) for (var b = a; b <= 10; b++) {
        var h = total([a, b]), sv = solver(up, shoeProbs([a, b, up], rules.decks), rules.h17, rules.das);
        var ev = { S: sv.stand(h.t), H: sv.hit(h.t, h.soft), D: sv.dbl(h.t, h.soft), R: -0.5 };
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
        var top = nat ? rules.bj : Math.max(ev.S, ev.H, ev.D, ev.P === undefined ? -9 : ev.P, rules.surrender ? -0.5 : -9);
        var upW = up === 10 ? 4 / 13 : 1 / 13;
        var bj = up === 1 ? 4 / 13 : up === 10 ? 1 / 13 : 0;
        edge += w * upW * (bj * (nat ? 0 : -1) + (1 - bj) * top);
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
      var ev = table[p[0]], top = Math.max(ev.H, ev.S, ev.D, ev.P === undefined ? -9 : ev.P);
      if (ev[p[1]] < top) ev[p[1]] = top + 1e-6;
    });
    return { rules: rules, table: table, dealer: dealer, edge: -edge / wsum };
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
    var m = /^([HSP])(\d+)-(\d+)$/.exec(key), kind = m[1], n = +m[2], up = +m[3];
    var ev = model.table[key], d = model.dealer[up], bust = pct(d[0]), U = up2(up);
    var t = kind === 'P' ? (n === 1 ? 12 : n * 2) : n;
    var myBust = pct(Math.max(0, t - 11 > 0 ? (t === 11 ? 0 : Math.min(13, t - 8) / 13) : 0));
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
    if (best === 'D') return 'One card can’t bust you, and about 31% of the shoe is worth ten. You’re ahead against ' + U + ', so double the bet while you are.';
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

  function hilo(v) { return v === 1 || v === 10 ? -1 : v <= 6 ? 1 : 0; }

  /* The 28 chart rows a player has to know. */
  var ROWS = { H: [17, 16, 15, 14, 13, 12, 11, 10, 9, 8], S: [20, 19, 18, 17, 16, 15, 14, 13], P: [1, 10, 9, 8, 7, 6, 5, 4, 3, 2] };
  var UPS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 1];

  var api = { NAMES: NAMES, ROWS: ROWS, UPS: UPS, SCORE: SCORE, total: total, build: build, cellKey: cellKey, bestOf: bestOf,
    grade: grade, letter: letter, explain: explain, describe: describe, hilo: hilo, gradeBet: gradeBet, insuranceIndex: insuranceIndex, indexPlay: indexPlay };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Engine = api;
})(this);
