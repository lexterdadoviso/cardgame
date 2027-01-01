// The six-player table: rules, side pots, chips, and the coach's sums against separate checks.
const test = require('node:test'), assert = require('node:assert');
const P = require('../poker/src/main/assets/poker-engine.js'), L = require('../poker/src/main/assets/poker-live.js');
const near = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m || ''} ${a} should be ${b} +/- ${tol}`);
const KEYS = Object.keys(P.STYLES), styles = () => [1, 2, 3, 4, 5].map(() => KEYS[Math.floor(Math.random() * 3)]);
const table = (btn, st = ['tight', 'station', 'aggro', 'tight', 'station']) => { const t = L.newTable(st); t.btn = (btn + 5) % 6; return t; }; // start() moves the button on by one
const deck = (...hands) => { const d = P.parse(hands.join(' ')); return d.concat(P.shuffled(d)); };

test('side pots by hand', () => {
  const s = (t, f, r) => L.settle(t, f.map(Boolean), r);
  assert.deepEqual(s([100, 100, 100], [0, 0, 0], [3, 2, 1]), [300, 0, 0]);
  assert.deepEqual(s([50, 100, 100], [0, 0, 0], [3, 2, 1]), [150, 100, 0], 'short winner takes only the main pot');
  assert.deepEqual(s([50, 100, 200], [0, 0, 0], [3, 2, 1]), [150, 100, 100], 'the uncalled 100 goes back');
  assert.deepEqual(s([50, 100, 100], [0, 0, 1], [1, 1, 9]), [75, 175, 0], 'split main pot, folded chips stay in');
  assert.deepEqual(s([20, 60, 100, 100], [0, 0, 0, 0], [4, 3, 2, 2]), [80, 120, 40, 40]);
  assert.deepEqual(s([10, 30, 10], [0, 1, 0], [2, 9, 1]), [50, 0, 0], 'a folded player who put in most');
});
test('side pots agree with a chip-by-chip count', () => {
  for (let n = 0; n < 20000; n++) {
    const k = 2 + n % 5, t = [], f = [], r = []; for (let i = 0; i < k; i++) { t.push(Math.floor(Math.random() * 12)); f.push(Math.random() < 0.4); r.push(1 + Math.floor(Math.random() * 4)); }
    if (f.every(Boolean)) f[0] = false; const top = Math.max(...t.filter((x, i) => !f[i])); t.forEach((x, i) => { if (f[i]) t[i] = Math.min(x, top); }); if (!Math.max(...t)) continue;
    const want = t.map(() => 0); for (let c = 0; c < 12; c++) { const inn = t.map((x, i) => x > c ? i : -1).filter(i => i >= 0), el = inn.filter(i => !f[i]); if (!inn.length) break; const b = Math.max(...el.map(i => r[i])), w = el.filter(i => r[i] === b); w.forEach(i => { want[i] += inn.length / w.length; }); }
    L.settle(t, f, r).forEach((x, i) => near(x, want[i], 1e-9, JSON.stringify([t, f, r])));
  }
});
test('blinds, order of play and positions', () => {
  const t = table(0); L.start(t); assert.equal(t.btn, 0); assert.deepEqual(t.players.map(p => p.bet), [0, 1, 2, 0, 0, 0]); assert.equal(t.turn, 3); assert.equal(L.POS[L.pos(t, 0)], 'Button'); assert.equal(L.POS[L.pos(t, 3)], 'Under the gun');
  L.act(t, 'fold'); L.act(t, 'fold'); L.act(t, 'fold'); assert.equal(t.turn, 0); L.act(t, 'raise', 6); L.act(t, 'fold'); assert.equal(t.turn, 2); L.act(t, 'call'); assert.equal(t.turn, -1); L.next(t); assert.equal(t.board.length, 3); assert.equal(t.turn, 2, 'big blind acts before the button'); assert.equal(L.pot(t), 13);
  L.act(t, 'check'); L.act(t, 'check'); L.next(t); assert.equal(t.board.length, 4);
});
test('everyone folds to the big blind; raises are capped; a short all-in does not reopen betting', () => {
  let t = table(4); L.start(t); assert.equal(L.pos(t, 0), 2); for (let i = 0; i < 5; i++) L.act(t, 'fold'); assert.ok(t.over); assert.equal(t.players[0].net, 1); assert.deepEqual(t.win, [0]);
  t = table(0); L.start(t); L.act(t, 'raise', 6); L.act(t, 'raise', 18); assert.ok(L.canRaise(t, 5)); L.act(t, 'raise', 54); assert.equal(L.canRaise(t, 0), false);
  t = table(0); t.players[4].stack = 45; L.start(t); L.act(t, 'raise', 6); L.act(t, 'fold'); L.act(t, 'raise', 18); L.act(t, 'fold'); L.act(t, 'fold'); L.act(t, 'fold'); assert.equal(t.turn, 3); L.act(t, 'call'); L.next(t);
  assert.equal(t.turn, 3);
  t = table(0); t.players[4].stack = 50; L.start(t); L.act(t, 'call'); L.act(t, 'call'); [5, 0, 1].forEach(() => L.act(t, 'fold')); L.act(t, 'call'); L.next(t); // three in, 48 left for seat 4
  assert.equal(t.turn, 2); L.act(t, 'raise', 40); L.act(t, 'call'); L.act(t, 'raise', 48); assert.equal(t.players[4].stack, 0); assert.equal(t.turn, 2); assert.equal(L.owes(t, t.players[2]), 8); assert.equal(L.canRaise(t, 2), false, 'only 8 more, less than a full raise');
});
test('chips never appear or vanish: 6,000 random hands', () => {
  const seen = {}; let t, side = 0;
  for (let h = 0; h < 6000; h++) {
    if (h % 100 === 0) t = L.newTable(styles()); if (t.players[0].stack < 1) t.players[0].stack = 1 + Math.floor(Math.random() * 300);
    const pre = t.players.map(p => p.stack < 40 && p !== t.players[0] ? 200 : p.stack); L.start(t); const all = pre.reduce((a, b) => a + b); let n = 0;
    assert.equal(new Set(t.players.flatMap(p => p.cards).concat(t.runout)).size, 17);
    while (!t.over) {
      assert.ok(++n < 200, 'stuck'); if (t.turn < 0) { L.next(t); continue; }
      const p = t.players[t.turn]; assert.ok(!p.folded && p.stack > 0);
      if (t.turn) { L.bot(t); assert.ok(p.w[p.id] > 0, 'their real hand was ruled out'); }
      else { const c = L.choices(t).filter(x => !(x.a === 'fold' && Math.random() < 0.6)), x = c[Math.floor(Math.random() * c.length)]; seen[x.a] = (seen[x.a] || 0) + 1; assert.ok(!x.amount || x.amount > 0); L.act(t, { half: 'raise', pot: 'raise' }[x.a] || x.a, x.amount); }
      if (!t.over) assert.equal(t.players.reduce((a, q) => a + q.stack + q.total, 0), all); assert.ok(t.players.every(q => q.stack >= 0 && Number.isInteger(q.stack)));
    }
    assert.equal(t.players.reduce((a, q) => a + q.stack, 0), all); assert.equal(t.players.reduce((a, q) => a + q.net, 0), 0); assert.ok(t.win.length > 0, 'somebody wins');
    if (t.shown) { const l = L.live(t), best = Math.max(...l.map(q => P.rank(q.cards.concat(t.board)))); assert.equal(t.board.length, 5); assert.ok(l.some(q => P.rank(q.cards.concat(t.board)) === best && q.won > 0)); if (new Set(l.map(q => q.total)).size > 1) side++; }
  }
  for (const a of ['fold', 'call', 'check', 'half', 'pot', 'raise']) assert.ok(seen[a] > 100, a + seen[a]); assert.ok(side > 20, 'side pots ' + side);
});
// Put you on a street against chosen opponents whose hands are known or a style's range.
function spot({ hero, board, opp, pot = 60, bet = 0, stack = 180, bettor }) {
  const t = table(5); L.start(t, deck(hero)); t.board = P.parse(board); t.info = P.readBoard(t.board); t.players.forEach((p, i) => { p.folded = i > 0 && !opp[i]; p.bet = 0; p.total = 0; p.acted = false; p.stack = stack; });
  const ids = Object.keys(opp).map(Number), each = pot / (ids.length + 1); [0, ...ids].forEach(i => { t.players[i].total = each; });
  ids.forEach(i => { const p = t.players[i]; p.style = opp[i][0]; p.w = opp[i][1] ? P.COMBOS.reduce((w, c, k) => { const h = P.parse(opp[i][1]); if (h.includes(c[0]) && h.includes(c[1])) w[k] = 1; return w; }, new Float64Array(1326)) : P.startWeights(P.STYLES[p.style], P.parse(hero).concat(t.board)); });
  t.cur = 0; t.raises = 0; t.turn = 0; if (bet) { const b = t.players[bettor]; b.bet = bet; b.total += bet; b.stack -= bet; b.acted = true; t.cur = bet; t.step = bet; t.raises = 1; t.aggressor = bettor; } return t;
}
test('coach agrees with the exact one-opponent sums', () => {
  for (const [hero, board, st, pot, bet] of [['Ah Qh', 'Qs 8h 3h', 'station', 30, 0], ['Js Ts', '9s 8d 2c 5s', 'aggro', 40, 30], ['8s 8c', 'Ks Qd 8h 4c 2s', 'tight', 40, 20], ['7h 6h', 'Ac Kh 9d 2s 3c', 'tight', 50, 25]]) {
    const t = spot({ hero, board, opp: { 2: [st] }, pot, bet, bettor: 2 }), o = L.analyse(t, 40000);
    const x = P.options({ hero: P.parse(hero), board: P.parse(board), w: P.startWeights(P.STYLES[st], P.parse(hero + ' ' + board)), style: P.STYLES[st], pot: pot + bet, toCall: bet, stack: 180 });
    near(o.win, x.win, 0.012, hero); near(o.need, x.need, 1e-9); x.list.forEach(y => { const z = o.list.find(q => q.a === y.a); assert.equal(z.amount, y.amount); near(z.ev, y.ev, 0.02 * (pot + bet + (y.amount || 0)), hero + y.a); if (y.folds !== undefined) { near(z.folds, y.folds, 0.012); near(z.called, y.called, 0.02); } }); x.mix.forEach((m, i) => near(o.mix[i], m, 1e-9));
  }
});
test('coach against two known hands, worked out by hand', () => {
  const t = spot({ hero: 'Kh Kd', board: '2c 7d 9h Js 3c', opp: { 1: ['station', 'As Ad'], 3: ['station', 'Qc Qd'] }, pot: 90, bet: 30, bettor: 1 }), o = L.analyse(t, 4000); assert.equal(o.win, 0); near(o.list.find(x => x.a === 'call').ev, -30, 1e-9); assert.equal(o.rivals, 2); near(o.need, 30 / 150, 1e-9); assert.equal(L.gradePost(t, o, 'call').leak, 'call');
  const u = spot({ hero: 'Ah Ad', board: '2c 7d 9h Js 3c', opp: { 1: ['station', 'Ks Kd'], 3: ['station', 'Qc Qd'] }, pot: 90, bet: 30, bettor: 1 }), v = L.analyse(u, 20000), c = P.callChance(P.STYLES.station, u.info.p[P.COMBOS.findIndex(x => P.parse('Qc Qd').includes(x[0]) && P.parse('Qc Qd').includes(x[1]))], 0, 30 / 150);
  assert.equal(v.win, 1); near(v.list.find(x => x.a === 'call').ev, 120 + 30 * c, 0.6, 'the player behind calls by style'); assert.equal(L.gradePost(u, v, 'fold').grade, 'F');
});
test('a short stack is only asked for the price of what it can win', () => {
  const t = spot({ hero: 'Kh Kd', board: '2c 7d 9h Js 3c', opp: { 1: ['aggro'] }, pot: 40, bet: 100, bettor: 1, stack: 180 }); t.players[0].stack = 20; const o = L.analyse(t, 2000), call = o.list.find(x => x.a === 'call'); assert.equal(call.amount, 20); assert.ok(call.allin); near(o.need, 20 / 80, 1e-9); assert.equal(o.list.length, 2); near(call.ev, o.win * 80 - 20, 1e-6);
});
test('facing a raise: advice and grades', () => {
  const g = (n, pos, r, c, up = true) => L.gradeFacing(n, pos, r, up, c);
  assert.equal(g('AA', 0, 1, 'raise').grade, 'A+'); assert.equal(g('AA', 0, 1, 'fold').grade, 'F'); assert.equal(g('AA', 0, 1, 'call').grade, 'B'); assert.equal(g('72o', 2, 1, 'call').leak, 'loose'); assert.equal(g('72o', 2, 1, 'raise').grade, 'F'); assert.equal(g('K8s', 2, 1, 'call').grade, 'A+'); assert.equal(g('K8s', 0, 1, 'call').grade, 'C');
  assert.ok(g('JJ', 0, 1, 'call').ok && g('JJ', 0, 1, 'raise').ok); assert.ok(g('AQs', 0, 2, 'call').ok); assert.ok(g('99', 0, 2, 'fold').ok); assert.ok(g('AA', 0, 3, 'call', false).ok); assert.deepEqual(L.adviseFacing('AA', 0, 3, false), ['call']);
});
test('speed: a five-way flop', () => { const t = spot({ hero: 'Ah Qh', board: 'Qs 8h 3h', opp: { 1: ['station'], 2: ['station'], 3: ['aggro'], 4: ['station'] } }), d = Date.now(); L.analyse(t); const ms = Date.now() - d; console.log('coach ms', ms); assert.ok(ms < 1000); });
test('the table plays like a table: mix of outcomes and best choices', () => {
  const c = {}; let hands = 0, shown = 0, flops = 0, t = L.newTable(['tight', 'aggro', 'station', 'tight', 'aggro']);
  for (; hands < 1500; hands++) { t.players[0].stack = 200; L.start(t); let saw = false; while (!t.over) { if (t.turn < 0) { L.next(t); saw = true; continue; } if (t.turn) { L.bot(t); continue; }
    if (!t.board.length) { const n = P.className(...t.players[0].cards), a = t.raises ? L.adviseFacing(n, L.pos(t, 0), t.raises, L.canRaise(t, 0))[0] : P.opens(n, L.CHART[L.pos(t, 0)]) ? 'raise' : 'fold'; L.act(t, a, a === 'raise' ? L.raiseTo(t, 0) : undefined); continue; }
    const o = L.analyse(t, 300), b = o.list.reduce((a, x) => x.ev > a.ev ? x : a), k = (L.owes(t, t.players[0]) ? 'facing ' : 'checked ') + b.a; c[k] = (c[k] || 0) + 1; L.act(t, { half: 'raise', pot: 'raise' }[b.a] || b.a, b.amount); } if (saw) flops++; if (t.shown) shown++; }
  console.log('flops', flops / hands, 'showdowns', shown / hands, JSON.stringify(c)); assert.ok(flops / hands > 0.3 && shown / hands > 0.1);
});
