// Card Desk maths. Pure functions, no storage, no DOM. Every price here is either typed as a cost
// or comes from a Board comp. No comp = null, and callers show [NEED COMP]. Nothing is estimated.

export function num(v) { const n = typeof v === 'string' ? parseFloat(v.replace(/[$,\s]/g, '')) : Number(v); return isFinite(n) ? n : null; }
export function round2(n) { return n == null ? null : Math.round((n + Number.EPSILON) * 100) / 100; }

// price + shipping, then sales tax on both (tax % is the user's own setting).
export function allIn(b) {
  const p = num(b.price); if (p == null) return null;
  return round2((p + (num(b.ship) || 0)) * (1 + (num(b.taxPct) || 0) / 100));
}
// What a sale must gross to give back `cost` after marketplace fees.
export function breakEvenGross(cost, feePct) { return cost == null ? null : round2(cost / (1 - feePct / 100)); }
export function netOf(gross, feePct, ship) { return gross == null ? null : round2(gross * (1 - feePct / 100) - (ship || 0)); }

// A comp counts only with a median, a sold count, a date and a source.
export function validComp(c) {
  return !!(c && num(c.median) > 0 && num(c.n) >= 1 && /^\d{4}-\d\d-\d\d$/.test(String(c.asof || '')) && String(c.source || '').trim());
}

// Chance of a hit in one box when the odds are 1 in `n` packs.
export function boxChance(n, packs) { return n >= 1 && packs > 0 ? 1 - Math.pow(1 - 1 / n, packs) : null; }

// Chase cost: what it costs, on average, to pull one specific card, against buying it.
//   odds: 1 in N packs for the insert set or parallel; cards: how many different cards share those odds.
export function chase(b) {
  const odds = num(b.odds), cards = num(b.cards) || 1, packs = num(b.packs), cost = b.cost != null ? num(b.cost) : allIn(b);
  if (!(odds >= 1) || !(packs > 0) || cost == null) return null;
  const n = odds * cards, p = boxChance(n, packs), boxes = n / packs;
  const comp = validComp(b.comp) ? num(b.comp.median) : null;
  const spend = round2(boxes * cost);
  return {
    oneIn: n, chancePerBox: p, boxes: Math.round(boxes * 10) / 10, spend: spend,
    boxesForHalf: p >= 1 ? 1 : Math.max(1, Math.ceil(Math.log(0.5) / Math.log(1 - p))),
    single: comp, times: comp ? Math.round(spend / comp * 10) / 10 : null
  };
}

// Small seeded generator, so a run on camera can be repeated exactly.
export function rng(seed) {
  let a = (seed >>> 0) || 1;
  return function () { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Rip `boxes` virtual boxes at the published odds. Lines without a comp are counted, never priced.
export function boxSim(b) {
  const packs = num(b.packs), cost = b.cost != null ? num(b.cost) : allIn(b), boxes = Math.min(1000, Math.max(1, num(b.boxes) || 100));
  const lines = (b.lines || []).filter(function (l) { return num(l.odds) >= 1; });
  if (!(packs > 0) || cost == null || !lines.length) return null;
  const r = rng(num(b.seed) || 1), totals = [], hits = lines.map(function () { return 0; });
  let found = 0;   // boxes with at least one of the cards
  for (let i = 0; i < boxes; i++) {
    let v = 0, any = false;
    for (let p = 0; p < packs; p++) lines.forEach(function (l, k) {
      if (r() < 1 / num(l.odds)) { hits[k]++; any = true; if (validComp(l.comp)) v += num(l.comp.median); }
    });
    totals.push(v); if (any) found++;
  }
  const sorted = totals.slice().sort(function (x, y) { return x - y; });
  const sum = totals.reduce(function (x, y) { return x + y; }, 0);
  return {
    boxes: boxes, found: found, spent: round2(boxes * cost), pulled: round2(sum), result: round2(sum - boxes * cost),
    median: round2(sorted[Math.floor(sorted.length / 2)]), best: round2(sorted[sorted.length - 1]), worst: round2(sorted[0]),
    paidOff: totals.filter(function (t) { return t >= cost; }).length,
    unpriced: lines.reduce(function (n, l, k) { return n + (validComp(l.comp) ? 0 : hits[k]); }, 0),
    totals: totals.map(round2)
  };
}

// Show floor: is the ask worth it against a Board comp?
export function floorCheck(b) {
  const ask = num(b.ask); if (ask == null || !validComp(b.comp)) return null;
  const med = num(b.comp.median), net = netOf(med, b.feePct, b.ship), max = round2(Math.max(0, net * (1 - (b.marginPct || 0) / 100)));
  return { ask: ask, median: med, pctOfComp: ask / med, net: net, maxPay: max, profit: round2(net - ask), verdict: ask <= max ? 'buy' : ask <= med ? 'fair' : 'over' };
}

// ---- Session clock. A session has clips; each clip is one camera recording.
// clip = { n, at: start (ms), off: seconds already recorded when Start was tapped, len: seconds or null while rolling }
export function clipNow(ses) { const c = ses.clips && ses.clips[ses.clips.length - 1]; return c && c.len == null ? c : null; }
export function clipTime(c, at) { return Math.max(0, Math.floor((at - c.at) / 1000) + (c.off || 0)); }
export function pullTime(ses, pull) {
  const c = (ses.clips || []).find(function (x) { return x.n === pull.clip; });
  if (!c || !pull.at) return null;
  return Math.max(0, clipTime(c, pull.at) + (pull.nudge || 0));
}
// Time from the start of the first clip, as if the clips were laid end to end.
export function sessionTime(ses, pull) {
  const t = pullTime(ses, pull); if (t == null) return null;
  let before = 0;
  for (const c of ses.clips) { if (c.n === pull.clip) return before + t; before += c.len || 0; }
  return null;
}
export function stamp(s) {
  if (s == null) return '--:--';
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : String(m).padStart(2, '0')) + ':' + String(x).padStart(2, '0');
}

export function totals(ses, pulls) {
  const mine = pulls.filter(function (p) { return p.ses === ses.id; });
  const priced = mine.filter(function (p) { return validComp(p.comp); });
  const pulled = round2(priced.reduce(function (s, p) { return s + num(p.comp.median); }, 0));
  const need = mine.filter(function (p) { return p.tier !== 'base' && !validComp(p.comp); }).length;
  const cost = num(ses.cost);
  return { count: mine.length, priced: priced.length, needComp: need, pulled: pulled, cost: cost, diff: cost == null ? null : round2(pulled - cost) };
}
