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
  await p.a('act', 'S'); assert.match(await p.textContent('#stamp'), /Best move: stand/); await p.shot('stamp'); await p.until('over'); await p.a('review'); assert.match(await p.textContent('#sheet'), /Bet \$500 at true count/); assert.deepEqual(p.errors, []);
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
for (const set of [{ h17: false, surrender: true }, { bots: 4, decks: 1, das: false, bj: 1.2 }, { bots: 3, decks: 2, surrender: false }])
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
