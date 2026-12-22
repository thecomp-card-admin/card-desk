// Grade it or skip it. Pure maths on Board comps, same rule Sales Desk uses:
//   sell raw keeps:  raw x (1 - fee%) - shipping        (stamp under $20, box at $20 and up)
//   sell graded keeps: sale x (1 - fee%) - PSA fee - $5 shipping
//   needed PSA 10 sale = (raw kept + PSA fee + $5) / (1 - fee%)
// The PSA level is the cheapest one that covers what the card would be worth in a 10 (the raw price when no 10 has sold).
// Shipping to PSA has no source, so it is never counted and the screen says so.
// The laptop export (ops slate_export.py) does the same sums; both are tested against tests/fixture-grade.json.
import { num, round2, validComp } from './math.js';

export const SHIP_BOX = 5, STAMP_UNDER = 20, OLD_DAYS = 30;
export const CALLS = ['submit', 'clean', 'wait', 'skip'];
export const STAMP = { submit: 'SUBMIT', clean: 'IF CLEAN', wait: 'WAIT', skip: 'SKIP' };

function days(a, b) { return Math.round((Date.parse(b + 'T00:00Z') - Date.parse(a + 'T00:00Z')) / 864e5); }
export function rawComp(c) { return validComp(c.raw2) && c.raw2.asof > c.asof ? c.raw2 : { median: c.median, n: c.n, asof: c.asof, source: c.source }; }
function sold(g) { return g && num(g.n) >= 1 && validComp(g) ? g : null; }

export function gradeCard(c, psa, set, today) {
  if (!validComp(c) || c.status || !psa || !Array.isArray(psa.tiers)) return null;
  const keep = 1 - (set.feePct == null ? 13.25 : set.feePct) / 100, stampShip = set.ship == null ? 1.36 : set.ship;
  const raw = rawComp(c), price = num(raw.median), g = c.graded || {}, ten = sold(g[10]), nine = sold(g[9]);
  const keepRaw = price * keep - (price < STAMP_UNDER ? stampShip : SHIP_BOX);
  const need = function (fee) { return (keepRaw + fee + SHIP_BOX) / keep; };
  const lvl = psa.tiers.find(function (t) { return ten ? t[2] >= ten.median : t[2] >= Math.max(price, need(t[1])); });
  if (!lvl) return null;
  const fee = lvl[1], net = function (s) { return s ? s.median * keep - fee - SHIP_BOX : null; };
  const k10 = net(ten), k9 = net(nine);
  let call, why;
  if (ten) { call = k10 <= keepRaw ? 'skip' : nine && k9 > keepRaw ? 'submit' : 'clean'; why = call === 'skip' ? 'ten' : call; }
  else if (c.hold) { call = 'wait'; why = g[10] ? 'none-sold' : 'not-checked'; }
  else if (fee > price) { call = 'skip'; why = 'fee'; }
  else { call = 'wait'; why = g[10] ? 'none-sold' : 'not-checked'; }
  return {
    id: c.id, card: c.card, product: c.product || '', call: call, why: why, level: lvl[0], fee: fee, raw: raw, ten: ten, nine: nine, checked: g[10] ? g[10].asof : '',
    keepRaw: round2(keepRaw), keep10: round2(k10), keep9: round2(k9), need: round2(need(fee)), old: days(raw.asof, today) > OLD_DAYS
  };
}
// Every card that can be judged: the ones worth a look first, then by the price a 10 would need.
export function gradeList(comps, psa, set, today) {
  return (comps || []).map(function (c) { return gradeCard(c, psa, set, today); }).filter(Boolean)
    .sort(function (a, b) { return CALLS.indexOf(a.call) - CALLS.indexOf(b.call) || b.raw.median - a.raw.median || (a.id < b.id ? -1 : 1); });
}
export function counts(list) { const o = { submit: 0, clean: 0, wait: 0, skip: 0 }; list.forEach(function (x) { o[x.call]++; }); return o; }

const usd = function (n) { return '$' + n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ','); };
const whole = function (n) { return '$' + Math.round(Math.abs(n)).toLocaleString('en-US'); };
// What Rippy says. h: the headline, p: the one line under it.
export function say(x) {
  const up = x.keep10 == null ? 0 : x.keep10 - x.keepRaw, d9 = x.keep9 == null ? null : x.keep9 - x.keepRaw;
  const nine = d9 == null ? 'No PSA 9 price yet.' : Math.abs(d9) < 0.5 ? 'A\u00a09 breaks even.' : d9 > 0 ? 'A\u00a09 makes you ' + whole(d9) + ' more.' : 'A\u00a09 loses ' + whole(d9) + '.';
  if (x.why === 'submit') return { h: 'Send it in', p: 'A 10 makes you ' + whole(up) + ' more. ' + nine };
  if (x.why === 'clean') return { h: 'Only a 10 pays', p: 'A 10 makes you ' + whole(up) + ' more. ' + nine };
  if (x.why === 'ten') return { h: 'Sell it raw', p: Math.abs(up) < 0.5 ? 'A PSA 10 only breaks even.' : 'Even a PSA 10 leaves you ' + whole(up) + ' behind.' };
  if (x.why === 'fee') return { h: 'The fee costs more', p: 'PSA wants ' + usd(x.fee) + ' for a ' + usd(x.raw.median) + ' card.' };
  if (x.why === 'none-sold') return { h: 'No PSA 10 sold yet', p: 'Hold it until one sells, then check again.' };
  return { h: 'No PSA 10 price yet', p: 'Look one up before you pay a fee.' };
}
