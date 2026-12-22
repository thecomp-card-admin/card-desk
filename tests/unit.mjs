// Maths, feed and export rules. Run: node tests/unit.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';
async function load(f) { return import('data:text/javascript;base64,' + Buffer.from(fs.readFileSync(new URL('../app/' + f, import.meta.url), 'utf8').replace(/from '\.\/math\.js'/g, "from '" + mathUrl + "'")).toString('base64')); }
let mathUrl = ''; mathUrl = 'data:text/javascript;base64,' + fs.readFileSync(new URL('../app/math.js', import.meta.url)).toString('base64');
const M = await import(mathUrl), F = await load('feed.js'), X = await load('export.js');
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
console.log(n + ' unit checks passed');
