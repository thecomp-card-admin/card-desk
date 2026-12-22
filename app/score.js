// Box Score. What each opened box cost, what its cards are worth, and what would be left after selling. Pure maths.
//   worth = the priced cards added up (the Board's own total; bulk lots are left out)
//   now   = the same with any newer raw price Sales Desk has found since. The Board keeps the aired price, so both are shown.
//   keep  = for each card worth selling alone: price x (1 - fee%) - postage ($20 and up ships in a box). A card that would lose money counts as $0.
// The laptop export (ops box_out.py) does the same sums; both are tested against tests/fixture-score.json.
import { num, round2 } from './math.js';
import { SHIP_BOX, STAMP_UNDER } from './grade.js';

export const CLOSE = 80;   // cents back on the dollar that still count as "so close"
export const WAITS = { cost: 'No final cost yet', cards: 'Cards still being priced', total: 'Cards do not match the Board total' };

export function keepOf(cards, set) {
  const k = 1 - (set.feePct == null ? 13.25 : set.feePct) / 100, ship = set.ship == null ? 1.36 : set.ship;
  return round2(cards.reduce(function (s, p) { return s + Math.max(0, p * k - (p < STAMP_UNDER ? ship : SHIP_BOX)); }, 0));
}
function line(o) { o.diff = round2(o.worth - o.paid); o.back = o.paid > 0 ? Math.round(o.worth / o.paid * 100) : null; return o; }
export function scoreBox(b, set) {
  if (!b || b.wait || b.paid == null || !(b.cards || []).length) return null;
  const sum = b.cards.reduce(function (s, p) { return s + p; }, 0);
  return line({ id: b.id, product: b.product, short: b.short || b.product, ep: b.ep || '', paid: b.paid, worth: round2(sum), keep: keepOf(b.cards, set), n: b.cards.length, sold: b.sold, gone: b.gone || 0, under3: b.cards.filter(function (p) { return p < 3; }).length, best: b.best || null, now: newest(b, set) });
}
// The box again with the newer prices put in, or null when there are none.
export function newest(b, set) {
  if (!b.newer || !b.newer.length) return null;
  const c = b.cards.slice(); b.newer.forEach(function (n) { const i = c.indexOf(n.was); if (i >= 0) c[i] = n.now; });
  const x = scoreBox(Object.assign({}, b, { cards: c, newer: null }), set);
  return { worth: x.worth, keep: x.keep, diff: x.diff, cards: b.newer };
}
export function scoreBoard(boxes, set) {
  const done = [], wait = [];
  (boxes || []).forEach(function (b) { const x = scoreBox(b, set); if (x) done.push(x); else if (b) wait.push(b); });
  done.sort(function (a, b) { return b.diff - a.diff || (a.id < b.id ? -1 : 1); });
  const add = function (k) { return round2(done.reduce(function (s, x) { return s + x[k]; }, 0)); };
  const all = done.length ? line({ id: 'all', all: true, product: '', short: '', paid: add('paid'), worth: add('worth'), keep: add('keep'), n: add('n'), sold: add('sold'), gone: add('gone'), under3: add('under3'),
    best: done.reduce(function (m, x) { return x.best && (!m || x.best.median > m.median) ? x.best : m; }, null), won: done.filter(function (x) { return x.diff >= 0; }).length, of: done.length }) : null;
  if (all) {
    const nw = done.filter(function (x) { return x.now; }), at = function (k) { return round2(done.reduce(function (s, x) { return s + (x.now ? x.now[k] : x[k]); }, 0)); };
    all.now = nw.length ? { worth: at('worth'), keep: at('keep'), diff: round2(at('worth') - all.paid), won: done.filter(function (x) { return (x.now ? x.now.diff : x.diff) >= 0; }).length, cards: nw.reduce(function (a, x) { return a.concat(x.now.cards); }, []) } : null;
  }
  // A box still being priced that already beat its cost is worth knowing about: the totals leave it out.
  const hot = wait.filter(function (b) { return b.paid > 0 && b.best && b.best.median >= b.paid; }).sort(function (a, b) { return b.best.median - a.best.median; })[0] || null;
  return { done: done, wait: wait, all: all, hot: hot };
}

const whole = function (n) { return '$' + Math.round(Math.abs(n)).toLocaleString('en-US'); };
// What Rippy says. m: his face, h: the headline, p: the line under it.
export function sayScore(x) {
  if (x.all) {
    if (x.now && x.now.won !== x.won) return { m: x.now.diff >= 0 ? 'paid' : 'skip', h: x.now.won + ' of ' + x.of + ' paid off', p: 'It was ' + x.won + ' until a price moved. The Board still has the old one.' };
    const s = x.best && x.worth > 0 ? Math.round(x.best.median / x.worth * 100) : 0;
    return { m: x.diff >= 0 ? 'paid' : 'clean', h: x.won + ' of ' + x.of + ' paid off', p: s >= 20 ? 'One card is ' + s + '% of everything you pulled.' : x.back == null ? 'You paid nothing for these.' : 'You got back ' + x.back + ' cents on the dollar.' };
  }
  if (x.paid === 0) return { m: 'paid', h: 'Free box', p: 'You paid nothing, so every card is on top.' };
  if (x.now && x.diff >= 0 && x.now.diff < 0) return { m: 'clean', h: 'Not any more', p: 'It paid off, then the price fell. Now ' + whole(x.now.diff) + ' short.' };
  if (x.now && x.diff < 0 && x.now.diff >= 0) return { m: 'paid', h: 'It pays off now', p: 'A price went up. Now worth ' + whole(x.now.diff) + ' more than you paid.' };
  if (x.diff >= 0) return { m: 'paid', h: 'Box paid off!', p: 'Worth ' + whole(x.diff) + ' more than you paid. ' + (x.keep >= x.paid ? whole(x.keep - x.paid) + ' after fees.' : 'Fees would eat that.') };
  if (x.back >= CLOSE) return { m: 'clean', h: 'So close', p: 'Only $' + Math.abs(x.diff).toFixed(2) + ' short.' };
  return { m: 'skip', h: 'Didn\u2019t pay off', p: 'You got back ' + x.back + ' cents on the dollar.' };
}
