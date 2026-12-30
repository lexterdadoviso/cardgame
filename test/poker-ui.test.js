// Drives the poker trainer in Chromium. Needs Playwright: node --test test/poker-ui.test.js
const test = require('node:test'), assert = require('node:assert'), path = require('path'), fs = require('fs');
const { chromium } = require('playwright');
const URL = 'file://' + path.resolve(__dirname, '../app/src/main/assets/index.html');
const SHOTS = process.env.SHOTS; if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const SIZES = [[384, 780], [320, 520], [360, 640], [412, 915], [800, 1200]];
let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(() => browser.close());
async function open(save = {}, size = [384, 780]) {
  const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, reducedMotion: 'reduce' }), p = await ctx.newPage();
  p.errors = []; p.on('pageerror', e => p.errors.push(e.message));
  await p.goto(URL);
  await p.evaluate(s => { localStorage.setItem('blackjack-master-1', JSON.stringify({ intro: true, poker: true, set: { sound: false } })); localStorage.setItem('poker-trainer-1', JSON.stringify(s)); }, { intro: true, ...save });
  await p.reload();
  p.a = (a, v) => p.click(`[data-a="${a}"]` + (v === undefined ? '' : `[data-v="${v}"]`));
  p.shot = async n => { if (SHOTS) { await p.waitForTimeout(250); await p.screenshot({ path: `${SHOTS}/${n}.png` }); } };
  // Script what the opponent does: low numbers make them act (bet, call), high ones make them pass.
  p.dice = v => p.evaluate(x => { Math.random = () => x; }, v);
  p.close = async () => { await p.waitForSelector('#sheet.open'); await p.a('close'); await p.waitForFunction(() => !document.querySelector('#sheet.open')); };
  p.deal = async (cards, seat, foe) => { await p.waitForTimeout(550); await p.evaluate(a => __poker.next(...a), [cards, seat, foe]); await p.a('pDeal'); };
  return p;
}
const G = (p, k) => p.evaluate(x => __poker.G[x], k), S = p => p.evaluate(() => __poker.S);
// Nothing cut off, no sideways scrolling, every table part inside the felt, buttons on one line and tappable.
const layout = (p, table) => p.evaluate(t => {
  const bad = [], s = document.getElementById('screen'); if (s.scrollWidth > innerWidth) bad.push('sideways scroll');
  if (t) {
    if (s.scrollHeight > s.clientHeight + 1) bad.push('table scrolls'); const f = document.querySelector('.table').getBoundingClientRect(); let last = f.top;
    [...document.querySelector('.table').children].filter(x => !x.matches('.cbtn')).forEach(x => { const r = x.getBoundingClientRect(); if (r.top < last - 1.5 || r.bottom > f.bottom + 1) bad.push('overlap ' + x.className + ' ' + r.top + ' ' + last); last = r.bottom; });
    const o = document.querySelector('.cbtn'); if (o) { const a = o.getBoundingClientRect(); document.querySelectorAll('.foe .card,.foe .tot b').forEach(x => { const r = x.getBoundingClientRect(); if (r.right > a.left && r.top < a.bottom && r.bottom > a.top) bad.push('odds button covers ' + x.className); }); }
  }
  document.querySelectorAll('#screen button:not(.grid13 button),nav button').forEach(b => { const r = b.getBoundingClientRect(); if (b.scrollWidth > b.clientWidth + 1 || r.right > innerWidth + 1 || r.left < -1) bad.push('button text cut: ' + b.textContent); if (r.height < 40) bad.push('small button ' + b.textContent); });
  return bad;
}, table);

test.describe('poker', { concurrency: 3 }, () => {
test('opens from blackjack, welcomes once, remembers where you were', async () => {
  const p = await open({ intro: false }); await p.shot('p-welcome'); await p.close();
  await p.a('tab', 'play'); assert.match(await p.textContent('nav'), /Count/); assert.ok(await p.$('[data-a=deal]'));
  await p.reload(); assert.ok(await p.$('[data-a=deal]')); await p.a('tab', 'poker'); assert.ok(!(await p.$('#sheet.open')));
  await p.reload(); assert.ok(await p.$('[data-a=pDeal]')); assert.deepEqual(p.errors, []);
});
test('a scripted hand: right plays, pot, winnings and review add up', async () => {
  const p = await open(); await p.shot('p-idle');
  await p.deal('Ah Ad Kc Qc As 9d 4h 2c 7s', 3, 'station'); await p.shot('p-pre');
  await p.dice(0.9999); // they check
  await p.a('pAct', 'open'); assert.equal(await G(p, 'pot'), 13); assert.equal(await G(p, 'toCall'), 0); await p.shot('p-flop');
  await p.dice(0); await p.a('pAct', 'pot'); // calls 13, then bets half of 39 on the turn
  assert.equal(await G(p, 'toCall'), 20); assert.equal(await G(p, 'pot'), 59); assert.equal(await G(p, 'stack'), 181); await p.shot('p-turn');
  await p.a('pAct', 'raise'); assert.equal(await G(p, 'toCall') > 0, true); assert.equal(await G(p, 'put'), 79); await p.shot('p-river');
  await p.a('pAct', 'raise'); assert.equal(await G(p, 'phase'), 'over'); assert.equal(await G(p, 'net'), 201); assert.match(await p.textContent('.mid'), /You win \$201.*three aces.*ace high/);
  await p.shot('p-win'); const s = await S(p); assert.equal(s.net, 201); assert.equal(s.n, 4); assert.equal(s.right, 4); assert.equal(s.hands, 1);
  await p.waitForTimeout(700); await p.a('pReview'); await p.shot('p-review'); await p.click('[data-a=pLog][data-v="2"]'); assert.match(await p.textContent('#sheet'), /Good raise.*three|Good raise/); await p.shot('p-right'); assert.deepEqual(p.errors, []);
});
test('a bad call is explained with the right numbers and lands in the report', async () => {
  const p = await open(); await p.deal('7h 6h As Kd Ac Kh 9d 4s 2c', 3, 'tight'); await p.dice(0);
  await p.a('pAct', 'open'); assert.equal(await G(p, 'toCall'), 7); await p.a('pAct', 'call'); await p.waitForSelector('#sheet.open'); await p.shot('p-wrong');
  const t = await p.textContent('#sheet'); assert.match(t, /Better: (fold|raise)/); assert.match(t, /Calling \$7 could win a pot of \$27, so you need to win 26% of the time/); assert.match(t, /You called\./);
  await p.close(); await p.waitForFunction(() => __poker.G.board.length === 4);
  await p.a('pAct', 'fold'); if (await p.$('#sheet.open')) await p.close(); assert.equal(await G(p, 'net'), -13);
  await p.a('pTab', 'report'); assert.match(await p.textContent('#screen'), /Calling without the right price|Checking or calling when/); assert.match(await p.textContent('#screen'), /down \$13/); await p.shot('p-report'); assert.deepEqual(await layout(p), []); assert.deepEqual(p.errors, []);
});
test('starting hand mistakes, folding, and winning the blinds', async () => {
  const p = await open(); await p.deal('7h 2d As Kd Ac Kh 9d 4s 2c', 0, 'tight'); await p.dice(0.9999); await p.a('pAct', 'open'); await p.waitForSelector('#sheet.open');
  assert.equal(await p.textContent('#sheet .mark'), 'F'); assert.match(await p.textContent('#sheet'), /Better: fold/); await p.shot('p-open-wrong'); await p.close(); await p.waitForFunction(() => __poker.G.phase === 'play');
  await p.a('pAct', 'check'); for (let i = 0; i < 3 && await G(p, 'phase') !== 'over'; i++) { if (await p.$('#sheet.open')) await p.close(); if (await G(p, 'phase') !== 'over') await p.a('pAct', 'check'); } if (await p.$('#sheet.open')) await p.close();
  await p.waitForFunction(() => __poker.G.phase === 'over'); assert.equal(await G(p, 'net'), -6);
  await p.deal('Ah Kd 7c 2h Ac Kh 9d 4s 2c', 1, 'tight'); await p.a('pAct', 'open'); assert.equal(await G(p, 'net'), 3); assert.match(await p.textContent('.mid'), /Everyone folds/);
  await p.deal('9h 3d Ac Kc Ad Kh 9d 4s 2c', 1, 'tight'); await p.a('pAct', 'fold'); assert.equal(await G(p, 'net'), 0); assert.equal((await S(p)).net, -3);
  await p.waitForTimeout(550); await p.a('pReview'); assert.match(await p.textContent('#sheet'), /They had A♣ K♣/); assert.deepEqual(p.errors, []);
});
test('looking at the odds means the decision is not graded, once', async () => {
  const p = await open(); await p.deal('Ah Ad Kc Qc As 9d 4h 2c 7s', 3, 'station'); await p.dice(0);
  await p.a('pOdds'); await p.close(); await p.a('pAct', 'open'); let s = await S(p); assert.equal(s.n, 0); assert.equal(s.helped, 1);
  await p.a('pOdds'); assert.match(await p.textContent('#sheet'), /three aces/); assert.match(await p.textContent('#sheet'), /You need this much to call \$7/); await p.shot('p-odds'); await p.close();
  await p.a('pAct', 'raise'); await p.a('pAct', 'raise'); s = await S(p); assert.equal(s.helped, 2); assert.equal(s.n, 1); assert.deepEqual(p.errors, []);
});
test('late taps do not skip a result, double taps act once', async () => {
  const p = await open(); await p.deal('9h 3d Ac Kc Ad Kh 9d 4s 2c', 1, 'tight'); await p.a('pAct', 'fold'); await p.a('pDeal'); assert.equal(await G(p, 'phase'), 'over');
  await p.waitForTimeout(550); await p.a('pDeal'); assert.equal(await G(p, 'phase'), 'pre');
  await p.evaluate(() => { const b = document.querySelector('[data-v=open]'); b.click(); b.click(); b.click(); }); assert.equal((await S(p)).n, 2, 'one fold, one raise'); assert.deepEqual(p.errors, []);
});
for (const foe of ['tight', 'station', 'aggro', 'mix']) test('long autoplay reconciles: ' + foe, async () => {
  const p = await open({ foe });
  const r = await p.evaluate(async () => {
    const P = PokerEngine, W = ms => new Promise(r => setTimeout(r, ms)), out = { hands: 0, post: 0, allin: 0, split: 0, bad: [], acts: {} }; let net = 0; const now = Date.now; let skew = 0; Date.now = () => now() + (skew += 1000);
    const end = performance.now() + 20000;
    while (out.hands < 400 && performance.now() < end) {
      document.querySelector('[data-a=pDeal]').click(); const all = __poker.G; if (new Set([...all.hero, ...all.vil, ...all.runout]).size !== 9) out.bad.push('duplicate cards');
      for (let i = 0; i < 12 && __poker.G.phase !== 'over'; i++) {
        const b = [...document.querySelectorAll('[data-a=pAct]')], x = b[Math.floor(Math.random() * b.length)], g = __poker.G; if (Math.random() < 0.5 && x.dataset.v === 'fold') continue; out.acts[x.dataset.v] = (out.acts[x.dataset.v] || 0) + 1;
        if (g.phase === 'play') { out.post++; if (g.pot !== 2 * g.put + 1 + g.toCall) out.bad.push('pot ' + g.pot + ' put ' + g.put + ' call ' + g.toCall); if (g.put + g.stack !== 200 || g.stack <= 0) out.bad.push('stack ' + g.stack); if (!(g.w[g.i] > 0)) out.bad.push('their real hand was ruled out'); }
        x.click(); await W(0); const c = document.querySelector('#sheet.open [data-a=close]'); if (c) { if (/NaN|undefined|Infinity/.test(document.getElementById('sheet').textContent)) out.bad.push(document.getElementById('sheet').textContent); c.click(); await W(0); }
      }
      const g = __poker.G; if (g.phase !== 'over') { out.bad.push('hand never ended'); break; } net += g.net; out.hands++; if (g.put === 200 || g.stack === 0) out.allin++; if (/Split/.test(g.msg)) { out.split++; if (g.net !== 0.5) out.bad.push('split net ' + g.net); }
      if (g.net < -200 || g.net > 201) out.bad.push('net ' + g.net);
      if (g.shown) { const d = P.rank([...g.hero, ...g.board]) - P.rank([...g.vil, ...g.board]); if (g.board.length !== 5 || Math.sign(d) !== (/Split/.test(g.msg) ? 0 : Math.sign(g.net))) out.bad.push('wrong winner'); }
      if (/NaN|undefined/.test(document.getElementById('screen').textContent)) out.bad.push('bad text');
    }
    if (Math.abs(net - __poker.S.net) > 1e-9) out.bad.push('net total'); out.n = __poker.S.n; out.sum = Object.values(__poker.S.leaks).reduce((a, l) => a + l.n, 0) + __poker.S.right; return out;
  });
  console.log(foe, JSON.stringify(r)); assert.deepEqual(r.bad, []); assert.ok(r.hands >= 100 && r.allin > 0 && r.post > 50); assert.equal(r.sum, r.n); assert.deepEqual(p.errors, []);
});
for (const size of SIZES) test('table and pages fit ' + size.join(' x '), async () => {
  const p = await open({}, size), n = size.join('x'); assert.deepEqual(await layout(p, true), []);
  await p.deal('Ah Kd Kc Qc As Kh 4h 2c 7s', 0, 'aggro'); assert.deepEqual(await layout(p, true), []); await p.shot('f-pre-' + n);
  await p.dice(0); await p.a('pAct', 'open'); for (let i = 0; i < 2; i++) { assert.deepEqual(await layout(p, true), []); await p.shot('f-play' + i + '-' + n); await p.a('pAct', 'raise'); if (await p.$('#sheet.open')) await p.close(); }
  await p.waitForFunction(() => __poker.G.phase === 'over'); assert.deepEqual(await layout(p, true), []); await p.shot('f-over-' + n);
  for (const t of ['learn', 'hands', 'report']) { await p.a('pTab', t); assert.deepEqual(await layout(p), [], t); await p.shot('f-' + t + '-' + n); }
  assert.deepEqual(p.errors, []);
});
test('every drill question is consistent', async () => {
  const p = await open();
  const bad = await p.evaluate(() => {
    const P = PokerEngine, bad = [], seen = {}; const text = h => { const d = document.createElement('div'); d.innerHTML = h; return d.textContent; };
    for (const [k, n] of [['win', 600], ['open', 600], ['odds', 600], ['call', 120]]) for (let i = 0; i < n; i++) {
      const q = __poker.question(k), a = q.val === undefined ? q.a : q.opts.indexOf(q.val), t = text(q.stage + q.ask + q.why + (q.more || ''));
      if (!(a >= 0 && a < q.opts.length)) bad.push(k + ' has no answer'); if (new Set(q.opts).size !== q.opts.length) bad.push(k + ' repeats an option ' + q.opts); if (/NaN|undefined|null/.test(t)) bad.push(t);
      seen[k + a] = (seen[k + a] || 0) + 1;
      if (k === 'win' && Math.sign(q.test[0] - q.test[1]) !== [1, -1, 0][a]) bad.push('winner');
      if (k === 'open' && P.opens(q.name, q.seat) !== (a === 1)) bad.push('open');
      if (k === 'odds' && q.test && /^How many/.test(q.ask) && P.outs(...q.test).length !== +q.opts[a]) bad.push('outs');
    }
    for (const x of ['win0', 'win1', 'win2', 'open0', 'open1', 'call0', 'call1', 'odds0', 'odds1', 'odds2', 'odds3']) if (!(seen[x] > 15)) bad.push('answer hardly ever ' + x + ' ' + seen[x]);
    return bad;
  });
  assert.deepEqual(bad, []); assert.deepEqual(p.errors, []);
});
for (const size of [[384, 780], [320, 520]]) for (const k of ['win', 'open', 'odds', 'call']) test(`drill ${k} from start to score ${size[0]}`, async () => {
  const p = await open({}, size); await p.a('pTab', 'learn'); await p.a('pDrill', k); const n = await p.evaluate(() => __poker.D.n); let right = 0;
  for (let i = 0; i < n; i++) {
    const a = await p.evaluate(() => __poker.D.q.a), len = await p.evaluate(() => __poker.D.q.opts.length), v = i % 3 ? a : (a + 1) % len; if (v === a) right++;
    assert.deepEqual(await layout(p), []); if (i < 3) await p.shot(`d-${k}-${i}-q-${size[0]}`);
    await p.a('pPick', v); assert.match(await p.textContent('.tbl'), v === a ? /^Right/ : /^Not quite/); if (i < 3) await p.shot(`d-${k}-${i}-a-${size[0]}`); assert.deepEqual(await layout(p), []); await p.a('pNext');
  }
  assert.match(await p.textContent('h1'), new RegExp(`${right} of ${n} right`)); assert.equal((await S(p)).drills[k].best, right / n); await p.a('pQuit'); await p.shot('p-learn'); assert.deepEqual(p.errors, []);
});
test('a missed starting hand comes back until you get it right twice', async () => {
  const p = await open(); await p.a('pTab', 'learn'); await p.a('pDrill', 'open'); const a = await p.evaluate(() => __poker.D.q.a), key = await p.evaluate(() => __poker.D.q.name + '|' + __poker.D.q.seat);
  await p.a('pPick', 1 - a); assert.equal((await S(p)).missed[key], 2);
  const n = await p.evaluate(k => { let c = 0; for (let i = 0; i < 300; i++) { const q = __poker.question('open'); if (q.name + '|' + q.seat === k) c++; } return c; }, key); assert.ok(n > 60, n);
});
test('every lesson page, and the practice link', async () => {
  const p = await open({}, [320, 520]); await p.a('pTab', 'learn');
  for (let i = 0; i < await p.evaluate(() => __poker.LESSONS.length); i++) {
    await p.a('pLesson', i); const n = await p.evaluate(x => __poker.LESSONS[x].pages.length, i);
    for (let j = 0; j < n; j++) { assert.deepEqual(await layout(p), []); await p.shot(`l-${i}-${j}`); await p.a('pPage'); }
    assert.equal((await S(p)).lessons[i], true); if (await p.evaluate(() => !!__poker.D)) { assert.ok(await p.$('[data-a=pPick]')); await p.a('pQuit'); }
  }
  assert.deepEqual(p.errors, []);
});
test('chart, back button, settings, damaged save and reset', async () => {
  const p = await open(); await p.a('pTab', 'hands'); await p.shot('p-hands'); assert.equal(await p.$$eval('.grid13 button', b => new Set(b.map(x => x.dataset.v)).size), 169);
  const lit = await p.$$eval('.grid13 .o,.grid13 .n', b => b.map(x => x.dataset.v)); assert.equal(lit.length, await p.evaluate(() => new Set(PokerEngine.NAMES.filter(n => PokerEngine.opens(n, 3))).size));
  await p.a('pSeat', 0); assert.match(await p.textContent('#screen'), /Under the gun raises 16%/); await p.a('pHand', 'KTo'); assert.match(await p.textContent('#sheet'), /Raise from the hijack or later/); assert.equal(await p.evaluate(() => onBack()), true); await p.waitForFunction(() => !document.querySelector('#sheet.open'));
  assert.equal(await p.evaluate(() => onBack()), true); assert.equal(await p.evaluate(() => __poker.tab), 'play'); assert.equal(await p.evaluate(() => onBack()), false);
  await p.a('pSettings'); await p.shot('p-settings'); await p.a('pSet', 'aggro'); assert.equal((await S(p)).foe, 'aggro'); await p.a('pReset'); await p.a('pReset'); assert.equal((await S(p)).foe, 'mix');
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('blackjack-master-1')).intro), true, 'blackjack progress is untouched');
  await p.evaluate(() => localStorage.setItem('poker-trainer-1', '{oops')); await p.reload(); assert.ok(await p.$('[data-a=pDeal]')); assert.deepEqual(p.errors, []);
});
});
