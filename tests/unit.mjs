// Maths, feed and export rules. Run: node tests/unit.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';
async function load(f) { return import('data:text/javascript;base64,' + Buffer.from(fs.readFileSync(new URL('../app/' + f, import.meta.url), 'utf8').replace(/from '\.\/math\.js'/g, "from '" + mathUrl + "'")).toString('base64')); }
let mathUrl = ''; mathUrl = 'data:text/javascript;base64,' + fs.readFileSync(new URL('../app/math.js', import.meta.url)).toString('base64');
const M = await import(mathUrl), F = await load('feed.js'), X = await load('export.js'), G = await load('grade.js');
let n = 0; function t(name, fn) { fn(); n++; console.log('PASS ' + name); }
const comp = { id: 'a', card: 'A', median: 42, n: 6, asof: '2026-12-14', source: 'eBay sold, 30-day median' };

t('all-in = (price + ship) x tax', () => { assert.equal(M.allIn({ price: 219.99, ship: 8.15, taxPct: 5 }), 239.55); assert.equal(M.allIn({ price: '' }), null); });
t('break-even gross and net use the fee', () => { assert.equal(M.breakEvenGross(100, 13.25), 115.27); assert.equal(M.netOf(5.49, 13.25, 1.36), 3.4); });
t('chase: odds x cards / packs, and the exact chance', () => {
  const r = M.chase({ odds: 100, cards: 4, packs: 20, cost: 50, comp });
  assert.equal(r.boxes, 20); assert.equal(r.spend, 1000); assert.equal(r.times, 23.8);
  assert.ok(Math.abs(r.chancePerBox - (1 - Math.pow(399 / 400, 20))) < 1e-12);
  const need = r.boxesForHalf; assert.ok(1 - Math.pow(1 - r.chancePerBox, need) >= 0.5 && 1 - Math.pow(1 - r.chancePerBox, need - 1) < 0.5);
});
t('chase without a comp never invents a price', () => { const r = M.chase({ odds: 10, packs: 10, cost: 50 }); assert.equal(r.single, null); assert.equal(r.times, null); });
t('comp rules: median, n, date and source are all required', () => {
  assert.ok(M.validComp(comp));
  for (const bad of [{ median: 0 }, { n: 0 }, { asof: '' }, { asof: 'Dec 14' }, { source: ' ' }]) assert.ok(!M.validComp({ ...comp, ...bad }), JSON.stringify(bad));
});
t('box sim: same seed repeats, long-run rate matches the odds, unpriced hits are counted not valued', () => {
  const a = M.boxSim({ packs: 20, cost: 50, boxes: 1000, seed: 3, lines: [{ odds: 10, comp }] }), b = M.boxSim({ packs: 20, cost: 50, boxes: 1000, seed: 3, lines: [{ odds: 10, comp }] });
  assert.deepEqual(a, b); assert.ok(Math.abs(a.pulled / 42 / 2000 - 1) < 0.08, String(a.pulled / 42)); assert.equal(a.unpriced, 0);
  assert.ok(Math.abs(a.found / 1000 - (1 - Math.pow(0.9, 20))) < 0.04);
  const u = M.boxSim({ packs: 20, cost: 50, boxes: 100, seed: 3, lines: [{ odds: 10 }] }); assert.equal(u.pulled, 0); assert.ok(u.unpriced > 0);
});
t('show floor: max offer, fair, over, and no verdict without a comp', () => {
  const o = { comp, feePct: 13.25, ship: 1.36, marginPct: 20 };
  assert.equal(M.floorCheck({ ...o, ask: 25 }).maxPay, 28.06); assert.equal(M.floorCheck({ ...o, ask: 25 }).verdict, 'buy');
  assert.equal(M.floorCheck({ ...o, ask: 40 }).verdict, 'fair'); assert.equal(M.floorCheck({ ...o, ask: 43 }).verdict, 'over'); assert.equal(M.floorCheck({ ask: 5 }), null);
});
const ses = { id: 's', episode: 'ep-1', product: 'Box', cost: 100, packs: 10, made: 1, clips: [{ n: 1, at: 1000000, off: 5, len: 65 }, { n: 2, at: 2000000, off: 0, len: null }] };
const pulls = [{ id: 'p2', ses: 's', clip: 2, at: 2010000, nudge: -4, tier: 'hit', card: 'B', serial: '', note: '', comp: null }, { id: 'p1', ses: 's', clip: 1, at: 1030000, nudge: 0, tier: 'color', card: 'A', serial: '1/5', note: '', comp }, { id: 'p3', ses: 'other', clip: 1, at: 1, tier: 'hit', comp }];
t('clip clock: head start, nudge, and time across clips', () => {
  assert.equal(M.pullTime(ses, pulls[1]), 35); assert.equal(M.pullTime(ses, pulls[0]), 6); assert.equal(M.sessionTime(ses, pulls[0]), 71);
  assert.equal(M.pullTime(ses, { clip: null, at: 5 }), null); assert.equal(M.stamp(3725), '1:02:05'); assert.equal(M.stamp(75), '01:15');
});
t('totals: only sourced comps count', () => { const r = M.totals(ses, pulls); assert.deepEqual(r, { count: 2, priced: 1, needComp: 1, pulled: 42, cost: 100, diff: -58 }); });
t('export v1 matches the fixture the laptop job is tested against', () => {
  const out = X.pullsFile('ep-1', [ses], pulls, 'GEN');
  assert.deepEqual(out, JSON.parse(fs.readFileSync(new URL('./fixture-pulls.json', import.meta.url), 'utf8')));
  assert.ok(!X.validEpisode('../x') && !X.validEpisode('a/b') && !X.validEpisode('') && X.validEpisode('2026-12-23_rookies-stars'));
});
t('feed: wrong kind refused, bad comps dropped, duplicates dropped', () => {
  assert.ok(!F.readFeed('nope').ok); assert.ok(!F.readFeed('{"kind":"x"}').ok);
  const f = F.readFeed(JSON.stringify({ v: 1, kind: 'card-feed', gen: 'g', comps: [comp, comp, { ...comp, id: 'z', source: '' }] })); assert.equal(f.comps.length, 1); assert.equal(f.bad, 2);
  assert.equal(F.findComps(f.comps, 'a').length, 1); assert.equal(F.findComps(f.comps, '').length, 0);
});
const GF = JSON.parse(fs.readFileSync(new URL('./fixture-grade.json', import.meta.url), 'utf8')), GP = new URL('./fixture-grade.json', import.meta.url);
const list = G.gradeList(GF.comps, GF.psa, GF.set, GF.today), by = Object.fromEntries(list.map(function (x) { return [x.id, x]; }));
t('grade: the sale a PSA 10 needs matches the hand-worked numbers', () => {
  assert.equal(by.clean.need, 529.15); assert.equal(by.hold1.need, 284.98); assert.equal(by.hold2.need, 64.04); assert.equal(by.fee.need, 70.28);
  assert.equal(by.clean.keepRaw, 394.05); assert.equal(by.clean.keep10, 728.77); assert.equal(by.clean.keep9, 390.01);
});
t('grade: one of each call, and why', () => {
  assert.deepEqual(['submit', 'clean', 'hold1', 'hold2', 'unchecked', 'fee', 'ten-low'].map(function (k) { return by[k].call + '/' + by[k].why; }), ['submit/submit', 'clean/clean', 'wait/none-sold', 'wait/none-sold', 'wait/not-checked', 'skip/fee', 'skip/ten']);
  assert.ok(!by.gone, 'a card already at PSA is not asked about'); assert.ok(!by['over-table'], 'no level covers it, so no guess');
  assert.deepEqual(G.counts(list), { submit: 1, clean: 1, wait: 4, skip: 2 }); assert.equal(list[0].id, 'submit');
});
t('grade: the PSA level covers the value in a 10, or the sale it would need', () => { assert.equal(by.clean.level, 'Standard'); assert.equal(by.hold1.level, 'Value'); assert.equal(by.bump.level, 'Standard'); });
t('grade: a newer raw pull wins, and a price older than 30 days is flagged', () => { assert.equal(by.clean.raw.n, 10); assert.equal(by.clean.raw.asof, '2026-12-19'); assert.ok(by.hold2.old && !by.hold1.old); });
t('grade: no PSA fee table = no answer', () => { assert.equal(G.gradeCard(GF.comps[0], null, GF.set, GF.today), null); });
t('grade: what Rippy says', () => {
  assert.deepEqual(G.say(by.clean), { h: 'Only a 10 pays', p: 'A 10 makes you $335 more. A\u00a09 loses $4.' });
  assert.equal(G.say(by.fee).p, 'PSA wants $39.99 for a $19.99 card.'); assert.equal(G.say(by.submit).h, 'Send it in');
});
t('grade: results match the fixture the laptop export is tested against', () => {
  const out = list.map(function (x) { return [x.id, x.call, x.why, x.level, x.fee, x.raw.median, x.raw.n, x.raw.asof, x.keepRaw, x.keep10, x.keep9, x.need, x.old]; });
  if (process.env.WRITE_FIXTURE) fs.writeFileSync(GP, JSON.stringify(Object.assign(GF, { expect: out }), null, 1) + '\n');
  assert.deepEqual(out, JSON.parse(fs.readFileSync(GP, 'utf8')).expect);
});
t('feed: graded facts need proof, bad ones are dropped', () => {
  const f = F.readFeed(JSON.stringify({ v: 1, kind: 'card-feed', gen: 'g', psa: GF.psa, comps: [{ ...comp, hold: 'yes', status: 'x', raw2: { median: 5 }, graded: { 10: { median: 90, n: 2, asof: '2026-12-01', source: 'eBay' }, 9: { median: 50, n: 0, asof: '2026-12-01' }, 8: {} } }] })).comps[0];
  assert.deepEqual(Object.keys(f).sort(), ['asof', 'card', 'ep', 'graded', 'id', 'median', 'n', 'product', 'source']); assert.equal(f.graded[10].median, 90); assert.equal(f.graded[9].median, null);
  assert.equal(F.readPsa({ ...GF.psa, source: 'https://example.com' }), null); assert.ok(F.readPsa(GF.psa));
});
t('feed from DeskHub: whole set or nothing', () => {
  const rows = [{ id: 'meta', data: { gen: '2026-12-22', sha: 's1', parts: 2, comps: 2, psa: GF.psa } }, { id: 'p0', data: { sha: 's1', comps: [comp] } }, { id: 'p1', data: { sha: 's1', comps: [{ ...comp, id: 'b' }], drops: [{ product: 'Box', date: '2027-01-02', call: 'rip' }] } }];
  const f = F.joinFeed(rows); assert.equal(f.comps.length, 2); assert.equal(f.drops.length, 1); assert.equal(f.sha, 's1');
  assert.equal(F.joinFeed(rows.slice(0, 2)), null); rows[2].data.sha = 'old'; assert.equal(F.joinFeed(rows), null); assert.equal(F.joinFeed([]), null);
});
const SF = JSON.parse(fs.readFileSync(new URL('./fixture-score.json', import.meta.url), 'utf8')), gradeUrl = 'data:text/javascript;base64,' + Buffer.from(fs.readFileSync(new URL('../app/grade.js', import.meta.url), 'utf8').replace("'./math.js'", "'" + mathUrl + "'")).toString('base64');
const S = await import('data:text/javascript;base64,' + Buffer.from(fs.readFileSync(new URL('../app/score.js', import.meta.url), 'utf8').replace("'./math.js'", "'" + mathUrl + "'").replace("'./grade.js'", "'" + gradeUrl + "'")).toString('base64'));
const sb = S.scoreBoard(F.readBoxes(SF.boxes), SF.set);
t('score: paid, worth, keep and order match the fixture the laptop export is tested against', () => {
  assert.deepEqual(sb.done.map(function (x) { return [x.id, x.paid, x.worth, x.keep, x.diff, x.back]; }), SF.expect);
  assert.deepEqual([sb.all.paid, sb.all.worth, sb.all.keep, sb.all.diff, sb.all.back], SF.all); assert.equal(sb.all.won, 2); assert.equal(sb.all.gone, 1);
});
t('score: a card that would lose money counts as $0, and $20 and up ships in a box', () => { assert.equal(S.keepOf([1.56], SF.set), 0); assert.equal(S.keepOf([19.99], SF.set), 15.98); assert.equal(S.keepOf([20], SF.set), 12.35); });
t('score: unfinished boxes are in no total, and one that already beat its cost is named', () => { assert.equal(sb.wait.length, 2); assert.equal(sb.hot.id, 'd'); assert.equal(S.scoreBoard([], SF.set).all, null); });
t('score: what Rippy says', () => {
  const say = function (id) { return S.sayScore(sb.done.find(function (x) { return x.id === id; })); };
  assert.deepEqual(say('a'), { m: 'paid', h: 'Box paid off!', p: 'Worth $64 more than you paid. $27 after fees.' }); assert.equal(say('b').p, 'You got back 25 cents on the dollar.'); assert.equal(say('e').h, 'Free box');
  assert.equal(S.sayScore(sb.all).p, 'One card is 67% of everything you pulled.');
  assert.equal(S.sayScore(S.scoreBox({ id: 'z', product: 'Z', paid: 10, cards: [9], sold: 1 }, SF.set)).p, 'Only $1.00 short.');
  assert.equal(S.sayScore(S.scoreBox({ id: 'z', product: 'Z', paid: 10, cards: [10.5], sold: 1 }, SF.set)).p, 'Worth $1 more than you paid. Fees would eat that.');
});
t('score: a newer price is shown beside the Board total, never instead of it', () => {
  const b = F.readBoxes([{ id: 'a', product: 'A', paid: 100, cards: [90, 20], sold: 2, newer: [{ card: 'X', was: 90, now: 60, asof: '2026-12-22' }, { card: 'gone', was: 7, now: 9, asof: '2026-12-22' }] }, { id: 'b', product: 'B', paid: 50, cards: [10], sold: 1 }]);
  const s = S.scoreBoard(b, SF.set), a = s.done[0]; assert.equal(a.worth, 110); assert.equal(a.now.worth, 80); assert.equal(a.now.keep, 59.4); assert.equal(a.now.cards.length, 1); assert.equal(s.all.won, 1); assert.equal(s.all.now.won, 0); assert.equal(s.all.now.worth, 90);
  assert.equal(S.sayScore(a).h, 'Not any more'); assert.equal(S.sayScore(a).p, 'It paid off, then the price fell. Now $20 short.'); assert.equal(S.sayScore(s.all).h, '0 of 2 paid off'); assert.equal(S.sayScore(s.done[1]).h, 'Didn\u2019t pay off');
});
t('feed: boxes with bad numbers wait instead of counting', () => {
  const b = F.readBoxes([{ id: 'a', product: 'A', paid: 'free', cards: [1] }, { id: 'b', product: 'B', paid: 5, cards: [1, 'x'] }, { id: 'c', product: 'C', paid: 5, cards: [1], sold: 9 }, { id: 'c', product: 'dup', paid: 1, cards: [1] }, {}]);
  assert.deepEqual(b.map(function (x) { return x.wait || x.sold; }), ['cost', 'cards', 1]);
});
t('feed from DeskHub: boxes ride along, and missing boxes hold the whole set back', () => {
  const rows = [{ id: 'meta', data: { gen: '2026-12-22', sha: 's1', parts: 2, comps: 1, boxes: 1 } }, { id: 'p0', data: { sha: 's1', comps: [comp] } }, { id: 'p1', data: { sha: 's1', boxes: [SF.boxes[0]] } }];
  assert.equal(F.joinFeed(rows).boxes.length, 1); rows[1].data = { sha: 's1', comps: [comp] }; rows[2].data = { sha: 's1' }; assert.equal(F.joinFeed(rows), null);
});
console.log(n + ' unit checks passed');
