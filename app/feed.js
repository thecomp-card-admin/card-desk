// The one-way feed: Board comps + release dates, built by tools/build_feed.py and loaded from a file.
// The app never writes prices back anywhere, and there is no way to type one in.
import { validComp } from './math.js';

export function readFeed(text) {
  let f; try { f = JSON.parse(text); } catch (e) { return { ok: false, error: 'That file is not valid JSON.' }; }
  if (!f || f.kind !== 'card-feed' || f.v !== 1) return { ok: false, error: 'That is not a card feed file.' };
  const seen = {}, comps = [], bad = [];
  (f.comps || []).forEach(function (c) {
    if (!c || !c.id || !c.card || seen[c.id] || !validComp(c)) { bad.push(c && c.card || '?'); return; }
    seen[c.id] = 1;
    comps.push({ id: String(c.id).slice(0, 100), card: String(c.card).slice(0, 160), ep: String(c.ep || ''), product: String(c.product || ''), median: Number(c.median), n: Math.floor(Number(c.n)), asof: c.asof, source: String(c.source).slice(0, 80) });
  });
  const drops = (f.drops || []).filter(function (d) { return d && d.product && /^\d{4}-\d\d-\d\d$/.test(d.date); })
    .map(function (d) { return { id: String(d.id || d.product).slice(0, 100), product: String(d.product).slice(0, 160), date: d.date, call: String(d.call || ''), src: 'feed' }; });
  return { ok: true, gen: String(f.gen || ''), comps: comps, drops: drops, hasDrops: Array.isArray(f.drops), bad: bad.length };
}
export function findComps(comps, q, limit) {
  const words = String(q || '').toLowerCase().split(/[^a-z0-9/#]+/).filter(Boolean);
  if (!words.length) return [];
  return comps.filter(function (c) { const h = (c.card + ' ' + c.product).toLowerCase(); return words.every(function (w) { return h.indexOf(w) >= 0; }); })
    .sort(function (a, b) { return b.median - a.median; }).slice(0, limit || 8);
}
