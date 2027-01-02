// The course: structure, every card example, and every number it teaches.
const test = require('node:test'), assert = require('node:assert');
const P = require('../poker/src/main/assets/poker-engine.js'), L = require('../poker/src/main/assets/poker-live.js'), B = require('../poker/src/main/assets/poker-lessons.js');
const all = B.LEVELS.flatMap(v => v.l), near = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m} ${a} should be ${b} +/- ${tol}`);
const split = t => { const p = t.split(';'), n = p[p.length - 1][0] === '=' ? p.pop() : ''; return { n, g: p.map(x => ({ t: x.split(':')[0], c: P.parse(x.split(':')[1]) })) }; };
const byId = id => all.find(l => l.id === id), flopOuts = t => { const g = split(t).g; return P.outs(g[0].c, g.slice(1).flatMap(x => x.c)).length; };

test('structure: ids, pages, questions, answers', () => {
  assert.equal(all.length, 25); assert.equal(new Set(all.map(l => l.id)).size, 25); assert.equal(new Set(B.WORDS.map(w => w[0])).size, B.WORDS.length);
  for (const l of all) { assert.ok(l.p.length >= 4 && l.q.length === 3 && l.t && l.s, l.id); assert.ok([null, undefined, 'win', 'open', 'odds', 'call'].includes(l.d));
    for (const p of l.p) assert.ok(p.length === 3 && p[0] && p[1].length > 40, l.id + p[0]);
    for (const q of l.q) { assert.ok(q[0] && q[3] && Array.isArray(q[2]) && q[2].length === 2, l.id + q[0]); assert.equal(new Set([q[1], ...q[2]]).size, 3, q[0]); } }
  const tags = JSON.stringify(B).match(/<\/?[a-z]+/g) || []; for (const t of ['b', 'ul', 'ol', 'li', 'p']) assert.equal(tags.filter(x => x === '<' + t).length, tags.filter(x => x === '</' + t).length, t);
});
test('every card example is legal', () => {
  for (const l of all) for (const t of [...l.p.map(p => p[2]), ...l.q.map(q => q[4])].filter(Boolean)) { const { n, g } = split(t), c = g.flatMap(x => x.c);
    assert.ok(c.every(x => x >= 0 && x < 52), t); assert.equal(new Set(c).size, c.length, 'repeated card ' + t); assert.ok(g.every(x => x.c.length <= 5), t);
    if (n === '=') assert.ok(c.length >= 5 && g[0].t === 'You', t); if (n === '==') assert.ok(g.length === 3 && g[2].c.length === 5, t); const b = g.filter(x => /Board|Flop|Turn|River/.test(x.t)).reduce((a, x) => a + x.c.length, 0); assert.ok([0, 3, 4, 5].includes(b), t); }
});
test('every “which wins” question has the right answer', () => {
  let n = 0; for (const l of all) for (const q of l.q) if (/^Which wins/.test(q[0])) { const g = split(q[4]).g, d = P.rank(g[0].c.concat(g[2].c)) - P.rank(g[1].c.concat(g[2].c)); assert.equal(q[1], d > 0 ? 'Hand 1' : d < 0 ? 'Hand 2' : 'Split pot', q[4]); n++; } assert.equal(n, 3);
  const made = (id, i) => { const { g } = split(byId(id).p[i][2]); return g[0].t === 'You' ? P.describe(P.rank(g.flatMap(x => x.c))) : [0, 1].map(k => P.describe(P.rank(g[k].c.concat(g[2].c)))); }, win = (id, i) => { const { g } = split(byId(id).p[i][2]); return Math.sign(P.rank(g[0].c.concat(g[2].c)) - P.rank(g[1].c.concat(g[2].c))); };
  assert.equal(made('ranks', 1), 'Straight, five high'); assert.equal(win('ranks', 2), 1); assert.equal(win('ranks', 3), 1); assert.equal(win('ranks', 4), 0); assert.deepEqual(made('ranks', 2).map(x => x.split(',')[0]), ['Flush', 'Straight']);
  assert.deepEqual(made('board', 4), ['Two pair, kings and fives', 'Two pair, aces and kings']); assert.equal(win('board', 4), -1); assert.equal(made('board', 5), 'Straight, ace high'); assert.equal(win('groups', 5), -1); assert.equal(win('facing', 3), -1); assert.equal(win('implied', 4), -1);
  assert.match(made('board', 3), /^Flush/); assert.match(P.describe(P.rank(split(byId('board').q[2][4]).g.flatMap(x => x.c))), /^Straight, nine/);
  for (const [id, i] of [['groups', 2], ['implied', 2], ['ev', 4], ['value', 2], ['value', 3], ['value', 5], ['stacks', 4], ['mistakes', 3]]) assert.match(made(id, i), /^Three/, id + i);
  for (const [id, i] of [['actions', 1], ['actions', 2], ['groups', 3], ['value', 0], ['stacks', 1], ['stacks', 2], ['later', 1], ['later', 5]]) assert.match(made(id, i), /^Pair/, id + i);
  for (const [id, i] of [['ev', 3], ['bluff', 0], ['bluff', 4], ['draws', 5]]) assert.match(made(id, i), /high|Pair of deuces/, id + i);
  // 9-8-7 already makes a straight with J-10, 10-6 and 6-5.
  for (const h of ['Jc Tc', 'Tc 6d', '6d 5c']) assert.equal(P.cat(P.rank(P.parse(h + ' 9c 8d 7s'))), 4);
  const best = P.COMBOS.filter(c => !P.parse('Ah 9h 4h Ks 7c').some(x => c.includes(x))).reduce((m, c) => Math.max(m, P.rank([...c, ...P.parse('Ah 9h 4h Ks 7c')])), 0); assert.equal(P.cat(best), 5);
});
test('outs in the examples and questions', () => {
  assert.equal(flopOuts('You:Ah 8h;Flop:Kh 5h 2c'), 9);
  for (const [i, n] of [[0, 9], [1, 15], [2, 8], [3, 8], [4, 4], [5, 15]]) assert.equal(flopOuts(byId('outs').p[i][2]), n, 'outs page ' + i); assert.equal(flopOuts(byId('outs').q[0][4]), 4); assert.equal(flopOuts(byId('outs').q[2][4]), 15);
  assert.equal(flopOuts(byId('draws').p[2][2]), 4); assert.equal(flopOuts(byId('draws').p[3][2]), 4); assert.equal(flopOuts(byId('draws').q[0][4]), 4); assert.equal(flopOuts(byId('draws').q[2][4] || byId('draws').p[1][2]), 15); assert.equal(flopOuts(byId('potodds').p[4][2]), 9); assert.equal(flopOuts(byId('implied').p[1][2]), 9);
  near(P.hit(9, 2), 0.35, 0.005, 'flush by river'); near(P.hit(9, 1), 0.2, 0.01, 'flush on river'); near(P.hit(4, 1), 0.09, 0.005, 'gutshot'); assert.ok(P.hit(15, 2) > 0.5);
});
test('prices and sums', () => {
  const need = (b, pot) => b / (pot + 2 * b); for (const [b, pot, n] of [[1, 3, 20], [1, 2, 25], [2, 3, 29], [1, 1, 33], [2, 1, 40], [30, 90, 20], [30, 60, 25], [60, 60, 33], [20, 40, 25]]) assert.equal(Math.round(need(b, pot) * 100), n);
  for (const [b, pot, n] of [[1, 3, 25], [1, 2, 33], [2, 3, 40], [1, 1, 50]]) assert.equal(Math.round(b / (pot + b) * 100), n); near(4 / 13, 0.31, 0.003, 'blind');
  near(0.25 * 80 - 0.75 * 20, 5, 1e-9, 'ev'); near(0.4 * 60 - 0.6 * 20, 12, 1e-9, 'ev'); near(0.5 * 60 - 0.5 * 30, 15, 1e-9, 'ev'); const h = 9 / 46; near((1 - h) * 20 / h - 60, 22, 0.5, 'implied'); assert.equal(13 * 2 * 2 * 2, 104); near(194 / 13, 15, 0.1, 'spr');
});
test('dealing odds and ways', () => {
  const c = n => P.NAMES.filter(n).length; assert.equal(1326 / c(n => n === 'AA'), 221); assert.equal(c(n => n === 'TT'), 6); assert.equal(c(n => n === 'AKs'), 4); assert.equal(c(n => n === 'AKo'), 12);
  const ways = (f, dead) => P.COMBOS.filter((x, i) => f(P.NAMES[i]) && !P.parse(dead).some(d => x.includes(d))).length, dead = 'Qs Qd Kh 8c 3d';
  assert.equal(ways(n => n[0] + n[1] === 'AK', dead), 12); assert.equal(ways(n => n[0] + n[1] === 'KQ', dead), 6); assert.equal(ways(n => n === '88' || n === '33', dead), 6); assert.equal(ways(n => n[0] + n[1] === 'AQ' || n === 'JTs', dead), 12); assert.equal(ways(n => n === 'KK', 'Kh 8c 3d'), 3); assert.equal(ways(n => n[0] + n[1] === 'AK', 'Ad 7c 2s'), 12);
  const C = (n, k) => k ? n * C(n - 1, k - 1) / k : 1; near(1 - C(48, 3) / C(50, 3), 0.12, 0.003, 'set'); near(1 - C(44, 3) / C(50, 3), 1 / 3, 0.02, 'pair');
});
test('hand against hand, by dealing them out', () => {
  const run = (a, b, n) => { let s = 0; const k = P.parse(a + ' ' + b); for (let i = 0; i < n; i++) { const d = P.shuffled(k).slice(0, 5), x = P.rank(k.slice(0, 2).concat(d)), y = P.rank(k.slice(2).concat(d)); s += x > y ? 1 : x === y ? 0.5 : 0; } return s / n; }, N = 60000;
  near(run('As Ah', 'Kc Kd', N), 0.82, 0.012, 'AA KK'); near(run('Qs Qh', 'Ac Kd', N), 0.57, 0.012, 'QQ AK'); near(run('As Kd', 'Ac Qh', N), 0.74, 0.015, 'AK AQ'); near(run('As Kd', '7h 6h', N), 0.58, 0.012, 'AK 76s'); near(run('Ac Td', 'Ah Ks', N), 0.25, 0.02, 'AT AK');
  const many = (h, o) => { let s = 0; const k = P.parse(h); for (let i = 0; i < N; i++) { const d = P.shuffled(k), b = d.slice(0, 5), x = P.rank(k.concat(b)); let best = 0, t = 1; for (let j = 0; j < o; j++) { const y = P.rank(d.slice(5 + 2 * j, 7 + 2 * j).concat(b)); if (y > best) best = y; if (y === x) t++; } s += x > best ? 1 : x === best ? 1 / t : 0; } return s / N; };
  near(many('As Ah', 1), 0.85, 0.01, 'AA one'); near(many('As Ah', 5), 0.5, 0.02, 'AA five'); near(many('9s 8s', 1) - many('9s 8h', 1), 0.03, 0.012, 'suited');
});
test('advice agrees with the app’s own chart and coach', () => {
  const pct = s => Math.round(P.NAMES.filter(n => P.opens(n, s)).length / 13.26); assert.deepEqual([0, 1, 2, 3].map(pct), [16, 21, 29, 42]);
  assert.ok(!P.opens('KTo', 0) && P.opens('KTo', 1) && P.opens('K8s', 3) && !P.opens('K8s', 0)); const f = (n, ps, r) => L.adviseFacing(n, ps, r, true)[0];
  assert.equal(f('KJo', 0, 1), 'fold'); assert.equal(f('JTs', 0, 1), 'call'); assert.equal(f('KK', 0, 1), 'raise'); assert.equal(f('72o', 2, 1), 'fold'); assert.equal(f('A4s', 2, 1), 'call'); assert.equal(f('97s', 2, 1), 'call'); assert.equal(f('Q4o', 2, 1), 'fold'); assert.equal(f('TT', 0, 2), 'call'); assert.equal(f('AQs', 0, 2), 'call'); assert.equal(f('99', 0, 2), 'fold'); assert.equal(f('K8s', 2, 1), 'call');
  const g = L.gradeFacing; assert.ok(P.PREMIUM.AA && g);
  // A winner at 5 big blinds per 100 hands, with a usual swing of 90 per 100: chance of being behind after 10,000.
  const z = 500 / 900, t = 1 / (1 + 0.2316419 * z), tail = Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); near(tail, 0.3, 0.02, 'swings');
});
