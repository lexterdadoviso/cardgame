// The live table and its coach, in Chromium. Needs Playwright: node --test test/poker-live-ui.test.js
const test = require('node:test'), assert = require('node:assert'), path = require('path'), fs = require('fs');
const { chromium } = require('playwright');
const URL = 'file://' + path.resolve(__dirname, '../poker/src/main/assets/index.html');
const SHOTS = process.env.SHOTS; if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const SIZES = [[384, 780], [320, 520], [360, 640], [412, 915], [800, 1200]];
let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(() => browser.close());
async function open(save = {}, size = [384, 780]) {
  const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, reducedMotion: 'reduce' }), p = await ctx.newPage();
  p.errors = []; p.on('pageerror', e => p.errors.push(e.message));
  await p.goto(URL);
  await p.evaluate(s => { localStorage.setItem('poker-trainer-1', JSON.stringify(s)); }, { intro: true, sound: false, ...save });
  await p.reload();
  p.a = (a, v) => p.click(`[data-a="${a}"]` + (v === undefined ? '' : `[data-v="${v}"]`));
  p.shot = async n => { if (SHOTS) { await p.waitForTimeout(250); await p.screenshot({ path: `${SHOTS}/${n}.png` }); } };
  // Script what the opponent does: low numbers make them act (bet, call), high ones make them pass.
  p.dice = v => p.evaluate(x => { Math.random = () => x; }, v);
  p.close = async () => { await p.waitForSelector('#sheet.open'); await p.a('close'); await p.waitForFunction(() => !document.querySelector('#sheet.open')); };
  p.ready = () => p.waitForFunction(() => { const v = __poker.V, t = __poker.T; return v.over || v.on && !v.busy && t.turn === 0; });
  p.sit = async (cards, btn, styles, pace = 0) => { await p.a('pTab', 'live'); await p.evaluate(a => { __poker.pace(a[3]); __poker.nextLive(a[0], a[1], a[2]); }, [cards, btn, styles, pace]); await p.a('vSit'); await p.ready(); };
  p.deal = async (cards, seat, foe) => { await p.waitForTimeout(550); await p.evaluate(a => __poker.next(...a), [cards, seat, foe]); await p.a('pDeal'); };
  return p;
}
const S = p => p.evaluate(() => __poker.S), T = (p, f) => p.evaluate(x => { const t = __poker.T, L = PokerLive; return { over: t.over, board: t.board.length, pot: L.pot(t), stacks: t.players.map(x => x.stack), net: t.players[0].net, turn: t.turn, raises: t.raises }; });
// Nothing cut off, no sideways scrolling, every table part inside the felt, buttons on one line and tappable.
const layout = (p, table) => p.evaluate(f => eval('(' + f[0] + ')')(f[1]), [LAYOUT, table]);
const LAYOUT = String(t => {
  const bad = [], s = document.getElementById('screen'); if (s.scrollWidth > innerWidth) bad.push('sideways scroll');
  if (t) {
    if (s.scrollHeight > s.clientHeight + 1) bad.push('table scrolls'); const f = document.querySelector('.table').getBoundingClientRect(); let last = f.top;
    [...document.querySelector('.table').children].filter(x => !x.matches('.cbtn')).forEach(x => { const r = x.getBoundingClientRect(); if (r.top < last - 1.5 || r.bottom > f.bottom + 1) bad.push('overlap ' + x.className + ' ' + r.top + ' ' + last); last = r.bottom; });
    const o = document.querySelector('.cbtn'); if (o) { const a = o.getBoundingClientRect(); document.querySelectorAll('.seat .card,.say,.seat .tot b').forEach(x => { const r = x.getBoundingClientRect(); if (r.right > a.left && r.top < a.bottom && r.bottom > a.top) bad.push('odds button covers ' + x.className); }); }
  }
  document.querySelectorAll('.fo b,.fo small,.fo span,.fo em').forEach(x => { if (x.scrollWidth > x.clientWidth + 1) bad.push('cut: ' + x.textContent); });
  document.querySelectorAll('#screen button:not(.grid13 button),nav button').forEach(b => { const r = b.getBoundingClientRect(); if (b.scrollWidth > b.clientWidth + 1 || r.right > innerWidth + 1 || r.left < -1) bad.push('button text cut: ' + b.textContent); if (r.height < 40 && r.height) bad.push('small button ' + b.textContent); });
  return bad;
});


// Seats: you, Ana, Ben, Carl, Dee, Eli, two cards each, then the board. btn is the dealer's seat.
const JUNK = '9h 3d 8c 2d 7s 2h', ALL = ['tight', 'tight', 'station', 'aggro', 'tight'];
const noText = (p, sel) => p.evaluate(s => /NaN|undefined|null|Infinity|@@/.test(document.querySelector(s).textContent) ? document.querySelector(s).textContent : '', sel);

test.describe('live table', { concurrency: 3 }, () => {
test('sit down, win a scripted hand, and the chips add up', async () => {
  const p = await open(); await p.a('pTab', 'live'); await p.shot('v-lobby'); assert.deepEqual(await layout(p), []);
  await p.sit('Ah Ad ' + 'Kc Qc 9h 3d 8c 2d 7s 2h 4s 8d ' + 'As 9d 4h 2c 7c', 0, ['station', 'tight', 'tight', 'tight', 'tight']); await p.shot('v-pre');
  let t = await T(p); assert.equal(t.turn, 0); assert.equal(t.pot, 3); assert.deepEqual(await p.$$eval('[data-a=vAct]', b => b.map(x => x.textContent)), ['Fold', 'Raise to $6']);
  await p.dice(0.9999); await p.a('vAct', 'raise'); await p.ready(); t = await T(p); assert.equal(t.board, 3); assert.equal(t.pot, 14); await p.shot('v-flop');
  await p.evaluate(() => { let x = 7; Math.random = () => (x = x * 16807 % 2147483647) / 2147483647; }); await p.a('vAct', 'pot'); await p.waitForTimeout(100);  if (await p.$('#sheet.open')) await p.close(); await p.ready();
  for (let i = 0; i < 9 && !(await T(p)).over; i++) { // follow the coach to the end
    for (let k = 0; k < 3; k++) await p.a('vCoach'); await p.a('vAct', await p.getAttribute('.acts .main', 'data-v')); await p.waitForTimeout(100); assert.ok(!(await p.$('#sheet.open')), 'the coach\'s own play is never marked wrong'); await p.ready();
  }
  t = await T(p); assert.equal(t.over, true); assert.ok(t.net > 0, JSON.stringify(t)); assert.equal(t.stacks.reduce((a, b) => a + b), 1200); assert.match(await p.textContent('.mid'), new RegExp('You win \\$' + t.net)); await p.shot('v-win');
  const s = await S(p); assert.equal(s.liveNet, t.net); assert.equal(s.liveHands, 1); await p.waitForTimeout(550); await p.a('vReview'); await p.a('pLog', 0); assert.match(await p.textContent('#sheet'), /Good raise/); await p.a('close'); assert.deepEqual(p.errors, []);
});
test('the coach: hint, numbers, answer, reason; helped plays are not graded', async () => {
  const p = await open(); await p.sit('7h 6h ' + 'As Kd 9h 3d 8c 2d 7s 2h 4s 8d ' + 'Ac Kh 9d 4h 2c', 0, ALL); await p.a('vCoach'); assert.match(await p.textContent('.say'), /Nobody has raised\. Is 76s strong enough from the button\?/); await p.shot('v-c1');
  await p.a('vCoach'); assert.match(await p.textContent('.say'), /The chart raises the top 42% of hands/); await p.a('vCoach'); assert.match(await p.textContent('.say'), /Best: raise to \$6/); assert.equal(await p.getAttribute('.acts .main', 'data-v'), 'raise'); await p.shot('v-c3');
  await p.click('.say'); await p.shot('v-why-pre'); assert.match(await p.textContent('#sheet'), /Coach: raise to \$6.*76s is strong enough/); await p.close();
  await p.dice(0); await p.a('vAct', 'raise'); await p.ready(); let s = await S(p); assert.equal(s.n, 0); assert.equal(s.helped, 1);
  await p.evaluate(() => { let x = 1; Math.random = () => (x = x * 16807 % 2147483647) / 2147483647; });
  await p.a('vCoach'); assert.match(await p.textContent('.say'), /You have (ace|king) high/); await p.a('vCoach'); assert.match(await p.textContent('.say'), /You win about \d+% against .* Calling needs \d+%/); await p.shot('v-c2'); await p.a('vCoach'); assert.match(await p.textContent('.say'), /Best: fold/);
  await p.click('.say'); await p.shot('v-why'); assert.match(await p.textContent('#sheet'), /you need to win \d+%/); assert.match(await p.textContent('#sheet'), /Hands Ana could have here/); assert.equal(await noText(p, '#sheet'), ''); await p.close();
  await p.a('vAct', 'fold'); await p.ready(); s = await S(p); assert.equal(s.helped, 2); assert.equal(s.n, 0); assert.deepEqual(p.errors, []);
});
test('without the coach plays are graded; facing a raise is explained', async () => {
  const p = await open(); await p.sit('7h 2c ' + '9h 3d 8c 2d As Ad 7s 2h 4s 8d ' + 'Ac Kh 9d 4h 5c', 4, ALL); // you are the big blind, Carl raises
  assert.deepEqual(await p.$$eval('[data-a=vAct]', b => b.map(x => x.textContent)), ['Fold', 'Call $4', 'Raise to $18']); assert.match(await p.textContent('.mid'), /Carl raised to \$6/); await p.shot('v-facing');
  await p.a('vAct', 'call'); await p.waitForSelector('#sheet.open'); assert.match(await p.textContent('#sheet'), /Better: fold.*72o from the big blind\. You called\..*72o is too weak to defend/); await p.shot('v-wrong'); await p.close(); const s = await S(p); assert.equal(s.n, 1); assert.equal(s.leaks.loose.n, 1); assert.deepEqual(p.errors, []);
});
test('always-on coach shows the play at once', async () => {
  const p = await open({ coach: 'on' }); await p.sit('7h 2c ' + '9h 3d 8c 2d As Ad 7s 2h 4s 8d ' + 'Ac Kh 9d 4h 5c', 4, ALL); assert.match(await p.textContent('.say'), /Best: fold/); await p.a('vAct', 'fold'); await p.ready(); const s = await S(p); assert.equal(s.helped, 1); assert.equal(s.n, 0);
  await p.a('pSettings'); await p.click('[data-k=coach][data-v=ask]'); assert.equal((await S(p)).coach, 'ask'); await p.a('close'); assert.deepEqual(p.errors, []);
});
test('stacks survive a restart; an unfinished hand is returned', async () => {
  const p = await open(); await p.sit('Ah Ad ' + 'Kc Qc 9h 3d 8c 2d 7s 2h 4s 8d ' + 'As 9d 4h 2c 7c', 0, ['station', 'tight', 'tight', 'tight', 'tight']); await p.dice(0.9999); await p.a('vAct', 'raise'); await p.ready(); assert.equal((await T(p)).stacks[0], 194);
  await p.reload(); await p.a('pTab', 'live'); assert.equal((await S(p)).liveHands, 0); assert.match(await p.textContent('.bar'), /\$200/); assert.match(await p.textContent('.mid'), /Welcome back/); await p.shot('v-back'); assert.deepEqual(await layout(p, true), []);
  await p.evaluate(() => __poker.pace(0)); await p.a('vDeal'); await p.ready(); if (!(await T(p)).over) { await p.a('vAct', 'fold').catch(() => p.a('vAct', 'check')); if (await p.$('#sheet.open')) await p.close(); } assert.deepEqual(p.errors, []);
});
test('leaving the tab mid-hand, late taps and double taps', async () => {
  const p = await open(); await p.sit('7h 2c ' + '9h 3d 8c 2d As Ad 7s 2h 4s 8d ' + 'Ac Kh 9d 4h 5c', 5, ALL, 60); await p.evaluate(() => { const b = document.querySelector('[data-a=vAct][data-v=fold]'); b.click(); b.click(); }); await p.a('pTab', 'learn'); await p.waitForFunction(() => __poker.V.over); assert.match(await p.textContent('h1'), /Learn/); assert.equal((await S(p)).n, 1);
  await p.evaluate(() => { __poker.V.endedAt = Date.now() + 200; }); await p.a('pTab', 'live'); const b = await p.evaluate(() => __poker.T.hand); await p.a('vDeal'); assert.equal(await p.evaluate(() => __poker.T.hand), b, 'late tap ignored'); await p.waitForTimeout(750); await p.evaluate(() => { const b = document.querySelector('[data-a=vDeal]'); b.click(); b.click(); }); assert.equal(await p.evaluate(() => __poker.T.hand), b + 1);
  await p.a('pSettings'); await p.a('pReset'); await p.a('pReset'); await p.waitForTimeout(400); assert.ok(await p.$('[data-a=vSit]')); assert.equal((await S(p)).liveHands, 0); assert.deepEqual(p.errors, []);
});
test('going broke offers a new buy-in, a short stack can top up', async () => {
  const p = await open({ live: { styles: ALL, btn: 2, stacks: [60, 200, 200, 200, 200, 200] } }); await p.a('pTab', 'live'); await p.evaluate(() => __poker.pace(0)); await p.a('vTop'); await p.ready(); assert.equal(await p.evaluate(() => __poker.T.players[0].before), 200);
  const q = await open({ live: { styles: ALL, btn: 2, stacks: [0, 200, 200, 200, 200, 200] } }); await q.a('pTab', 'live'); assert.ok(!(await q.$('[data-a=vDeal]'))); assert.match(await q.textContent('.mid'), /out of chips/); await q.shot('v-broke'); await q.evaluate(() => __poker.pace(0)); await q.a('vTop'); await q.ready(); assert.equal(await q.evaluate(() => __poker.T.players[0].before), 200); assert.deepEqual(p.errors.concat(q.errors), []);
});
const COMPRESSED = `async (limit, size) => {
  const W = ms => new Promise(r => setTimeout(r, ms)), out = { hands: 0, plays: 0, showdowns: 0, broke: 0, bad: [], says: 0 }; let skew = 0; const now = Date.now; Date.now = () => now() + (skew += 1000); __poker.pace(0); document.querySelector('[data-a=vSit]').click(); let net = 0; const end = performance.now() + limit;
  const check = window.__layout, seen = new Set();
  while (performance.now() < end && out.hands < 250) {
    const v = __poker.V, t = __poker.T; if (v.on && (v.busy || t.turn !== 0)) { const c = document.querySelector('#sheet.open [data-a=close]'); if (c) { const x = document.getElementById('sheet').textContent; if (/NaN|undefined|null|Infinity/.test(x)) out.bad.push(x); c.click(); } await W(0); continue; }
    if (v.over && !v.counted) { v.counted = 1; net += t.players[0].net; out.hands++; if (t.shown) out.showdowns++; if (t.players.reduce((a, p) => a + p.net, 0) !== 0) out.bad.push('chips'); const l = check(); if (l.length) out.bad.push('over: ' + l); }
    if (!v.on) { const b = document.querySelector('[data-a=vDeal],[data-a=vTop]'); if (b.dataset.a === 'vTop') out.broke++; b.click(); await W(0); continue; }
    if (Math.random() < 0.5) for (let i = 0; i < 3; i++) { document.querySelector('[data-a=vCoach]').click(); out.says++; const x = document.getElementById('screen').textContent; if (/NaN|undefined|null|Infinity/.test(x)) out.bad.push(x); const l = check(); if (l.length) out.bad.push(document.querySelector('.say').textContent + ' ' + l); if (Math.random() < 0.3) break; }
    if (Math.random() < 0.1) { document.querySelector('[data-a=vCoach]').click(); const c = document.querySelector('#sheet.open [data-a=close]'); if (c) { if (/NaN|undefined|null|Infinity/.test(document.getElementById('sheet').textContent)) out.bad.push(document.getElementById('sheet').textContent); c.click(); } }
    const b = [...document.querySelectorAll('[data-a=vAct]')]; if (!b.length) { out.bad.push('no choices'); break; } const l = check(); if (l.length) out.bad.push('turn: ' + l);
    const x = b[Math.floor(Math.random() * b.length)]; if (x.dataset.v === 'fold' && Math.random() < 0.5) continue; out.plays++; x.click(); await W(0);
  }
  if (__poker.V.over && !__poker.V.counted) { net += __poker.T.players[0].net; out.hands++; }
  if (net !== __poker.S.liveNet) out.bad.push('net ' + net + ' ' + __poker.S.liveNet); if (__poker.S.liveHands !== out.hands) out.bad.push('hands'); const s = __poker.S; if (s.n + s.helped !== out.plays) out.bad.push('plays ' + s.n + '+' + s.helped + ' ' + out.plays); out.bad = [...new Set(out.bad)].slice(0, 12); return out; }`;
for (const size of SIZES) test('long play with and without the coach fits and adds up ' + size.join(' x '), async () => {
  const p = await open({}, size); await p.a('pTab', 'live'); await p.evaluate(f => { const g = eval('(' + f + ')'); window.__layout = () => g(true); }, LAYOUT);
  const r = await p.evaluate(f => eval('(' + f + ')')(12000), COMPRESSED); console.log(size.join('x'), JSON.stringify(r).slice(0, 900)); assert.deepEqual(r.bad, []); if (await p.$('#sheet.open')) await p.close(); assert.ok(r.hands > 40 && r.showdowns > 5 && r.says > 20); await p.shot('v-end-' + size.join('x')); await p.a('pTab', 'report'); assert.match(await p.textContent('#screen'), /At the live table/); assert.deepEqual(p.errors, []);
});
});
