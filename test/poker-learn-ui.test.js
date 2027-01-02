// The course: lessons, their tests, checks and the final test, in Chromium. Needs Playwright: node --test test/poker-learn-ui.test.js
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


const answer = async (p, right) => { const v = await p.evaluate(r => { const t = __poker.L.test[__poker.L.n]; return t.o.findIndex(x => (x === t.q[1]) === r); }, right); await p.a('pAnswer', v); assert.match(await p.textContent('.tbl'), right ? /^Right/ : /^Not quite/); assert.deepEqual(await layout(p), []); };
test.describe('course', { concurrency: 4 }, () => {
for (const [k, size] of [[384, 780], [320, 520], [412, 915], [800, 1200]].entries()) test('read every lesson, take every test, get every check ' + size.join(' x '), async () => {
  const p = await open({}, size); await p.a('pTab', 'learn'); assert.match(await p.textContent('.hero'), /0 of 25 lessons finished/); assert.equal(await p.locator('.card7 .ck').count(), 0); await p.shot('e-home-' + size[0]);
  const n = await p.evaluate(() => __poker.LESSONS.length);
  for (let i = 0; i < n; i++) {
    const [pages, id] = await p.evaluate(x => [__poker.LESSONS[x].p.length, __poker.LESSONS[x].id], i); if (i === 0) await p.click('.hero [data-a=pLesson]'); // later lessons open from "Next"
    assert.equal(await p.evaluate(() => __poker.L.i), i);
    for (let j = 0; j < pages; j++) { assert.deepEqual(await layout(p), [], id + j); assert.doesNotMatch(await p.textContent('#screen'), /undefined|NaN/); if (k < 2) await p.shot(`e-${size[0]}-${i}-${j}`); assert.equal((await S(p)).done[id], undefined, 'not checked before the test is finished'); await p.a('pPage'); }
    for (let j = 0; j < 3; j++) { assert.deepEqual(await layout(p), []); await answer(p, !(i % 5 === 0 && j === 1)); if (k < 2 && j < 2) await p.shot(`e-${size[0]}-${i}-q${j}`); await p.a('pNextQ'); }
    const want = i % 5 === 0 ? 2 : 3; assert.match(await p.textContent('#screen'), new RegExp(`Lesson finished${want} of 3 right`)); assert.equal((await S(p)).done[id], want); assert.deepEqual(await layout(p), []); if (i < 2) await p.shot(`e-end-${size[0]}-${i}`);
    if (i + 1 < n) await p.click('.main[data-a=pLesson]');
  }
  await p.a('pQuit'); assert.equal(await p.locator('.card7 .ck').count(), 25); assert.match(await p.textContent('.hero'), /25 of 25 lessons finishedYou finished the course/); await p.shot('e-all-' + size[0]); await p.reload(); await p.a('pTab', 'learn'); assert.equal(await p.locator('.card7 .ck').count(), 25, 'checks survive a restart'); assert.deepEqual(p.errors, []);
});
test('quitting early leaves no check; retakes keep the best score; practice link', async () => {
  const p = await open(); await p.a('pTab', 'learn'); await p.click('.card7[data-a=pLesson][data-v="3"]'); await p.a('pPage'); await p.a('pBack'); assert.equal(await p.evaluate(() => __poker.L.p), 0); await p.a('pPage'); assert.equal(await p.evaluate(() => onBack()), true); assert.equal(await p.evaluate(() => __poker.L.p), 0);
  for (let i = 0; i < 5; i++) await p.a('pPage'); await answer(p, true); await p.a('pQuit'); assert.deepEqual((await S(p)).done, {});
  await p.click('.card7[data-a=pLesson][data-v="5"]'); for (let i = 0; i < 6; i++) await p.a('pPage'); for (let i = 0; i < 3; i++) { await answer(p, true); await p.a('pNextQ'); } assert.equal((await S(p)).done.groups, 3);
  await p.a('pTest'); for (let i = 0; i < 3; i++) { await answer(p, false); await p.a('pNextQ'); } assert.equal((await S(p)).done.groups, 3); assert.match(await p.textContent('h1'), /0 of 3/); await p.a('pDrill', 'open'); assert.ok(await p.$('[data-a=pPick]')); await p.a('pQuit'); assert.equal(await p.locator('.card7 .ck').count(), 1);
  await p.a('pTab', 'report'); assert.match(await p.textContent('#screen'), /1 of 25 lessons finished/); assert.deepEqual(p.errors, []);
});
test('final test: 20 different questions, names lessons to revisit; words', async () => {
  const p = await open(); await p.a('pTab', 'learn'); await p.a('pFinal'); assert.equal(await p.evaluate(() => new Set(__poker.L.test.map(t => t.q[0] + t.q[4])).size), 20);
  for (let i = 0; i < 20; i++) { await answer(p, i > 2); if (i === 0) await p.evaluate(() => { const b = document.querySelector('[data-a=pAnswer]'); b.disabled = false; b.click(); }); await p.a('pNextQ'); } assert.match(await p.textContent('h1'), /17 of 20/); assert.equal((await S(p)).final, 17); assert.ok(await p.locator('.card7').count() >= 1); await p.shot('e-final'); await p.a('pQuit');
  assert.match(await p.textContent('#screen'), /Best 17\/20/); await p.a('pWords'); assert.ok(await p.locator('.words dt').count() > 50); await p.shot('e-words'); await p.close(); assert.deepEqual(p.errors, []);
});
test('progress saved by the last version still loads', async () => {
  const p = await open({ lessons: { 0: true }, net: 42, drills: { win: { best: 1, runs: 1, last: 1 } } }); assert.match(await p.textContent('.bar'), /\+\$42/); await p.a('pTab', 'learn'); assert.match(await p.textContent('.hero'), /0 of 25/); assert.deepEqual(p.errors, []);
});
});
