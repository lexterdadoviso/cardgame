// Poker maths, checked against known totals and a separate, deliberately simple evaluator.
const test = require('node:test'), assert = require('node:assert');
const P = require('../poker/src/main/assets/poker-engine.js');
const near = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m || ''} ${a} should be ${b} +/- ${tol}`);
const id = n => P.COMBOS.findIndex(c => { const h = P.parse(n); return h.includes(c[0]) && h.includes(c[1]); });
const only = (...hands) => { const w = new Float64Array(1326); hands.forEach(h => { w[id(h)] = 1; }); return w; };
const all = f => P.shuffled().slice(0, f);

// Straight from the rule book: try all 5-card subsets, compare lists.
function naive5(cs) {
  const r = cs.map(c => c >> 2).sort((a, b) => b - a), cnt = {}; r.forEach(x => { cnt[x] = (cnt[x] || 0) + 1; });
  const g = Object.keys(cnt).map(Number).sort((a, b) => cnt[b] - cnt[a] || b - a), shape = g.map(x => cnt[x]).join('');
  const flush = cs.every(c => (c & 3) === (cs[0] & 3));
  let st = -1; if (g.length === 5) { if (r[0] - r[4] === 4) st = r[0]; else if (r.join() === '12,3,2,1,0') st = 3; }
  if (st >= 0) return [flush ? 8 : 4, st];
  if (flush) return [5, ...r];
  return [{ 41: 7, 32: 6, 311: 3, 221: 2, 2111: 1, 11111: 0 }[shape], ...g];
}
const cmp = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) return (a[i] ?? -1) - (b[i] ?? -1); return 0; };
function naive(cs) {
  let best = null; const pick = (from, got) => { if (got.length === 5) { const v = naive5(got); if (!best || cmp(v, best) > 0) best = v; return; } for (let i = from; i < cs.length; i++) pick(i + 1, got.concat(cs[i])); };
  pick(0, []); return best;
}

test('every 5-card hand: counts by type and 7,462 distinct ranks', () => {
  const n = Array(9).fill(0), seen = new Set();
  for (let a = 0; a < 52; a++) for (let b = a + 1; b < 52; b++) for (let c = b + 1; c < 52; c++) for (let d = c + 1; d < 52; d++) for (let e = d + 1; e < 52; e++) {
    const m = [0, 0, 0, 0]; m[a & 3] |= 1 << (a >> 2); m[b & 3] |= 1 << (b >> 2); m[c & 3] |= 1 << (c >> 2); m[d & 3] |= 1 << (d >> 2); m[e & 3] |= 1 << (e >> 2);
    const s = P.rankMasks(m[0], m[1], m[2], m[3]); n[P.cat(s)]++; seen.add(s);
  }
  assert.deepEqual(n, [1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 40]); assert.equal(seen.size, 7462);
});
test('every 7-card hand: counts by type', () => {
  const n = Array(9).fill(0), m = [0, 0, 0, 0];
  const go = (from, left) => { for (let c = from; c <= 52 - left; c++) { const s = c & 3, b = 1 << (c >> 2); m[s] |= b; if (left === 1) n[P.rankMasks(m[0], m[1], m[2], m[3]) >> 26]++; else go(c + 1, left - 1); m[s] ^= b; } };
  go(0, 7);
  assert.deepEqual(n, [23294460, 58627800, 31433400, 6461620, 6180020, 4047644, 3473184, 224848, 41584]);
});
test('7-card winners agree with the simple evaluator', () => {
  let ties = 0;
  for (let i = 0; i < 20000; i++) {
    const d = all(9), a = d.slice(0, 7), b = d.slice(2, 9), want = Math.sign(cmp(naive(a), naive(b)));
    if (!want) ties++;
    assert.equal(Math.sign(P.rank(a) - P.rank(b)), want, a + ' / ' + b);
  }
  assert.ok(ties > 100);
});
test('hand names', () => {
  const d = s => P.describe(P.rank(P.parse(s)));
  assert.equal(d('As Ks Qs Js Ts 2d 2c'), 'Royal flush'); assert.equal(d('As 2s 3s 4s 5s Kd Kc'), 'Straight flush, five high');
  assert.equal(d('6s 6h 6d 6c As 2d 3c'), 'Four sixes'); assert.equal(d('Ks Kh Kd 2c 2s 7d 7c'), 'Full house, kings over sevens');
  assert.equal(d('As 9s 7s 4s 2s Kd Kc'), 'Flush, ace high'); assert.equal(d('Ts 9h 8d 7c 6s Kd Kc'), 'Straight, ten high');
  assert.equal(d('Ts Th 8d 8c 6s 6d Kc'), 'Two pair, tens and eights'); assert.equal(d('3s 3h 3d 8c 6s Qd Kc'), 'Three threes');
  assert.equal(d('2s 2h 5d 8c Js Qd Kc'), 'Pair of deuces'); assert.equal(d('2s 4h 5d 8c Js Qd Kc'), 'King high');
});
test('win chances match a brute-force count with the simple evaluator', () => {
  for (const [len, times] of [[5, 40], [4, 12], [3, 2]]) for (let t = 0; t < times; t++) {
    const d = all(4 + len), hero = d.slice(0, 2), vil = d.slice(2, 4), board = d.slice(4), rest = P.shuffled(d); let sum = 0, n = 0;
    const end = b => { sum += (Math.sign(cmp(naive(hero.concat(b)), naive(vil.concat(b)))) + 1) / 2; n++; };
    if (len === 5) end(board); else if (len === 4) rest.forEach(c => end(board.concat(c))); else rest.forEach((x, i) => rest.slice(i + 1).forEach(y => end(board.concat(x, y))));
    const w = new Float64Array(1326), k = P.COMBOS.findIndex(c => vil.includes(c[0]) && vil.includes(c[1])); w[k] = 1;
    near(P.shares(hero, board, w)[k], sum / n, 1e-9);
  }
});
test('well-known spots', () => {
  const eq = (h, v, b) => P.shares(P.parse(h), P.parse(b), only(v))[id(v)];
  near(eq('As Ks', 'Qh Qd', 'Qs 7s 2d'), 0.26, 0.02, 'nut flush draw against a set');
  near(eq('Ah Kh', 'Qs Qd', '7h 5h 2c 9s'), 15 / 44, 1e-9, 'flush draw and two overcards, one card to come');
  near(P.hit(9, 2), 0.3497, 1e-4); near(P.hit(8, 2), 0.3145, 1e-4); near(P.hit(4, 1), 4 / 46, 1e-12);
});
test('outs and draws', () => {
  const o = (h, b) => P.outs(P.parse(h), P.parse(b)).length, dr = (h, b) => { const c = P.parse(h); return P.isDraw(c[0], c[1], P.parse(b)); };
  assert.equal(o('As Ks', '7s 2s 9d'), 9); assert.equal(o('9s 8h', '7d 6c 2s'), 8); assert.equal(o('9s 8h', '6d 5c Ks'), 4); assert.equal(o('9s 8s', '7s 6s 2d'), 15); assert.equal(o('7s 7h', '7d Kc 2s'), 7); assert.equal(o('Ks 7h', '7d Kc 2s'), 4);
  assert.ok(dr('As Ks', '7s 2s 9d')); assert.ok(dr('9s 8h', '7d 6c 2s')); assert.ok(!dr('9s 8h', '6d 5c Ks')); assert.ok(!dr('Ah Kd', '7s 2s 9s Js'), 'the board alone is not your draw'); assert.ok(!dr('9s 8h', '7d 6c 5s'), 'already a straight');
});
test('starting hand chart: sizes, nesting and grades', () => {
  assert.equal(P.NAMES.length, 1326); near(P.percent(P.range('22+')), 78 / 13.26, 1e-9); assert.deepEqual(Object.keys(P.range('A5s-A3s')).sort(), ['A3s', 'A4s', 'A5s']);
  const pct = P.SEATS.map((x, s) => P.NAMES.filter(n => P.opens(n, s)).length / 13.26); console.log('opens', pct.map(x => x.toFixed(1)), 'defends', Object.values(P.STYLES).map(s => P.percent(s.call).toFixed(1)));
  [[14, 19], [19, 25], [26, 33], [40, 50]].forEach(([a, b], i) => assert.ok(pct[i] >= a && pct[i] <= b, i + ' ' + pct[i]));
  const names = new Set(P.NAMES); assert.equal(names.size, 169); [...P.LISTS, ...Object.values(P.STYLES).map(s => s.call)].forEach(l => Object.keys(l).forEach(n => assert.ok(names.has(n), n)));
  const g = (n, s, r) => P.gradeOpen(n, s, r).grade;
  assert.equal(g('AA', 0, false), 'F'); assert.equal(g('AA', 0, true), 'A+'); assert.equal(g('72o', 0, true), 'F'); assert.equal(g('72o', 3, false), 'A+'); assert.equal(g('KTo', 0, true), 'C'); assert.equal(g('K8o', 3, false), 'C');
});
test('options: formulas by hand on the river', () => {
  const st = P.STYLES.tight, board = P.parse('Ks 9d 5c 2h 3s');
  const s = { hero: P.parse('Kh Qh'), board, w: only('As Ad', 'Jh Td', '9s 8s'), style: st, pot: 150, toCall: 50, stack: 100 }, o = P.options(s);
  near(o.win, 2 / 3, 1e-9); near(o.need, 0.25, 1e-9); const by = Object.fromEntries(o.list.map(x => [x.a, x]));
  assert.equal(by.fold.ev, 0); near(by.call.ev, 200 * 2 / 3 - 50, 1e-9);
  // Raise to 100: 50 more into a pot of 200. Aces call 95%, jack high 5%, nines depend on their rank.
  const info = P.readBoard(board), c = h => P.callChance(st, info.p[id(h)], 0, 0.25), a = c('As Ad'), b = c('Jh Td'), n = c('9s 8s');
  near(by.raise.ev, ((3 - a - b - n) * 150 + (b + n) * (150 + 50) + a * -100) / 3, 1e-6);
  const free = P.options({ ...s, pot: 100, toCall: 0, stack: 30 }); assert.deepEqual(free.list.map(x => [x.a, x.amount]), [['check', undefined], ['half', 30]]); near(free.list[0].ev, 200 / 3, 1e-9);
});
test('options agree with simulated hands', () => {
  // Play each choice out many times against the style's own behaviour and compare the average result.
  for (const [hero, board, key, pot, toCall] of [['Ah Qh', 'Qs 8h 3h', 'station', 30, 0], ['Js Ts', '9s 8d 2c 5s', 'aggro', 70, 30], ['8s 8c', 'Ks Qd 8h 4c 2s', 'tight', 60, 20]]) {
    const st = P.STYLES[key], h = P.parse(hero), b = P.parse(board), info = P.readBoard(b), w = P.startWeights(st, h.concat(b)), s = { hero: h, board: b, w, style: st, pot, toCall, stack: 180 }, o = P.options(s);
    const live = []; w.forEach((x, i) => { if (x) live.push(i); });
    for (const x of o.list) {
      let sum = 0, sq = 0; const N = 60000;
      for (let t = 0; t < N; t++) {
        const v = live[Math.floor(Math.random() * live.length)], c = P.COMBOS[v], known = h.concat(b, c), run = b.slice();
        while (run.length < 5) { const k = Math.floor(Math.random() * 52); if (!known.includes(k) && !run.includes(k)) run.push(k); }
        const d = P.rank(h.concat(run)) - P.rank(c.concat(run)), sh = d > 0 ? 1 : d < 0 ? 0 : 0.5; let r;
        if (x.a === 'fold') r = 0; else if (x.a === 'check') r = sh * pot; else if (x.a === 'call') r = sh * (pot + toCall) - toCall;
        else { const more = x.amount - toCall; r = Math.random() < P.callChance(st, info.p[v], info.draw[v], more / (pot + toCall)) ? sh * (pot + x.amount + more) - x.amount : pot; }
        sum += r; sq += r * r;
      }
      const m = sum / N, se = Math.sqrt((sq / N - m * m) / N); near(x.ev, m, 5 * se + 1e-9, hero + ' ' + x.a);
    }
  }
});
test('grades and leaks', () => {
  const st = P.STYLES.station, river = P.parse('Ks 9d 5c 2h 3s'), s = (h, w, more) => { const x = { hero: P.parse(h), board: river, w, style: st, pot: 150, toCall: 50, stack: 150, ...more }; return a => P.grade(x, P.options(x), a); };
  let g = s('7h 6h', only('As Ad')); assert.equal(g('fold').grade, 'A+'); assert.equal(g('call').leak, 'call'); near(g('call').loss, 50, 1e-9); assert.equal(g('call').grade, 'F'); assert.equal(g('raise').leak, 'wild');
  g = s('Kh Kd', only('As Ad')); assert.equal(g('fold').leak, 'fold'); assert.equal(g('fold').grade, 'F'); assert.equal(g('raise').grade, 'A+'); assert.equal(g('call').leak, 'passive');
  g = s('Kh Kd', only('As Ad'), { toCall: 0, pot: 100 }); assert.equal(g('check').leak, 'passive'); assert.equal(g('pot').grade, 'A+'); assert.equal(g('half').leak, 'size');
});
test('all-in drill spots are balanced, consistent and not too close', () => {
  let calls = 0; const N = 300;
  for (let i = 0; i < N; i++) {
    const x = P.allinSpot(i % 2 === 0), c = x.opt.list[1].ev > 0; if (c) calls++;
    assert.equal(x.opt.list.length, 2); assert.equal(c, x.opt.win > x.opt.need); assert.equal(new Set(x.s.hero.concat(x.s.board)).size, x.s.hero.length + x.s.board.length);
    const gap = Math.abs(x.opt.win - x.opt.need); assert.ok(x.opt.win >= 0 && x.opt.win <= 1 && gap >= 0.04 && gap <= 0.4, gap); // 0% is real: no way to win on the river near(x.opt.mix.reduce((a, b) => a + b), 1, 1e-9);
  }
  assert.equal(calls, N / 2);
});
test('speed: a full flop is worked out quickly', () => {
  const t = Date.now(), h = P.parse('Ah Qh'), b = P.parse('Qs 8h 3h'); P.shares(h, b, P.startWeights(P.STYLES.station, h.concat(b))); console.log('flop ms', Date.now() - t); assert.ok(Date.now() - t < 1500);
});
