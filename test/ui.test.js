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
  p.until = ph => p.waitForFunction(x => __game.G.phase === x && !__game.busy, ph);
  p.fits = async () => assert.ok(await p.evaluate(() => { const s = document.getElementById('screen'); return s.scrollWidth <= innerWidth && s.scrollHeight <= s.clientHeight + 1; }), 'table overflows');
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
  assert.match(await p.textContent('#sheet'), /The play was stand/); await p.shot('wrong');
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
test('long autoplay: chips always reconcile, count stays correct', async () => {
  const p = await open({ bank: 100000, set: { h17: false, surrender: true, feedback: 'end', count: true } });
  const r = await p.evaluate(async () => {
    const real = setTimeout; window.setTimeout = (f, t) => real(f, 0); // no animation delays
    const wait = () => new Promise(r => real(r, 0)), click = (a, v) => document.querySelector(`[data-a="${a}"]` + (v === undefined ? '' : `[data-v="${v}"]`)).click();
    let bad = [], before, splits = 0;
    for (let n = 0; n < 400; n++) {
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
      await wait(); await wait(); if (document.querySelector('#sheet.open')) click('close');
    }
    return { bad, splits, d: __game.S.decisions, rc: __game.rc };
  });
  assert.deepEqual(r.bad, []); assert.ok(r.splits > 0 && r.d > 300); assert.deepEqual(p.errors, []);
});
});
