const test = require('node:test'), assert = require('node:assert');
const E = require('../app/src/main/assets/engine.js');

// Published six-deck, double-after-split charts. Columns: 2 3 4 5 6 7 8 9 10 A
const base = {
  H17: 'SSSSSSSSSS', H16: 'SSSSSHHHHH', H15: 'SSSSSHHHHH', H14: 'SSSSSHHHHH', H13: 'SSSSSHHHHH', H12: 'HHSSSHHHHH',
  H11: 'DDDDDDDDDH', H10: 'DDDDDDDDHH', H9: 'HDDDDHHHHH', H8: 'HHHHHHHHHH',
  S20: 'SSSSSSSSSS', S19: 'SSSSSSSSSS', S18: 'SDDDDSSHHH', S17: 'HDDDDHHHHH', S16: 'HHDDDHHHHH', S15: 'HHDDDHHHHH', S14: 'HHHDDHHHHH', S13: 'HHHDDHHHHH',
  P1: 'PPPPPPPPPP', P10: 'SSSSSSSSSS', P9: 'PPPPPSPPSS', P8: 'PPPPPPPPPP', P7: 'PPPPPPHHHH', P6: 'PPPPPHHHHH', P5: 'DDDDDDDDHH', P4: 'HHHPPHHHHH', P3: 'PPPPPPHHHH', P2: 'PPPPPPHHHH'
};
const h17 = { H11: 'DDDDDDDDDD', S19: 'SSSSDSSSSS', S18: 'DDDDDSSHHH' };
const lsS17 = { H16: 'SSSSSHHRRR', H15: 'SSSSSHHHRH' };
const lsH17 = { H17: 'SSSSSSSSSR', H16: 'SSSSSHHRRR', H15: 'SSSSSHHHRR', P8: 'PPPPPPPPPR' };
const variants = [
  [{ h17: false, surrender: false }, base], [{ h17: true, surrender: false }, { ...base, ...h17 }],
  [{ h17: false, surrender: true }, { ...base, ...lsS17 }], [{ h17: true, surrender: true }, { ...base, ...h17, ...lsH17 }]
];
for (const [rules, chart] of variants) test('matches published chart ' + JSON.stringify(rules), () => {
  const m = E.build(rules), bad = [];
  for (const row in chart) E.UPS.forEach((u, i) => {
    const allowed = ['H', 'S', 'D'].concat(row[0] === 'P' ? 'P' : [], rules.surrender ? 'R' : []);
    const got = E.bestOf(m.table[row + '-' + u], allowed);
    if (got !== chart[row][i]) bad.push(`${row} v ${u}: got ${got}, chart ${chart[row][i]} ${JSON.stringify(m.table[row + '-' + u])}`);
  });
  assert.deepEqual(bad, []);
});
test('house edge is realistic', () => {
  const e = variants.map(v => E.build(v[0]).edge * 100); console.log(e);
  assert.ok(e.every(x => x > 0.2 && x < 0.8)); assert.ok(e[1] > e[0] && e[2] < e[0]);
});
test('totals', () => {
  assert.deepEqual(E.total([1, 6]), { t: 17, soft: true });
  assert.deepEqual(E.total([1, 6, 10]), { t: 17, soft: false });
  assert.deepEqual(E.total([1, 1, 9]), { t: 21, soft: true });
});
const m = E.build({ h17: true, surrender: true });
test('dealer bust rates match known values', () => {
  assert.ok(Math.abs(m.dealer[6][0] - 0.44) < 0.01, m.dealer[6][0]);
  assert.ok(Math.abs(m.dealer[10][0] - 0.23) < 0.01, m.dealer[10][0]);
});
test('grading scales with cost and respects available actions', () => {
  const all = ['H', 'S', 'D'];
  assert.equal(E.grade(m, 'H20-6', all, 'H').grade, 'F');
  assert.equal(E.grade(m, 'H16-10', ['H', 'S'], 'H').grade, 'A+');
  assert.equal(E.grade(m, 'H16-10', ['H', 'S'], 'S').grade, 'B');
  assert.equal(E.grade(m, 'S18-3', ['H', 'S'], 'S').ok, true); // cannot double with three cards
});
test('index plays', () => {
  assert.equal(E.grade(m, 'H16-10', ['H', 'S'], 'S', 1).viaIndex, true);
  assert.equal(E.grade(m, 'H16-10', ['H', 'S'], 'S', -1).ok, false);
  assert.equal(E.grade(m, 'H13-2', ['H', 'S'], 'H', -2).viaIndex, true);
  assert.equal(E.grade(m, 'H16-10', ['H', 'S', 'D', 'R'], 'R', 5).ok, true);
});
test('every reachable cell can be graded and explained', () => {
  for (const k in m.table) {
    const allowed = ['H', 'S', 'D', 'R'].concat(k[0] === 'P' ? 'P' : []);
    for (const al of [allowed, ['H', 'S']]) {
      const text = E.explain(m, k, E.bestOf(m.table[k], al), al);
      assert.ok(text.length > 20 && !/undefined|NaN/.test(text), k + text);
    }
  }
  for (let u = 1; u <= 10; u++) { for (let t = 4; t <= 20; t++) assert.ok(m.table[`H${t}-${u}`], t); for (let t = 12; t <= 20; t++) assert.ok(m.table[`S${t}-${u}`]); }
});

// Published fewer-deck and no-DAS charts, dealer hits soft 17
const one = { H16: 'SSSSSHHHHH', H13: 'SSSSSHHHHH', H12: 'HHSSSHHHHH', H11: 'DDDDDDDDDD', H10: 'DDDDDDDDHH', H9: 'DDDDDHHHHH', H8: 'HHHDDHHHHH',
  S20: 'SSSSSSSSSS', S19: 'SSSSDSSSSS', S18: 'SDDDDSSHHH', S17: 'DDDDDHHHHH', S16: 'HHDDDHHHHH', S15: 'HHDDDHHHHH', S14: 'HHDDDHHHHH', S13: 'HHDDDHHHHH', P9: 'PPPPPSPPSS', P8: 'PPPPPPPPPP', P1: 'PPPPPPPPPP' };
const decks = [
  [{ decks: 1, das: true }, { ...one, P7: 'PPPPPPPHSH', P6: 'PPPPPPHHHH', P4: 'HHPPPHHHHH', P3: 'PPPPPPPHHH', P2: 'PPPPPPHHHH' }],
  [{ decks: 1, das: false }, { ...one, P7: 'PPPPPPHHSH', P6: 'PPPPPHHHHH', P4: 'HHHDDHHHHH', P3: 'HHPPPPHHHH', P2: 'HPPPPPHHHH' }],
  [{ decks: 2, das: true }, { ...one, H8: 'HHHHHHHHHH', S18: 'DDDDDSSHHH', S17: 'HDDDDHHHHH', S14: 'HHDDDHHHHH', S13: 'HHHDDHHHHH', P7: 'PPPPPPHHHH', P6: 'PPPPPPHHHH', P4: 'HHHPPHHHHH', P3: 'PPPPPPHHHH', P2: 'PPPPPPHHHH' }],
  [{ decks: 6, das: false }, { P9: 'PPPPPSPPSS', P8: 'PPPPPPPPPP', P7: 'PPPPPPHHHH', P6: 'HPPPPHHHHH', P4: 'HHHHHHHHHH', P3: 'HHPPPPHHHH', P2: 'HHPPPPHHHH' }]
];
for (const [r, chart] of decks) test('matches published chart ' + JSON.stringify(r), () => {
  const t = E.build({ h17: true, ...r }).table, bad = [];
  for (const row in chart) E.UPS.forEach((u, i) => { const g = E.bestOf(t[row + '-' + u], ['H', 'S', 'D', 'P']); if (g !== chart[row][i]) bad.push(`${row} v ${u}: ${g} not ${chart[row][i]}`); });
  assert.deepEqual(bad, []);
});
test('6:5 blackjack costs about 1.4%', () => { const d = E.build({ bj: 1.2 }).edge - E.build({}).edge; assert.ok(d > 0.012 && d < 0.016, d); });
test('bets are graded against the count', () => {
  const g = (b, tc, bank = 5000) => E.gradeBet(b, 25, tc, bank).grade;
  assert.equal(g(25, -3), 'A+'); assert.equal(g(100, 4), 'A+'); assert.equal(g(25, 5), 'D'); assert.equal(g(500, 0), 'F'); assert.equal(g(50, 0), 'B');
  assert.equal(g(40, 6, 40), 'A+'); // all you have left
});
test('one decision averages to its own letter', () => { for (const g in E.SCORE) assert.equal(E.letter(E.SCORE[g]), g); });

// Published no-hole-card charts (six decks, double after split, all bets lose to a dealer blackjack)
for (const h17 of [false, true]) test('matches published no-hole-card chart, h17 ' + h17, () => {
  const t = E.build({ h17, peek: false, surrender: false }), us = E.build({ h17, surrender: false }), diff = [];
  for (const row of ['H', 'S', 'P'].flatMap(k => E.ROWS[k].map(n => k + n))) for (const u of E.UPS) {
    const k = row + '-' + u, a = E.bestOf(us.table[k], ['H', 'S', 'D', 'P']), b = E.bestOf(t.table[k], ['H', 'S', 'D', 'P']);
    if (a !== b) diff.push(k + a + b);
  }
  assert.deepEqual(diff.sort(), ['H11-10DH', 'P1-1PH', 'P8-10PH', 'P8-1PH'].concat(h17 ? ['H11-1DH'] : []).sort());
  const cost = t.edge - us.edge; assert.ok(cost > 0.0008 && cost < 0.0015, cost);
});
test('doubling only on 9 to 11', () => {
  const a = E.build({ h17: false, dbl: '9-11' }), b = E.build({ h17: false });
  assert.equal(a.table['S17-5'].D, undefined); assert.equal(a.table['H8-6'].D, undefined); assert.ok(a.table['P5-6'].D && a.table['H9-3'].D);
  assert.equal(E.bestOf(a.table['S18-4'], ['H', 'S', 'D']), 'S'); assert.equal(E.bestOf(a.table['S17-4'], ['H', 'S', 'D']), 'H');
  const cost = a.edge - b.edge; assert.ok(cost > 0.0006 && cost < 0.0015, cost); // published: about 0.09%
});
test('coach rules agree with the engine for every hand and rule set', () => {
  const word = { H: 'hit', S: 'stand', D: 'double', P: 'split', R: 'surrender' }, num = x => x === 'ace' ? 11 : +x;
  for (const r of [{}, { h17: false, peek: false }, { decks: 1, das: false }, { dbl: '9-11', decks: 8 }, { surrender: true, decks: 2 }]) {
    const m = E.build(r);
    for (const k in m.table) for (const al of [['H', 'S', 'D', 'R'].concat(k[0] === 'P' ? 'P' : []), ['H', 'S']]) {
      const text = E.rowRule(m, k, al), up = +k.split('-')[1] === 1 ? 11 : +k.split('-')[1], n = E.nudge(k, al);
      const hit = /always/.test(text) ? [/always (\w+)/.exec(text)[1]] : text.replace(/^.*?: |\.$/g, '').split('; ').filter(p => p.split(' vs ')[1].split(/, | and /).some(x => { const [a, b] = x.split(' to ').map(num); return b ? up >= a && up <= b : up === a; })).map(p => p.split(' vs ')[0]);
      assert.deepEqual(hit, [word[E.bestOf(m.table[k], al)]], k + text);
      assert.ok(n.length > 20 && n.length < 100 && text.length < 110 && !/undefined|NaN/.test(n + text), k + n + text);
      assert.ok(!/surrender|double|split|\bhit\b|\bstand\b/i.test(n), n);
      assert.ok(!/undefined|NaN/.test(E.explain(m, k, E.bestOf(m.table[k], al), al)));
    }
  }
});

const fullShoe = d => [0, ...Array(9).fill(4 * d), 16 * d];
test('counted shoe: matches the chart when full, known count plays appear when it changes', () => {
  const m = E.build({ decks: 6, h17: true }), HS = ['H', 'S'], left = fullShoe(6);
  assert.equal(E.shoePlay(m, left, [10, 6], 10, HS).best, 'H');
  const rich = left.slice(), poor = left.slice(); for (const c of [2, 3, 4, 5, 6]) rich[c] -= 9; poor[10] -= 40;
  assert.equal(E.shoePlay(m, rich, [10, 6], 10, HS).best, 'S'); assert.equal(E.shoePlay(m, rich, [10, 2], 3, HS).best, 'S'); assert.equal(E.shoePlay(m, poor, [10, 2], 4, HS).best, 'H'); assert.equal(E.shoePlay(m, poor, [10, 3], 2, HS).best, 'H');
  const e = x => E.shoeEdge(m.rules, x); assert.ok(e(rich) < 0 && e(poor) > e(left) && Math.abs(e(left) - m.edge) < 0.002);
});
