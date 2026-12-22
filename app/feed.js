// The one-way feed: Board comps + release dates, built by tools/build_feed.py and loaded from a file.
// The app never writes prices back anywhere, and there is no way to type one in.
import { validComp } from './math.js';

// Extra facts for the Grade tab. A graded price needs the same proof as any comp; "none sold" needs the day it was checked.
function gradeFacts(c) {
  const o = {}, g = {}, day = /^\d{4}-\d\d-\d\d$/, cut = function (x) { return { median: Number(x.median), n: Math.floor(Number(x.n)), asof: x.asof, source: String(x.source).slice(0, 80) }; };
  [10, 9].forEach(function (k) { const x = c.graded && c.graded[k]; if (validComp(x)) g[k] = cut(x); else if (x && x.n === 0 && day.test(x.asof)) g[k] = { median: null, n: 0, asof: x.asof, source: String(x.source || '').slice(0, 80) }; });
  if (Object.keys(g).length) o.graded = g;
  if (validComp(c.raw2)) o.raw2 = cut(c.raw2);
  if (c.hold === true) o.hold = true;
  if (c.status === 'sold' || c.status === 'grading') o.status = c.status;
  return o;
}
export function readPsa(p) {
  if (!p || !/^\d{4}-\d\d-\d\d$/.test(p.asof) || !/^https:\/\/www\.psacard\.com\//.test(p.source) || !Array.isArray(p.tiers)) return null;
  const t = p.tiers.map(function (x) { return [String(x[0]).slice(0, 40), Number(x[1]), Number(x[2])]; });
  return t.length && t.every(function (x, i) { return x[1] > 0 && x[2] > 0 && (!i || x[2] >= t[i - 1][2]); }) ? { asof: p.asof, source: p.source, tiers: t } : null;
}
export function readFeed(text) {
  let f; try { f = JSON.parse(text); } catch (e) { return { ok: false, error: 'That file is not valid JSON.' }; }
  if (!f || f.kind !== 'card-feed' || f.v !== 1) return { ok: false, error: 'That is not a card feed file.' };
  const seen = {}, comps = [], bad = [];
  (f.comps || []).forEach(function (c) {
    if (!c || !c.id || !c.card || seen[c.id] || !validComp(c)) { bad.push(c && c.card || '?'); return; }
    seen[c.id] = 1;
    comps.push(Object.assign({ id: String(c.id).slice(0, 100), card: String(c.card).slice(0, 160), ep: String(c.ep || ''), product: String(c.product || ''), median: Number(c.median), n: Math.floor(Number(c.n)), asof: c.asof, source: String(c.source).slice(0, 80) }, gradeFacts(c)));
  });
  const drops = (f.drops || []).filter(function (d) { return d && d.product && /^\d{4}-\d\d-\d\d$/.test(d.date); })
    .map(function (d) { return { id: String(d.id || d.product).slice(0, 100), product: String(d.product).slice(0, 160), date: d.date, call: String(d.call || ''), src: 'feed' }; });
  return { ok: true, gen: String(f.gen || ''), comps: comps, psa: readPsa(f.psa), drops: drops, hasDrops: Array.isArray(f.drops), bad: bad.length };
}
export function findComps(comps, q, limit) {
  const words = String(q || '').toLowerCase().split(/[^a-z0-9/#]+/).filter(Boolean);
  if (!words.length) return [];
  return comps.filter(function (c) { const h = (c.card + ' ' + c.product).toLowerCase(); return words.every(function (w) { return h.indexOf(w) >= 0; }); })
    .sort(function (a, b) { return b.median - a.median; }).slice(0, limit || 8);
}
// The feed as DeskHub sends it: one "meta" record and numbered parts, all stamped with the same sha. A half-arrived set is ignored.
export function joinFeed(rows) {
  const by = {}; (rows || []).forEach(function (r) { if (r && r.data) by[r.id] = r.data; });
  const m = by.meta; if (!m || !(m.parts >= 1)) return null;
  const f = { v: 1, kind: 'card-feed', gen: m.gen, psa: m.psa, comps: [], drops: [] };
  for (let i = 0; i < m.parts; i++) { const p = by['p' + i]; if (!p || p.sha !== m.sha) return null; f.comps = f.comps.concat(p.comps || []); f.drops = f.drops.concat(p.drops || []); }
  if (f.comps.length !== m.comps) return null;
  const r = readFeed(JSON.stringify(f)); return r.ok ? Object.assign(r, { sha: m.sha }) : null;
}
