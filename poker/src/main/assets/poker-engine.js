/* Texas Hold'em maths: hand ranking, ranges, exact win chances and what each choice is worth.
   Cards are numbers 0 to 51: rank * 4 + suit, with rank 0 = deuce and 12 = ace. */
(function (root) {
  'use strict';
  var RANK = '23456789TJQKA', SUIT = 'shdc';
  function parse(text) { return text.split(' ').filter(Boolean).map(function (x) { return RANK.indexOf(x[0]) * 4 + SUIT.indexOf(x[1]); }); }

  /* ---------- hand ranking on 13-bit rank masks ---------- */
  var BITS = new Uint8Array(8192), TOP = new Int8Array(8192), STRAIGHT = new Int8Array(8192), TOP5 = new Uint16Array(8192);
  (function () {
    for (var m = 0; m < 8192; m++) {
      var n = 0, i, kept = 0, five = 0; TOP[m] = -1; STRAIGHT[m] = -1;
      for (i = 12; i >= 0; i--) if (m >> i & 1) { if (!n) TOP[m] = i; n++; if (kept < 5) { five |= 1 << i; kept++; } }
      BITS[m] = n; TOP5[m] = five;
      for (i = 12; i >= 4; i--) if ((m >> (i - 4) & 31) === 31) { STRAIGHT[m] = i; break; }
      if (STRAIGHT[m] < 0 && (m & 0x100F) === 0x100F) STRAIGHT[m] = 3; // ace to five
    }
  })();
  var top = function (m, n) { while (BITS[m] > n) m &= m - 1; return m; };
  /* Best five of up to seven cards, given one rank mask per suit. A higher number is a better hand. */
  function rankMasks(a, b, c, d) {
    var any = a | b | c | d, f = BITS[a] > 4 ? a : BITS[b] > 4 ? b : BITS[c] > 4 ? c : BITS[d] > 4 ? d : 0;
    if (f && STRAIGHT[f] >= 0) return 8 << 26 | STRAIGHT[f];
    var two = a & b | c & d | (a | b) & (c | d);
    if (two) {
      var three = a & b & (c | d) | c & d & (a | b);
      if (three) {
        var four = a & b & c & d;
        if (four) return 7 << 26 | TOP[four] << 13 | top(any & ~four, 1);
        var t = TOP[three], rest = two & ~(1 << t);
        if (rest) return 6 << 26 | t << 13 | TOP[rest];
        if (f) return 5 << 26 | TOP5[f];
        if (STRAIGHT[any] >= 0) return 4 << 26 | STRAIGHT[any];
        return 3 << 26 | t << 13 | top(any & ~(1 << t), 2);
      }
      if (f) return 5 << 26 | TOP5[f];
      if (STRAIGHT[any] >= 0) return 4 << 26 | STRAIGHT[any];
      if (BITS[two] > 1) { two = top(two, 2); return 2 << 26 | two << 13 | top(any & ~two, 1); }
      return 1 << 26 | TOP[two] << 13 | top(any & ~two, 3);
    }
    if (f) return 5 << 26 | TOP5[f];
    if (STRAIGHT[any] >= 0) return 4 << 26 | STRAIGHT[any];
    return TOP5[any];
  }
  function masks(cards) { var m = [0, 0, 0, 0]; cards.forEach(function (c) { m[c & 3] |= 1 << (c >> 2); }); return m; }
  function rank(cards) { var m = masks(cards); return rankMasks(m[0], m[1], m[2], m[3]); }
  var cat = function (score) { return score >> 26; };
  var CATS = ['High card', 'One pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush'];
  var ONE = ['deuce', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'jack', 'queen', 'king', 'ace'];
  var many = function (r) { return r === 4 ? 'sixes' : ONE[r] + 's'; };
  function describe(score) {
    var c = cat(score), hi = score >> 13 & 8191, lo = score & 8191;
    if (c === 8) return lo === 12 ? 'Royal flush' : 'Straight flush, ' + ONE[lo] + ' high';
    if (c === 7) return 'Four ' + many(hi);
    if (c === 6) return 'Full house, ' + many(hi) + ' over ' + many(lo);
    if (c === 5) return 'Flush, ' + ONE[TOP[lo]] + ' high';
    if (c === 4) return 'Straight, ' + ONE[lo] + ' high';
    if (c === 3) return 'Three ' + many(hi);
    if (c === 2) return 'Two pair, ' + many(TOP[hi]) + ' and ' + many(TOP[hi & ~(1 << TOP[hi])]);
    if (c === 1) return 'Pair of ' + many(hi);
    return ONE[TOP[lo]].charAt(0).toUpperCase() + ONE[TOP[lo]].slice(1) + ' high';
  }

  /* ---------- starting hands ---------- */
  var COMBOS = []; // all 1326 two-card hands
  (function () { for (var a = 1; a < 52; a++) for (var b = 0; b < a; b++) COMBOS.push([a, b]); })();
  function className(a, b) {
    if (a >> 2 < b >> 2) { var t = a; a = b; b = t; }
    return RANK[a >> 2] + RANK[b >> 2] + (a >> 2 === b >> 2 ? '' : (a & 3) === (b & 3) ? 's' : 'o');
  }
  var NAMES = COMBOS.map(function (c) { return className(c[0], c[1]); });
  /* "66+,A9s+,A5s-A4s,KQo" as a lookup of hand names. */
  function range(text) {
    var out = {};
    text.split(',').forEach(function (part) {
      var x = part.split('-'), h = x[0].replace('+', ''), hi = RANK.indexOf(h[0]), lo = RANK.indexOf(h[1]), k = h[2] || '', i;
      if (hi === lo) for (i = lo; i <= (/\+/.test(part) ? 12 : lo); i++) out[RANK[i] + RANK[i]] = true;
      else if (x[1]) for (i = RANK.indexOf(x[1][1]); i <= lo; i++) out[h[0] + RANK[i] + k] = true;
      else for (i = lo; i <= (/\+/.test(part) ? hi - 1 : lo); i++) out[h[0] + RANK[i] + k] = true;
    });
    return out;
  }
  function percent(set) { return NAMES.filter(function (n) { return set[n]; }).length / 1326 * 100; }

  /* A plain starter chart for a six-player table when everyone before you has folded.
     Each seat plays its own list plus every earlier seat's. */
  var SEATS = [['UTG', 'Under the gun'], ['HJ', 'Hijack'], ['CO', 'Cutoff'], ['BTN', 'Button']];
  var PREMIUM = range('JJ+,AQs+,AKo');
  var LISTS = ['55+,A2s+,K9s+,QTs+,JTs,T9s,ATo+,KJo+', '33+,K8s+,Q9s+,J9s+,T8s+,98s,87s,A9o+,KTo+,QJo',
    '22+,K5s+,Q8s+,J8s+,97s+,76s,65s,A7o+,A5o,QTo+,JTo', 'K2s+,Q4s+,J7s+,T7s+,96s+,86s,75s,64s,54s,A2o+,K8o+,Q9o+,J9o+,T9o,98o'].map(range);
  var TIER = {}; // earliest seat that opens the hand; 4 = never
  NAMES.forEach(function (n) { for (var i = 0; i < 4 && !LISTS[i][n]; i++); TIER[n] = i; });
  function opens(name, seat) { return TIER[name] <= seat; }
  function gradeOpen(name, seat, raised) {
    var should = opens(name, seat), ok = raised === should, off = should ? (PREMIUM[name] ? 3 : seat - TIER[name] + 1) : TIER[name] - seat;
    var g = ok ? 'A+' : off === 1 ? 'C' : off === 2 ? 'D' : 'F';
    return { kind: 'open', name: name, seat: seat, chosen: raised ? 'raise' : 'fold', best: should ? 'raise' : 'fold', ok: ok, grade: g, score: SCORE[g], loss: 0, leak: ok ? null : raised ? 'loose' : 'tight' };
  }
  var SCORE = { 'A+': 100, B: 85, C: 75, D: 65, F: 0 };

  /* ---------- the opponents: fixed styles, so their likely hands can be worked out exactly ---------- */
  var STYLES = {
    tight: { name: 'Tight player', read: 'Folds a lot. A bet usually means a strong hand.', size: 0.5, call: range('22+,A8s+,A5s-A2s,KTs+,QTs+,JTs,T9s,98s,87s,AJo+,KQo'),
      bet: function (p, d) { return p > 0.85 ? 0.6 : d ? 0.15 : p > 0.7 ? 0.2 : 0.04; }, need: 0.56, draws: 0.5 },
    station: { name: 'Calling station', read: 'Calls with almost anything and rarely bluffs.', size: 0.5, call: range('22+,A2s+,K2s+,Q2s+,J5s+,T6s+,95s+,85s+,74s+,64s+,53s+,43s,A2o+,K5o+,Q7o+,J8o+,T8o+,97o+,87o,76o'),
      bet: function (p) { return p > 0.92 ? 0.6 : p > 0.75 ? 0.15 : 0.03; }, need: 0.35, draws: 9 },
    aggro: { name: 'Aggressive player', read: 'Bets often, with strong hands, draws and bluffs.', size: 0.75, call: range('22+,A2s+,K5s+,Q7s+,J7s+,T7s+,96s+,86s+,75s+,64s+,54s,A7o+,K9o+,Q9o+,J9o+,T9o,98o'),
      bet: function (p, d) { return p > 0.78 ? 0.85 : d ? 0.65 : p < 0.35 ? 0.4 : 0.15; }, need: 0.48, draws: 9 }
  };
  /* Chance the style calls a bet of `frac` pots with this strength. Bigger bets need better hands. */
  function callChance(style, p, d, frac) {
    if (d && frac <= style.draws) return 0.95;
    return p >= Math.min(0.93, style.need + 0.15 * (Math.min(frac, 2) - 0.5)) ? 0.95 : 0.05;
  }

  /* Would one more card make a straight or flush, on at least 8 cards? Only draws that use a hole card count. */
  function isDraw(a, b, board) {
    if (board.length > 4) return false;
    var m = masks(board), s;
    if (cat(rank(board.concat(a, b))) >= 4) return false;
    for (s = 0; s < 4; s++) if (BITS[m[s]] + ((a & 3) === s) + ((b & 3) === s) === 4 && ((a & 3) === s || (b & 3) === s)) return true;
    var all = m[0] | m[1] | m[2] | m[3], mine = all | 1 << (a >> 2) | 1 << (b >> 2), n = 0;
    for (s = 0; s < 13; s++) if (STRAIGHT[mine | 1 << s] >= 0 && STRAIGHT[all | 1 << s] < 0) n++;
    return n >= 2;
  }
  /* For every hand on this board: how it ranks against all the others (0 to 1), and whether it is a draw. */
  function readBoard(board) {
    var used = {}, live = [], p = new Float64Array(1326), draw = new Uint8Array(1326), score = new Int32Array(1326), i, j, k;
    board.forEach(function (c) { used[c] = true; });
    COMBOS.forEach(function (c, i) { if (!used[c[0]] && !used[c[1]]) { score[i] = rank(board.concat(c)); draw[i] = isDraw(c[0], c[1], board) ? 1 : 0; live.push(i); } });
    live.sort(function (x, y) { return score[x] - score[y]; });
    for (i = 0; i < live.length; i = j) {
      for (j = i; j < live.length && score[live[j]] === score[live[i]]; j++);
      for (k = i; k < j; k++) p[live[k]] = (i + j) / 2 / live.length;
    }
    return { p: p, draw: draw, score: score, base: rank(board) };
  }
  function startWeights(style, dead) {
    return Float64Array.from(COMBOS, function (c, i) { return style.call[NAMES[i]] && dead.indexOf(c[0]) < 0 && dead.indexOf(c[1]) < 0 ? 1 : 0; });
  }
  function clear(w, cards) { return w.map(function (x, i) { return cards.indexOf(COMBOS[i][0]) >= 0 || cards.indexOf(COMBOS[i][1]) >= 0 ? 0 : x; }); }

  /* Your exact share of the pot at showdown against each hand they could hold, over every way the board can finish. */
  function shares(hero, board, w) {
    var used = {}, deck = [], c, i, j, k, sum = new Float64Array(1326), n = new Uint32Array(1326);
    hero.concat(board).forEach(function (x) { used[x] = true; });
    for (c = 0; c < 52; c++) if (!used[c]) deck.push(c);
    var ids = [], left = 5 - board.length, base = masks(board), m = [0, 0, 0, 0];
    for (i = 0; i < 1326; i++) if (w[i] > 0 && !used[COMBOS[i][0]] && !used[COMBOS[i][1]]) ids.push(i);
    var A = Int32Array.from(ids, function (i) { return COMBOS[i][0]; }), B = Int32Array.from(ids, function (i) { return COMBOS[i][1]; }), h0 = hero[0], h1 = hero[1];
    function run(x, y) {
      m[0] = base[0]; m[1] = base[1]; m[2] = base[2]; m[3] = base[3];
      if (x >= 0) m[x & 3] |= 1 << (x >> 2);
      if (y >= 0) m[y & 3] |= 1 << (y >> 2);
      var b0 = m[0], b1 = m[1], b2 = m[2], b3 = m[3];
      m[h0 & 3] |= 1 << (h0 >> 2); m[h1 & 3] |= 1 << (h1 >> 2);
      var mine = rankMasks(m[0], m[1], m[2], m[3]);
      for (var q = 0; q < A.length; q++) {
        var a = A[q], b = B[q];
        if (a === x || a === y || b === x || b === y) continue;
        m[0] = b0; m[1] = b1; m[2] = b2; m[3] = b3;
        m[a & 3] |= 1 << (a >> 2); m[b & 3] |= 1 << (b >> 2);
        var s = rankMasks(m[0], m[1], m[2], m[3]);
        n[q]++; if (mine > s) sum[q] += 1; else if (mine === s) sum[q] += 0.5;
      }
    }
    if (left === 0) run(-1, -1);
    else if (left === 1) deck.forEach(function (x) { run(x, -1); });
    else for (j = 1; j < deck.length; j++) for (k = 0; k < j; k++) run(deck[j], deck[k]);
    var out = new Float64Array(1326);
    ids.forEach(function (id, q) { out[id] = sum[q] / n[q]; });
    return out;
  }
  function average(x, w) { var a = 0, b = 0; for (var i = 0; i < 1326; i++) if (w[i] > 0) { a += x[i] * w[i]; b += w[i]; } return b ? a / b : 0; }

  /* What each choice is worth, in chips from here on, if there is no more betting after it.
     s = { hero, board, w (their weighted hands), style, pot (with their bet in it), toCall, stack } */
  function options(s) {
    var info = s.info || readBoard(s.board), eq = s.eq || shares(s.hero, s.board, s.w), win = average(eq, s.w), list = [];
    // They face `more` chips; the pot holds `mid` before it. Returns how often they fold and your share when they don't.
    function answer(more, mid) {
      var f = more / mid, cw = s.w.map(function (x, i) { return x && x * callChance(s.style, info.p[i], info.draw[i], f); });
      var all = 0, call = 0; for (var i = 0; i < 1326; i++) { all += s.w[i]; call += cw[i]; }
      return { folds: 1 - call / all, called: average(eq, cw), w: cw };
    }
    if (!s.toCall) {
      list.push({ a: 'check', ev: win * s.pot });
      [0.5, 1].forEach(function (f) {
        var b = Math.min(s.stack, Math.max(1, Math.round(s.pot * f)));
        if (b < 1 || list.some(function (x) { return x.amount === b; })) return;
        var r = answer(b, s.pot);
        list.push({ a: f === 1 ? 'pot' : 'half', amount: b, allin: b === s.stack, folds: r.folds, called: r.called, w: r.w, ev: r.folds * s.pot + (1 - r.folds) * (r.called * (s.pot + 2 * b) - b) });
      });
    } else {
      list.push({ a: 'fold', ev: 0 }, { a: 'call', amount: s.toCall, allin: s.toCall === s.stack, ev: win * (s.pot + s.toCall) - s.toCall });
      if (s.stack > s.toCall) {
        var to = Math.min(s.stack, s.toCall * 3), more = to - s.toCall, r = answer(more, s.pot + s.toCall);
        list.push({ a: 'raise', amount: to, allin: to === s.stack, folds: r.folds, called: r.called, w: r.w, ev: r.folds * s.pot + (1 - r.folds) * (r.called * (s.pot + to + more) - to) });
      }
    }
    return { list: list, win: win, need: s.toCall ? s.toCall / (s.pot + s.toCall) : 0, mix: mix(s.w, info), draw: isDraw(s.hero[0], s.hero[1], s.board) };
  }
  /* What their hands look like now, as shares of 1: two pair or better, one pair, draws, nothing. */
  function mix(w, info) {
    var out = [0, 0, 0, 0], all = 0, base = cat(info.base);
    for (var i = 0; i < 1326; i++) if (w[i] > 0) { var c = cat(info.score[i]); out[c > base ? (c > 1 ? 0 : 1) : info.draw[i] ? 2 : 3] += w[i]; all += w[i]; }
    return out.map(function (x) { return all ? x / all : 0; });
  }

  var LEAKS = { loose: 'Playing too many starting hands', tight: 'Folding good starting hands', call: 'Calling without the right price', fold: 'Folding when the price was right', passive: 'Checking or calling when a bet or raise earns more', wild: 'Betting or raising when it costs you', size: 'Picking the wrong bet size' };
  /* Mistakes are graded by their cost as a share of the pot. Before the river the estimate is rougher, so near-ties count as right. */
  function grade(s, opt, chosen) {
    var best = opt.list.reduce(function (a, b) { return b.ev > a.ev ? b : a; }), mine = opt.list.filter(function (x) { return x.a === chosen; })[0];
    var loss = best.ev - mine.ev, part = loss / s.pot, ok = part <= (s.slack || (s.board.length === 5 ? 0.015 : 0.04));
    var g = ok ? 'A+' : part < 0.07 ? 'B' : part < 0.15 ? 'C' : part < 0.3 ? 'D' : 'F', up = { half: 1, pot: 1, raise: 1 }, leak = null;
    if (!ok) leak = chosen === 'fold' ? 'fold' : best.a === 'fold' ? (chosen === 'call' ? 'call' : 'wild') : up[chosen] && up[best.a] ? 'size' : up[chosen] ? 'wild' : 'passive';
    return { kind: 'post', chosen: chosen, best: ok ? chosen : best.a, top: best.a, ok: ok, loss: ok ? 0 : loss, part: part, grade: g, score: SCORE[g], leak: leak, opt: opt,
      hero: s.hero.slice(), board: s.board.slice(), pot: s.pot, toCall: s.toCall, style: s.style };
  }

  /* ---------- drills ---------- */
  function shuffled(dead) {
    var d = [], i, j, t; for (i = 0; i < 52; i++) if (!dead || dead.indexOf(i) < 0) d.push(i);
    for (i = d.length - 1; i > 0; i--) { j = Math.floor(Math.random() * (i + 1)); t = d[i]; d[i] = d[j]; d[j] = t; }
    return d;
  }
  /* Cards that would give you a straight or better on the next card. */
  function outs(hero, board) {
    var known = hero.concat(board), n = [];
    for (var c = 0; c < 52; c++) if (known.indexOf(c) < 0 && cat(rank(known.concat(c))) >= 4) n.push(c);
    return n;
  }
  function hit(n, toCome) { return toCome === 1 ? n / 46 : 1 - (47 - n) * (46 - n) / (47 * 46); }
  /* They are all in and you call or fold: with no betting left, the answer is exact. */
  function allinSpot(wantCall) {
    var keys = Object.keys(STYLES), spot, tries = 0;
    do {
      var key = keys[Math.floor(Math.random() * 3)], style = STYLES[key], d = shuffled(), hero = d.slice(0, 2), len = [3, 4, 4, 5, 5][Math.floor(Math.random() * 5)];
      if (!opens(className(hero[0], hero[1]), 3)) continue;
      var board = d.slice(2, 2 + len), info = readBoard(board), pot = 10 * (2 + Math.floor(Math.random() * 9)), bet = Math.round(pot * [0.5, 0.75, 1][Math.floor(Math.random() * 3)]);
      var w = startWeights(style, hero.concat(board)).map(function (x, i) { return x * style.bet(info.p[i], info.draw[i]); });
      var s = { hero: hero, board: board, w: w, style: style, pot: pot + bet, toCall: bet, stack: bet, info: info }, o = options(s), gap = o.win - o.need;
      spot = { s: s, opt: o, before: pot };
    } while (!spot || ++tries < 500 && ((gap > 0) !== wantCall || Math.abs(gap) < 0.04 || Math.abs(gap) > 0.4));
    return spot;
  }

  var api = { RANK: RANK, SUIT: SUIT, ONE: ONE, parse: parse, rank: rank, rankMasks: rankMasks, cat: cat, CATS: CATS, describe: describe, COMBOS: COMBOS, NAMES: NAMES, className: className, range: range, percent: percent,
    SEATS: SEATS, LISTS: LISTS, TIER: TIER, PREMIUM: PREMIUM, opens: opens, gradeOpen: gradeOpen, SCORE: SCORE, STYLES: STYLES, callChance: callChance, isDraw: isDraw, readBoard: readBoard, startWeights: startWeights, clear: clear,
    shares: shares, average: average, options: options, mix: mix, grade: grade, LEAKS: LEAKS, shuffled: shuffled, outs: outs, hit: hit, allinSpot: allinSpot };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PokerEngine = api;
})(this);
