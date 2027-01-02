// Drives the real page in Chromium. Needs Playwright: node --test test/ui.test.js
const test = require('node:test'), assert = require('node:assert'), path = require('path'), fs = require('fs');
const { chromium } = require('playwright');
const URL = 'file://' + path.resolve(__dirname, '../app/src/main/assets/index.html');
const SHOTS = process.env.SHOTS; if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(() => browser.close());
async function open(save, size = { width: 384, height: 780 }) {
  const ctx = await browser.newContext({ viewport: size }), p = await ctx.newPage();
  p.errors = []; p.on('pageerror', e => p.errors.push(e.message));
  // Seed after load, not in an init script: those can run before stored data is visible and wipe it.
  await p.goto(URL);
  await p.evaluate(s => localStorage.setItem('blackjack-master-1', JSON.stringify(s)), { intro: true, ...save });
  await p.reload();
  p.a = (a, v) => p.click(`[data-a="${a}"]` + (v === undefined ? '' : `[data-v="${v}"]`));
  p.shot = async n => { if (SHOTS) { await p.waitForTimeout(300); await p.screenshot({ path: `${SHOTS}/${n}.png` }); } };
  p.until = async ph => { await p.waitForFunction(x => __game.G.phase === x && !__game.busy, ph); if (ph === 'over') await p.waitForTimeout(650); };
  p.fits = async () => assert.ok(await p.evaluate(() => { const s = document.getElementById('screen'); return s.scrollWidth <= innerWidth && s.scrollHeight <= s.clientHeight + 1 && (t => { const b = t.getBoundingClientRect(); return [...t.querySelectorAll('.seat,.mid,.bots')].every(x => { const r = x.getBoundingClientRect(); return r.top >= b.top - 1 && r.bottom <= b.bottom + 1; }); })(document.querySelector('.table')); }), 'table overflows');
  return p;
}
const stack = (p, c) => p.evaluate(x => __game.stack(x), c); // order: you, dealer up, you, hole, then draws
const bank = p => p.evaluate(() => __game.S.bank);

test.describe('app', { concurrency: 3 }, () => {
test('intro, wrong play is graded and explained, result pays', async () => {
  const p = await open({ intro: false });
  await p.shot('intro'); await p.a('close'); await p.waitForTimeout(250); await p.shot('bet');
  await stack(p, ['10', '6', '4', '10', '10', '5']); await p.a('deal'); await p.until('play'); await p.shot('play');
  await p.a('act', 'H'); await p.waitForSelector('#sheet.open');
  assert.match(await p.textContent('#sheet'), /Best move: stand/); await p.shot('wrong');
  await p.a('close'); await p.until('over');
  assert.equal(await bank(p), 975); await p.shot('over');
  await p.a('review'); await p.shot('review'); assert.deepEqual(p.errors, []);
});
test('blackjack pays 3 to 2; push; surrender; double; insurance', async () => {
  const p = await open({});
  await stack(p, ['A', '9', 'K', '9']); await p.a('deal'); await p.until('over'); assert.equal(await bank(p), 1037.5);
  await stack(p, ['10', '9', '9', 'K']); await p.a('deal'); await p.until('play'); await p.a('act', 'S'); await p.until('over'); assert.equal(await bank(p), 1037.5);
  await stack(p, ['10', '10', '6', '9']); await p.a('deal'); await p.until('play'); await p.a('act', 'R'); await p.until('over'); assert.equal(await bank(p), 1025);
  await stack(p, ['6', '6', '5', '10', '10', '10']); await p.a('deal'); await p.until('play'); await p.a('act', 'D'); await p.until('over'); assert.equal(await bank(p), 1075);
  await stack(p, ['10', 'A', '9', 'K']); await p.a('deal'); await p.until('ins'); await p.shot('insurance'); await p.a('ins', 1);
  await p.waitForSelector('#sheet.open'); await p.a('close'); await p.until('over'); assert.equal(await bank(p), 1075);
  assert.equal(await p.evaluate(() => __game.S.decisions), 4); assert.deepEqual(p.errors, []);
});
for (const size of [{ width: 384, height: 780 }, { width: 320, height: 520 }]) test('split to four hands fits ' + size.width, async () => {
  const p = await open({}, size);
  await stack(p, ['8', '6', '8', '10', '8', '8', '3', '10', '2', '10', '10', '10', '10']);
  await p.a('deal'); await p.until('play'); await p.fits(); await p.a('act', 'P'); await p.until('play');
  await p.a('act', 'P'); await p.until('play'); await p.fits();
  for (let i = 0; i < 12 && await p.evaluate(() => __game.G.phase !== 'over'); i++) {
    const a = await p.evaluate(() => { const h = __game.G.hands[__game.G.active].cards; const b = [...document.querySelectorAll('[data-a=act]')].find(x => x.dataset.v === 'P'); return b && !b.disabled && h[0].v === h[1].v ? 'P' : 'S'; });
    await p.a('act', a); await p.waitForTimeout(400);
    if (await p.$('#sheet.open')) await p.a('close');
    await p.waitForFunction(() => !__game.busy);
  }
  await p.fits(); await p.shot('split-' + size.width);
  assert.equal(await p.evaluate(() => __game.G.hands.length), 4); assert.deepEqual(p.errors, []);
});
test('result line shows the same grade as the correction', async () => {
  const p = await open({});
  await stack(p, ['7', '8', '8', 'A']); await p.a('deal'); await p.until('play'); await p.a('act', 'S'); await p.waitForSelector('#sheet.open');
  assert.equal(await p.textContent('#sheet .mark'), 'D'); await p.a('close'); await p.until('over'); assert.match(await p.textContent('.mid'), /Decision grade: D/);
});
test('double blackjack is a push, and a late tap does not skip the result', async () => {
  const p = await open({});
  await stack(p, ['10', 'K', 'A', 'A']); await p.a('deal');
  await p.waitForFunction(() => __game.G.phase === 'over'); await p.a('bet'); // lands where Stand was
  assert.equal(await p.evaluate(() => __game.G.phase), 'over'); assert.match(await p.textContent('.mid'), /You break even/);
  assert.equal(await bank(p), 1000); assert.equal(await p.evaluate(() => __game.S.decisions), 0);
  await p.waitForTimeout(650); await p.a('bet'); assert.equal(await p.evaluate(() => __game.G.phase), 'bet');
});
test('hands with many cards stay on screen', async () => {
  for (const [w, h] of [[320, 568], [360, 740], [393, 851]]) for (const you of [true, false]) {
    const p = await open({ set: { coach: 'quiet', h17: true } }, { width: w, height: h });
    // you draw nine cards to 15, or the dealer draws ten to 17
    await stack(p, you ? ['2', '10', '2', '7', '2', '2', '2', '2', 'A', 'A', 'A'] : ['10', '2', '10', '2', '2', '2', '2', '2', 'A', 'A', 'A', '2']);
    await p.a('deal'); await p.until('play'); if (you) for (let i = 0; i < 7; i++) { await p.a('act', 'H'); await p.until('play'); }
    await p.a('act', 'S'); await p.until('over');
    const n = await p.evaluate(() => Math.max(__game.G.dealer.length, __game.G.hands[0].cards.length)); assert.ok(n >= 8, 'cards ' + n);
    const out = await p.evaluate(() => [document.getElementById('screen').scrollWidth - innerWidth, ...[...document.querySelectorAll('.table .card')].map(c => { const r = c.getBoundingClientRect(); return Math.max(r.right - innerWidth, -r.left); })]);
    assert.ok(Math.max(...out) <= 0, `${w} ${you}: ${Math.max(...out)}px over`); await p.close();
  }
});
test('insurance needs enough chips', async () => {
  const p = await open({ bank: 30, bet: 25 }); await stack(p, ['10', 'A', '9', '7', '10']); await p.a('deal'); await p.until('ins');
  assert.equal(await p.locator('[data-a=ins][data-v="1"]').isDisabled(), true); await p.a('ins', 0); await p.until('play'); assert.equal(await bank(p), 5);
});
const RK = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const liveTap = p => async (...c) => { for (const x of c) await p.a('card', RK.indexOf(x)); }, liveMid = p => () => p.textContent('.mid');
test('live: plays, results, record, undo and restart', async () => {
  const p = await open({ set: { online: true, decks: 8, h17: false, surrender: false } }), tap = liveTap(p), mid = liveMid(p), rec = () => p.evaluate(() => __game.S.live.rec.map(x => x.n)), seen = () => p.evaluate(() => __game.V.seen.reduce((a, b) => a + b));
  await p.a('tab', 'live'); assert.match(await p.textContent('#sheet'), /Check your casino’s terms/); await p.a('settings', 'online'); await p.a('close'); await p.waitForTimeout(250); await p.shot('live-empty');
  await tap('10', 'K', '6'); assert.match(await mid(), /Hit/); await p.shot('live-hit'); await p.a('lwhy'); assert.match(await p.textContent('#sheet'), /Hard 16 vs 10[\s\S]*413 cards not seen/); await p.a('close'); await p.waitForTimeout(250);
  await tap('9'); assert.match(await mid(), /hidden card/); await p.a('lskip'); assert.match(await mid(), /You lose \$10/); assert.deepEqual(await rec(), [-10]); assert.equal(await seen(), 4);
  await p.a('lundo'); assert.deepEqual(await rec(), []); await tap('7'); assert.deepEqual(await rec(), [-10]); assert.equal(await seen(), 5); // bust ends it after the hidden card
  await tap('6', '8', '8'); assert.match(await mid(), /Split/); await p.a('lact', 'P'); await tap('3'); assert.match(await mid(), /Double/); await p.a('lact', 'D'); await tap('10'); await tap('10'); assert.match(await mid(), /Stand/); await p.shot('live-hands'); await p.a('lact', 'S');
  assert.match(await mid(), /hidden card/); await tap('10'); assert.match(await mid(), /Dealer has 16/); await tap('9'); assert.match(await mid(), /You win \$30/); await p.shot('live-win'); assert.deepEqual(await rec(), [-10, 30]);
  await p.a('lnew'); await p.a('lbet', 1); await tap('9', 'A', 'K'); await p.a('lskip'); assert.deepEqual(await rec(), [-10, 30, 22.5]);
  await tap('A', '10', '9'); assert.match(await mid(), /Insurance: no/); await p.a('lbj'); assert.match(await mid(), /You lose \$15.*Dealer has blackjack/); await tap('A', 'A', 'K', 'Q'); assert.match(await mid(), /Push/);
  const n = await seen(); await p.a('loth'); await tap('2', '3', '4'); assert.equal(await seen(), n + 3); await p.shot('live-others'); await p.click('.lacts [data-a=loth]');
  await p.reload(); await p.a('tab', 'live'); assert.equal(await seen(), n + 3); assert.equal((await rec()).length, 5); await p.a('lrec'); assert.match(await p.textContent('#sheet'), /\+\$27\.50[\s\S]*2Won2Lost1Tied/); await p.shot('live-record');
  await p.click('#sheet [data-a=lshoe]'); await p.waitForTimeout(250); assert.equal(await seen(), 0); assert.equal((await rec()).length, 5);
  await p.a('lrec'); await p.a('lcarry', 0); await p.a('close'); await p.waitForTimeout(250); await tap('6', '10', '10'); await p.a('lact', 'S'); await tap('10', '10'); await tap('5'); assert.equal(await seen(), 1); assert.equal(await p.evaluate(() => __game.S.decisions), 0); assert.deepEqual(p.errors, []);
});
test('live: chart play on a fresh shoe, count changes it, used-up cards are blocked', async () => {
  const p = await open({ liveSeen: 2, set: { decks: 6, h17: true, surrender: false } }), tap = liveTap(p), mid = liveMid(p); await p.a('tab', 'live');
  const bad = await p.evaluate(() => { const out = [], m = __game.model, c = (a, v) => document.querySelector(`[data-a="${a}"]` + (v === undefined ? '' : `[data-v="${v}"]`)).click(); let differ = 0;
    for (let u = 0; u < 10; u++) for (let a = 0; a < 10; a++) for (let b = 0; b < 10; b++) { c('card', u); c('card', a); c('card', b); const t = document.querySelector('.mid').textContent, v = [a + 1, b + 1];
      if (Engine.total(v).t !== 21) { const al = ['H', 'S', 'D'].concat(a === b ? 'P' : []), k = Engine.cellKey(v, u + 1, true), want = Engine.bestOf(m.table[k], al), got = Object.keys(Engine.NAMES).find(n => t.includes('Best move' + Engine.NAMES[n])); if (got !== want) { differ++; if (!/Changed by the count/.test(t) || m.table[k][want] - m.table[k][got] > 0.02) out.push(k + got + want); } }
      c('lundo'); c('lundo'); c('lundo'); }
    if (differ > 12) out.push('differs ' + differ); return out; });
  assert.deepEqual(bad.slice(0, 5), []);
  await tap('10', '10', '6'); assert.match(await mid(), /Hit/); for (let i = 0; i < 3; i++) await p.a('lundo');
  await p.a('loth'); await p.evaluate(() => { for (let i = 0; i < 12; i++) for (const r of [1, 2, 3, 4, 5]) document.querySelector(`[data-a=card][data-v="${r}"]`).click(); }); await p.click('.lacts [data-a=loth]');
  await tap('10', '10', '6'); assert.match(await mid(), /Stand.*Changed by the count/); assert.match(await p.textContent('.bar'), /\+59/); await p.shot('live-count'); await p.a('lwhy'); assert.match(await p.textContent('#sheet'), /chart says hit/); await p.shot('live-why'); await p.a('close'); await p.waitForTimeout(250);
  await p.a('loth'); await p.evaluate(() => { for (let i = 0; i < 40; i++) document.querySelector('[data-a=card][data-v="4"]').click(); }); assert.equal(await p.evaluate(() => __game.V.seen[4]), 24); assert.equal(await p.locator('[data-a=card][data-v="4"]').isDisabled(), true); assert.deepEqual(p.errors, []);
});
test('live: random full shoes add up', async () => {
  for (const set of [{ online: true, decks: 2, peek: false, surrender: false, dbl: '9-11' }, { decks: 1, surrender: true, h17: true }]) {
    const p = await open({ liveSeen: 2, set: { ...set, sound: false } }); await p.a('tab', 'live');
    const r = await p.evaluate(() => { const bad = []; let hands = 0, deck = []; const R = n => Math.floor(Math.random() * n), c = b => b.click();
      for (let i = 0; i < 2500; i++) { const V = __game.V, v0 = V.seen.reduce((a, b) => a + b), btn = [...document.querySelectorAll('#screen [data-a]:not(:disabled)')].filter(b => /^(card|lact|lskip|lbj|lins|lundo)$/.test(b.dataset.a)), keys = btn.filter(b => b.dataset.a === 'card'), rest = btn.filter(b => b.dataset.a !== 'card');
        if (V.seen.reduce((a, b) => a + b) > V.decks * 52 - 22 && (V.res || !V.up)) { document.querySelector('[data-a=lshoe]').click(); continue; }
        if (!keys.length) { bad.push('no keys'); break; }
        const n = __game.S.live.rec.length, b = Math.random() < .35 && rest.length ? rest[R(rest.length)] : keys[R(keys.length)]; c(b); const W = __game.V, t = document.getElementById('screen').textContent;
        if (/undefined|NaN/.test(t)) bad.push('text ' + b.dataset.a); if (W.seen.some(x => x > W.decks * 4 || x < 0)) bad.push('seen');
        const shown = W.d.length + W.hands.reduce((a, h) => a + h.c.length, 0); if (W.seen.reduce((a, b) => a + b) < shown) bad.push('fewer seen than shown');
        if (b.dataset.a !== 'lundo' && W.res && !(V.res && V === W && n === __game.S.live.rec.length)) { hands++; const last = __game.S.live.rec[__game.S.live.rec.length - 1]; const net = W.hands.reduce((a, h) => a + h.net, 0) * 10 + (W.ins ? (W.res.bj ? 10 : -5) : 0); if (Math.abs(last.n - net) > 1e-9 || Math.abs(W.res.net - net) > 1e-9) bad.push('net'); } }
      return { bad: [...new Set(bad)], hands }; });
    assert.deepEqual(r.bad, []); assert.ok(r.hands > 100, r.hands); assert.deepEqual(p.errors, []); await p.close();
  }
});
test('live fits every screen size', async () => {
  const out = [];
  for (const [w, h] of [[320, 520], [320, 568], [360, 640], [384, 780], [412, 915]]) {
    const p = await open({ liveSeen: 2 }, { width: w, height: h }), tap = liveTap(p); await p.a('tab', 'live');
    const fits = async n => { await p.waitForTimeout(400); const b = await p.evaluate(() => { const s = document.getElementById('screen'), t = document.querySelector('.table').getBoundingClientRect(), m = document.querySelector('.mid').getBoundingClientRect(), q = [...document.querySelectorAll('.cbtn')].map(x => x.getBoundingClientRect()), o = []; if (s.scrollWidth > innerWidth || s.scrollHeight > s.clientHeight + 1) o.push('scroll'); document.querySelectorAll('.table .card,.table .slot,.table .tot b,.mid>*').forEach(e => { const r = e.getBoundingClientRect(); if (r.top < t.top || r.bottom > t.bottom || r.left < 0 || r.right > innerWidth) o.push('off ' + e.className); if (q.some(k => r.right > k.left && r.left < k.right && r.bottom > k.top && r.top < k.bottom)) o.push('corner ' + e.className); }); document.querySelectorAll('.table .card').forEach(e => { const r = e.getBoundingClientRect(); if (r.bottom > m.top + 1 && r.top < m.bottom - 1) o.push('over'); }); return o; }); if (b.length) out.push(w + 'x' + h + ' ' + n + ' ' + [...new Set(b)]); };
    await fits('empty'); await p.a('loth'); await fits('others'); await p.click('.lacts [data-a=loth]'); await tap('A', '10', '6'); await fits('two'); await p.shot('live-' + w + 'x' + h); await p.a('lact', 'S'); await tap('2', '3'); await fits('dealer'); await p.a('lundo'); await tap('A', 'A', 'A'); await fits('long dealer'); await p.a('lshoe').catch(() => 0);
    await p.evaluate(() => { while (__game.V.up) document.querySelector('[data-a=lundo]').click(); });
    await tap('6', '2', '2', '2', '2', '2', '2', 'A', 'A', 'A'); await fits('nine'); await p.evaluate(() => { while (__game.V.up) document.querySelector('[data-a=lundo]').click(); });
    await tap('6', '8', '8'); await p.a('lact', 'P'); await tap('8'); await p.a('lact', 'P'); await tap('8'); await p.a('lact', 'P'); await tap('2', '2', '2'); await fits('four hands'); await p.shot('live4-' + w + 'x' + h);
    await p.evaluate(() => { for (let i = 0; i < 4; i++) { const b = document.querySelector('[data-a=lact][data-v=S]'); if (b) b.click(); else document.querySelector('[data-a=card][data-v="9"]').click(); } }); await p.close();
  }
  assert.deepEqual(out, []);
});
test('split aces get one card each', async () => {
  const p = await open({});
  await stack(p, ['A', '6', 'A', '10', '5', '9', '10']); await p.a('deal'); await p.until('play'); await p.a('act', 'P'); await p.until('over');
  assert.deepEqual(await p.evaluate(() => __game.G.hands.map(h => h.cards.length)), [2, 2]); assert.equal(await bank(p), 1050);
});
test('drill, chart and report', async () => {
  const p = await open({});
  await p.a('tab', 'drill'); await p.shot('drill-menu'); await p.a('start');
  for (let i = 0; i < 20; i++) {
    const a = await p.evaluate(i => { const m = Engine.build({ h17: true, surrender: true }), k = __game.D.key; return i % 4 === 0 ? 'S' : Engine.bestOf(m.table[k], ['H', 'S', 'D', 'R'].concat(k[0] === 'P' ? 'P' : [])); }, i);
    if (i === 1) await p.shot('drill');
    await p.a('answer', a);
    await p.waitForFunction(n => document.querySelector('#sheet.open') || !__game.D.on || (__game.D.log.length === n && !__game.D.lock), i + 1);
    if (await p.$('#sheet.open')) { await p.a('close'); await p.waitForFunction(() => !__game.D.lock || !__game.D.on); await p.waitForTimeout(230); }
  }
  await p.waitForSelector('.report'); await p.shot('drill-done');
  assert.equal(await p.evaluate(() => __game.S.decisions), 20);
  await p.a('tab', 'chart'); await p.shot('chart'); await p.a('cell', 'H16-10'); await p.shot('cell'); await p.a('close'); await p.waitForTimeout(250);
  await p.a('cmode', 'me'); await p.shot('mastery'); await p.a('tab', 'report'); await p.shot('report');
  await p.reload(); assert.equal(await p.evaluate(() => __game.S.decisions), 20);
  await p.a('tab', 'report'); await p.a('settings'); await p.shot('settings');
  assert.equal(await p.evaluate(() => onBack()), true); assert.equal(await p.evaluate(() => onBack()), true); assert.equal(await p.evaluate(() => onBack()), false);
  assert.deepEqual(p.errors, []);
});
test('counting drills', async () => {
  const p = await open({});
  await p.a('tab', 'count'); await p.shot('count-menu'); await p.a('speed', 450); await p.a('ncards', 51); await p.a('startCount'); await p.shot('flash');
  await p.waitForFunction(() => __game.C.mode === 'ask', null, { timeout: 40000 });
  const real = await p.evaluate(() => __game.C.real); for (let i = 0; i < Math.abs(real); i++) await p.a('step', Math.sign(real));
  await p.a('checkCount'); assert.match(await p.textContent('.report'), /Exactly right/); assert.equal(await p.evaluate(() => __game.S.fullDeck), true);
  await p.a('startTC'); await p.shot('tc');
  for (let i = 1; i <= 10; i++) { await p.waitForFunction(n => __game.C.q === n && __game.C.picked === null, i); await p.a('tcpick', await p.evaluate(() => __game.C.real)); }
  await p.waitForFunction(() => __game.C.mode === 'tcdone'); assert.equal(await p.evaluate(() => __game.S.tcBest), 10); assert.deepEqual(p.errors, []);
});
test('bet sizing is graded against the count', async () => {
  const p = await open({ bank: 5000, bet: 500, set: { count: true } });
  await stack(p, ['10', '9', 'K', '8']); await p.a('deal'); await p.waitForSelector('#sheet.open');
  assert.match(await p.textContent('#sheet'), /Better bet: \$25/); await p.shot('bet-grade'); await p.a('close'); await p.until('play');
  await p.a('act', 'S'); assert.match(await p.textContent('#stamp'), /Best move: stand/); await p.shot('stamp'); await p.until('over'); await p.waitForTimeout(1000); assert.equal(await p.evaluate(() => getComputedStyle(document.getElementById('stamp')).visibility), 'hidden'); await p.a('review'); assert.match(await p.textContent('#sheet'), /Bet \$500 at true count/); assert.deepEqual(p.errors, []);
});
test('6 to 5 blackjack pays $30 on $25', async () => {
  const p = await open({ set: { bj: 1.2 } });
  await stack(p, ['A', '9', 'K', '9']); await p.a('deal'); await p.until('over'); assert.equal(await bank(p), 1030);
});
for (const size of [{ width: 384, height: 780 }, { width: 320, height: 520 }]) test('four computer players fit ' + size.width, async () => {
  const p = await open({ set: { bots: 4, sound: true } }, size);
  // order: bot, bot, you, bot, bot, dealer up; second bot splits 8s, last one draws several cards
  await stack(p, ['10', '8', '10', '2', '5', '6', '9', '8', '3', '3', '4', '10', '10', 'K', '10', '10', '10', '10', '10']);
  await p.a('deal'); await p.until('play'); await p.fits(); await p.shot('bots-play-' + size.width);
  assert.equal(await p.evaluate(() => __game.G.bots[1].hands.length), 2);
  await p.a('act', 'S'); await p.until('over'); await p.fits(); await p.shot('bots-over-' + size.width);
  assert.ok(await p.evaluate(() => __game.G.bots.every(b => b.hands.every(h => h.res)))); assert.deepEqual(p.errors, []);
});
test('lessons', async () => {
  const p = await open({}); await p.a('tab', 'drill');
  for (let l = 0; l < 6; l++) {
    await p.a('lesson', l); if (l === 1) await p.shot('lesson'); for (let i = 0; i < 3; i++) await p.a('page');
    const n = await p.evaluate(() => __game.D.len);
    for (let i = 0; i < n; i++) {
      await p.waitForFunction(x => __game.D.log.length === x && !__game.D.lock, i);
      await p.a('answer', await p.evaluate(() => { const k = __game.D.key; return Engine.bestOf(__game.model.table[k], ['H', 'S', 'D', 'R'].concat(k[0] === 'P' ? 'P' : [])); }));
    }
    await p.waitForFunction(() => !__game.D.on); assert.match(await p.textContent('.report'), /Lesson complete/);
  }
  assert.equal(await p.evaluate(() => Object.keys(__game.S.lessons).length), 6); assert.deepEqual(p.errors, []);
});
test('advanced lessons: every page and question, answers agree with the engine', async () => {
  const p = await open({}, { width: 320, height: 520 }); await p.a('tab', 'drill');
  const bad = await p.evaluate(() => { const out = [], m = Engine.build({});
    __game.LESSONS.forEach(l => (l.ask || []).forEach(x => {
      if (x.idx) { const [k, tc] = x.idx, al = ['H', 'S'], b = Engine.bestOf(m.table[k], al), i = Engine.indexPlay(k, tc, m.rules, al, b), want = Engine.NAMES[i ? i.action : b]; if (x.o[x.a] !== want) out.push(x.q); }
      if (x.bet !== undefined && x.o[x.a] !== '$' + Engine.gradeBet(10, 10, x.bet, 1000).best) out.push(x.q);
      const start = /count is ([+−]?\d+)\. What is it after/.exec(x.q);
      if (start) { const v = { A: 1, J: 10, Q: 10, K: 10 }, n = x.c.reduce((a, c) => a + Engine.hilo(v[c] || +c), +start[1].replace('−', '-')); if (+x.o[x.a].replace('−', '-') !== n) out.push(x.q); }
    }));
    if (!(Engine.build({}).edge < Engine.build({ decks: 1, bj: 1.2 }).edge)) out.push('table choice');
    return out; });
  assert.deepEqual(bad, []);
  const wide = async () => (await p.waitForTimeout(260), p.evaluate(() => document.getElementById("screen").scrollWidth <= innerWidth));
  for (let l = 6; l < 12; l++) {
    await p.a('lesson', l);
    for (let i = 0; i < 3; i++) { assert.ok(await wide()); assert.ok(await p.evaluate(() => document.querySelector('.page p').getBoundingClientRect().bottom <= document.querySelector('.acts').getBoundingClientRect().top), 'button covers text'); if (l === 10 && i === 1) await p.shot('adv-page'); await p.a('page'); }
    const n = await p.evaluate(() => __game.LESSONS[__game.L.i].ask.length);
    for (let q = 0; q < n; q++) {
      const a = await p.evaluate(() => __game.LESSONS[__game.L.i].ask[__game.L.q].a), wrong = l === 10 && q === 0;
      await p.a('pick', wrong ? 1 - a : a); assert.match(await p.textContent('#screen'), wrong ? /The answer is “Stand”/ : /Right\./);
      if (wrong) await p.shot('adv-wrong'); await p.a('nextAsk');
    }
    assert.match(await p.textContent('#screen'), /Lesson complete/); if (l === 10) await p.shot('adv-done'); await p.a('leave');
  }
  // failing does not mark a lesson as done
  await p.evaluate(() => { delete __game.S.lessons[6]; }); await p.a('lesson', 6); for (let i = 0; i < 3; i++) await p.a('page');
  for (let q = 0; q < 3; q++) { await p.a('pick', await p.evaluate(() => (__game.LESSONS[6].ask[__game.L.q].a + 1) % 3)); await p.a('nextAsk'); }
  assert.match(await p.textContent('#screen'), /Not quite/); assert.equal(await p.evaluate(() => !!__game.S.lessons[6]), false);
  assert.equal(await p.evaluate(() => onBack()), true); await p.setViewportSize({ width: 384, height: 780 });
  await p.locator('[data-a=lesson][data-v="11"]').scrollIntoViewIfNeeded(); await p.shot('adv-menu');
  assert.equal(await p.evaluate(() => __game.S.decisions), 0); assert.deepEqual(p.errors, []);
});
test('exam: no feedback, clock runs out, one grade, streak starts', async () => {
  const p = await open({}); await p.a('tab', 'drill'); await p.a('exam');
  for (let i = 0; i < 50; i++) {
    await p.waitForFunction(x => __game.D.log.length === x && !__game.D.lock, i);
    if (i === 3) { await p.shot('exam'); await p.evaluate(() => __game.late()); continue; }
    await p.a('answer', await p.evaluate(() => { const k = __game.D.key; return Engine.bestOf(__game.model.table[k], ['H', 'S', 'D', 'R'].concat(k[0] === 'P' ? 'P' : [])); }));
    assert.equal(await p.$('#sheet.open'), null);
  }
  await p.waitForSelector('.report'); assert.match(await p.textContent('.report'), /49 of 50 right/); await p.shot('exam-done');
  await p.a('log', 0); assert.match(await p.textContent('#sheet'), /ran out of time/); await p.a('close');
  assert.equal(await p.evaluate(() => __game.S.exam), 98); assert.match(await p.textContent('#screen'), /1 day in a row/); assert.deepEqual(p.errors, []);
});
test('grade by day graph and settings', async () => {
  const days = {}; for (let i = 0; i < 9; i++) { const d = new Date(Date.now() - i * 864e5), k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, 0)}-${String(d.getDate()).padStart(2, 0)}`; days[k] = { n: 40, sum: 40 * (96 - i * 4 + (i % 3) * 3), drill: i > 0 && i < 5 }; }
  const p = await open({ days, decisions: 360, right: 300 }); await p.a('tab', 'report'); await p.locator('.trend').scrollIntoViewIfNeeded(); await p.shot('trend');
  assert.match(await p.textContent('#screen'), /4-day practice streak/);
  await p.a('day', 2); await p.a('days'); assert.equal(await p.locator('.days tr').count(), 9);
  await p.a('settings'); for (const [k, v] of [['decks', 1], ['bj', 1.2], ['das', false], ['bots', 3], ['count', true], ['unit', 10]]) await p.click(`[data-k="${k}"][data-v="${v}"]`);
  await p.shot('settings'); const s = await p.evaluate(() => [__game.S.set, __game.shoe.length, __game.model.rules]);
  assert.equal(s[1], 52); assert.equal(s[2].decks, 1); assert.equal(s[2].bj, 1.2); assert.equal(s[2].das, false); assert.equal(s[0].bots, 3); assert.deepEqual(p.errors, []);
});
const sess = p => p.evaluate(() => ({ d: __game.S.decisions, h: __game.S.helped, c: __game.S.cells, log: __game.S.log.length }));
test('coach: three steps, helped answers are not graded, and it fades', async () => {
  const p = await open({ set: { coach: 'guide' } });
  for (let i = 0; i < 4; i++) {
    await stack(p, ['10', '6', '4', '10', '5']); await p.a('deal'); await p.until('play');
    if (i < 2) {
      assert.match(await p.textContent('.say'), /6 is weak/); await p.shot('coach-nudge');
      if (!i) { await p.a('hint'); assert.match(await p.textContent('.say'), /Hard 14: stand vs 2 to 6; hit vs/); await p.shot('coach-rule'); await p.a('hint'); assert.match(await p.textContent('#sheet'), /Coach: stand/); await p.shot('coach-answer'); await p.a('close'); await p.waitForTimeout(250); }
    } else assert.equal(await p.$('.say'), null); // right twice with help: try it alone
    await p.a('act', 'S'); assert.match(await p.textContent('#stamp'), i < 2 ? /✓.*with help/ : /^A\+Best move: stand$/); await p.until('over');
    assert.match(await p.textContent('.mid'), i < 2 ? /grade: with help/ : /grade: A\+/);
  }
  const s = await sess(p); assert.equal(s.d, 2); assert.equal(s.h, 2); assert.equal(s.log, 2); assert.equal(s.c['H14-6'].run, 2); assert.deepEqual(p.errors, []);
});
test('coach when needed: speaks after a miss, names a habit; quiet says nothing', async () => {
  const p = await open({});
  const hand = async (a) => { await stack(p, ['A', '7', '6', '10', '5', '10', '10']); await p.a('deal'); await p.until('play'); const said = !!(await p.$('.say')); await p.a('act', a); await p.waitForTimeout(150); const t = await p.$('#sheet.open') ? await p.textContent('#sheet') : ''; if (t) await p.a('close'); return [said, t]; };
  const end = async () => { if (await p.evaluate(() => __game.G.phase !== 'over')) { await p.waitForFunction(() => !__game.busy); if (await p.evaluate(() => __game.G.phase === 'play')) { await p.a('act', 'S'); await p.waitForTimeout(150); if (await p.$('#sheet.open')) await p.a('close'); } } await p.until('over'); };
  let r = await hand('S'); assert.equal(r[0], false); assert.doesNotMatch(r[1], /habit/); await end();
  r = await hand('S'); assert.equal(r[0], true); await end();
  r = await hand('S'); assert.match(r[1], /3rd time you wrongly stood on soft 17\. Soft 17: hit vs 2/); await end();
  await p.evaluate(() => { __game.S.set.coach = 'quiet'; }); r = await hand('S'); assert.deepEqual(r, [false, '']); assert.equal(await p.$('.cbtn'), null); await p.until('over');
  assert.match(await p.textContent('.mid'), /Decision grade: D|Decision grade: F/); assert.deepEqual(p.errors, []);
});
test('coach on insurance, and with the count', async () => {
  const p = await open({}); await stack(p, ['10', 'A', '9', '7', '10']); await p.a('deal'); await p.until('ins');
  await p.a('hint'); assert.match(await p.textContent('.say'), /How many of every 13/); await p.a('hint'); await p.a('hint'); assert.match(await p.textContent('#sheet'), /no insurance/); await p.a('close'); await p.waitForTimeout(250);
  await p.a('ins', 0); await p.until('play'); assert.equal((await sess(p)).d, 0); await p.a('act', 'S'); await p.until('over');
  const q = await open({ set: { count: true, coach: 'guide' } }); assert.match(await q.textContent('.table'), /Coach: true count 0, so bet \$25/);
  await stack(q, ['10', '10', '6', '7', '5']); await q.evaluate(() => { __game.S.set.surrender = false; __game.rcSet(30); }); await q.a('deal'); await q.waitForTimeout(400); if (await q.$('#sheet.open')) await q.a('close'); await q.until('play');
  await q.a('hint'); await q.a('hint'); assert.match(await q.textContent('#sheet'), /Coach: stand[\s\S]*changes the basic play/); assert.deepEqual(p.errors.concat(q.errors), []);
});
for (const size of [{ width: 384, height: 780 }, { width: 320, height: 520 }]) test('coach fits with a full table ' + size.width, async () => {
  const p = await open({ set: { coach: 'guide', bots: 4, count: true } }, size), text = async () => assert.ok(await p.evaluate(() => { const a = document.querySelector('.say').getBoundingClientRect(), c = document.querySelector('.cbtn').getBoundingClientRect(); return [...document.querySelectorAll('.card,.bots,.tot b,.betline')].every(x => { const b = x.getBoundingClientRect(); return [a, c].every(k => b.right <= k.left || b.left >= k.right || b.bottom <= k.top + 1 || b.top >= k.bottom - 1); }); }), 'coach overlaps');
  await stack(p, ['10', '10', '9', '10', '10', '6', '9', '9', '9', '9', '9', '10', '5', '4']); await p.a('deal'); await p.waitForTimeout(300); await p.until('play');
  await p.fits(); await text(); await p.a('hint'); await p.fits(); await text(); await p.shot('coach-full-' + size.width);
  await p.a('hint'); await p.a('close'); await p.waitForTimeout(250); await p.a('act', 'P'); await p.until('play'); await p.fits(); await text(); await p.shot('coach-split-' + size.width); assert.deepEqual(p.errors, []);
});
test('every coach message fits on every screen size', async () => {
  const all = [];
  for (const [w, h] of [[320, 520], [320, 568], [360, 600], [360, 640], [360, 661], [384, 780], [412, 915]]) for (const bots of [0, 4]) {
    const p = await open({ set: { bots, count: true, coach: 'guide' } }, { width: w, height: h });
    const cards = bots ? ['10', '10', '9', '10', '10', 'A', '9', '9', '9', '9', '9', '8'] : ['9', 'A', '9', '8'];
    await stack(p, cards); await p.a('deal'); await p.until('ins');
    const bad = await p.evaluate(async () => {
      const out = [], m = __game.model, check = name => {
        const a = document.querySelector('.say').getBoundingClientRect(), t = document.querySelector('.table').getBoundingClientRect();
        document.querySelectorAll('.table .card,.table .bots,.table .tot b,.table .betline').forEach(x => { const q = x.getBoundingClientRect(); if (q.bottom > a.top + 1 && q.top < a.bottom - 1 && q.right > a.left && q.left < a.right) out.push(name + ' over ' + x.className + Math.round(q.bottom - a.top)); if (q.bottom > t.bottom + 1 || q.top < t.top - 1) out.push(name + ' off table'); });
      };
      await new Promise(r => setTimeout(r, 300)); check('ins');
      document.querySelector('[data-a=hint]').click(); check('ins rule');
      document.querySelector('[data-a=ins][data-v="0"]').click(); while (__game.busy || __game.G.phase !== 'play') { await new Promise(r => setTimeout(r, 50)); if (document.querySelector('#sheet.open')) document.querySelector('#sheet [data-a=close]').click(); }
      await new Promise(r => setTimeout(r, 300)); document.querySelector('[data-a=hint]').click();
      const el = document.querySelector('.say em');
      for (const k in m.table) for (const al of [['H', 'S', 'D', 'R'].concat(k[0] === 'P' ? 'P' : []), ['H', 'S']]) for (const t of [Engine.nudge(k, al), Engine.rowRule(m, k, al)]) { el.textContent = t; check(t); }
      return out;
    });
    if (bad.length) all.push(w + 'x' + h + ' bots ' + bots + ': ' + [...new Set(bad)].slice(0, 3)); await p.close();
  }
  assert.deepEqual(all, []);
});
test('recap after 20 hands', async () => {
  const log = [...Array(9)].map(() => ({ k: 'H14-6', ok: true, l: 0, s: 100 })).concat([{ k: 'S17-3', ok: false, l: .1, s: 65 }, { k: 'S17-4', ok: false, l: .1, s: 65, h: true }]);
  const p = await open({ sess: { h: 19, log } }); await stack(p, ['10', '6', '4', '10', '5']); await p.a('deal'); await p.until('play'); await p.a('act', 'S'); await p.waitForSelector('#sheet.open');
  const t = await p.textContent('#sheet'); await p.shot('recap'); assert.match(t, /Your last 20 hands10 of 11 right on your own, 1 with help/); assert.match(t, /hard totals, 10 of 10 right/); assert.match(t, /Soft 17: hit vs 2 and 7 to ace; double vs 3 to 6\. You missed it twice/);
  assert.equal(await p.evaluate(() => __game.S.sess.h), 0); await p.a('fix'); assert.equal(await p.evaluate(() => __game.D.on), true); assert.equal(await p.$('#sheet.open'), null); assert.deepEqual(p.errors, []);
});
test('no hole card: dealer blackjack takes the double; blackjack pushes', async () => {
  const eu = { online: true, peek: false, surrender: false, h17: false, dbl: '9-11' }, p = await open({ set: eu });
  await stack(p, ['6', '10', '5', '9', 'A']); await p.a('deal'); await p.until('play'); // you, dealer, you, then your card, then the dealer's second
  assert.equal(await p.evaluate(() => __game.G.dealer.length), 1); await p.shot('no-hole'); await p.a('act', 'D'); await p.waitForSelector('#sheet.open'); assert.match(await p.textContent('#sheet'), /Best move: hit[\s\S]*no hole card/); await p.a('close'); await p.until('over');
  assert.equal(await bank(p), 950); assert.match(await p.textContent('.mid'), /Dealer has blackjack/);
  await stack(p, ['A', '10', 'K', 'A']); await p.a('deal'); await p.until('over'); assert.equal(await bank(p), 950);
  await stack(p, ['A', '6', '6', '10', '10']); await p.a('deal'); await p.until('play'); assert.equal(await p.locator('[data-a=act][data-v=D]').isDisabled(), true); assert.deepEqual(p.errors, []);
});
test('online table keeps its own rules, changed plays must be learned again', async () => {
  const p = await open({ set: { decks: 2, count: true }, cells: { 'H11-10': { n: 3, ok: 3, run: 3, loss: 0 }, 'H16-6': { n: 3, ok: 3, run: 3, loss: 0 } } });
  const set = (k, v) => p.click(`[data-k="${k}"][data-v='${JSON.stringify(v)}']`), rules = () => p.evaluate(() => __game.model.rules);
  await p.a('settings'); await set('online', true); assert.equal((await rules()).decks, 8); await p.a('preset', 2); await p.shot('online'); const r = await rules(); assert.equal(r.peek, false); assert.equal(r.dbl, '9-11');
  assert.deepEqual(await p.evaluate(() => [__game.S.cells['H11-10'].run, __game.S.cells['H16-6'].run]), [1, 3]); assert.equal(await p.$('[data-a=peek]'), null);
  await set('online', false); assert.equal((await rules()).decks, 2); assert.equal((await rules()).peek, true); await set('online', true); assert.equal((await rules()).peek, false);
  await p.a('close'); await p.waitForTimeout(250); await p.a('tab', 'chart'); assert.match(await p.textContent('#screen'), /no hole card/); assert.equal(await p.textContent('[data-v="H11-10"]'), 'H'); assert.deepEqual(p.errors, []);
});
test('readiness check: pauses, survives a restart, grades 200 hands', async () => {
  const p = await open({}); await p.a('tab', 'drill'); await p.locator('.tbl').scrollIntoViewIfNeeded(); await p.shot('ready-card'); await p.a('settings', 'online'); assert.equal(await p.evaluate(() => __game.S.set.online), true); await p.a('close'); await p.waitForTimeout(250); assert.match(await p.textContent('.tbl'), /Your online table8 decks/); await p.a('ready');
  const best = async n => { for (let i = 0; i < n; i++) await p.evaluate(() => { const k = __game.D.key, m = __game.model; document.querySelector(`[data-a=answer][data-v=${Engine.bestOf(m.table[k], ['H', 'S', 'D'].concat(m.rules.surrender ? 'R' : [], k[0] === 'P' ? 'P' : []))}]`).click(); }); };
  await best(60); await p.shot('ready'); await p.evaluate(() => { __game.late(); }); await p.waitForFunction(() => __game.D.log.length === 61); await p.a('quit'); await p.reload(); await p.a('tab', 'drill');
  assert.match(await p.textContent('#screen'), /Continue from hand 62/); await p.a('ready'); await best(139); await p.waitForSelector('.report');
  assert.match(await p.textContent('.report'), /Ready for this table199 of 200 right/); await p.shot('ready-done'); assert.equal(await p.evaluate(() => __game.S.ready.score), 99.5); assert.equal(await p.evaluate(() => __game.S.check), null);
  assert.equal(await p.$('#sheet.open'), null); assert.deepEqual(p.errors, []);
});
for (const set of [{ h17: false, surrender: true }, { bots: 4, decks: 1, das: false, bj: 1.2 }, { bots: 3, decks: 2, surrender: false }, { online: true, bots: 2, peek: false, surrender: false, dbl: '9-11', cont: true, h17: false }, { online: true, peek: false, surrender: false, coach: 'quiet' }])
test('long autoplay: chips and count reconcile ' + JSON.stringify(set), async () => {
  const p = await open({ bank: 100000, set: { ...set, feedback: 'end', count: true, sound: false } });
  const r = await p.evaluate(async () => {
    const real = setTimeout; window.setTimeout = (f, t) => real(f, 0); // no animation delays
    const wait = () => new Promise(r => real(r, 0)), click = (a, v) => document.querySelector(`[data-a="${a}"]` + (v === undefined ? '' : `[data-v="${v}"]`)).click();
    let bad = [], before, splits = 0;
    for (let n = 0; n < 250; n++) {
      before = __game.S.bank; click('deal');
      for (let g = 0; g < 400; g++) {
        await wait(); const G = __game.G; if (__game.busy) continue;
        if (G.phase === 'ins') click('ins', n % 2);
        else if (G.phase === 'play') { const b = [...document.querySelectorAll('[data-a=act]:not(:disabled)')]; b[Math.floor(Math.random() * b.length)].click(); }
        else if (G.phase === 'over') break;
      }
      const G = __game.G; if (G.phase !== 'over') { bad.push('stuck ' + n + G.phase); break; }
      if (G.hands.length > 1) splits++;
      const net = G.hands.reduce((a, h) => a + h.net, 0) + (G.ins ? (Engine.total(G.dealer.map(c => c.v)).t === 21 && G.dealer.length === 2 ? 2 : -1) * G.ins : 0);
      if (Math.abs(before + net - __game.S.bank) > 1e-9) bad.push('chips ' + n);
      const left = __game.shoe.reduce((a, c) => a + Engine.hilo(c.v), 0);
      if (__game.rc !== -left) bad.push('count ' + n);
      await wait(); await wait(); if (document.querySelector('#sheet.open')) click('close');
    }
    return { bad, splits, d: __game.S.decisions, rc: __game.rc };
  });
  assert.deepEqual(r.bad, []); assert.ok(r.splits > 0 && r.d > 180); assert.deepEqual(p.errors, []);
});
});
