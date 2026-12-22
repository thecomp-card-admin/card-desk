// Export schema v1 for the video pipeline. The laptop job (slate-export) writes the same shape from the
// synced rows; tests/unit.js checks both against one fixture. Demo data never gets here.
import { pullTime, sessionTime, stamp, totals, validComp, num } from './math.js';

export const NEED = '[NEED COMP]';
const EP = /^[A-Za-z0-9][A-Za-z0-9 _-]{0,79}$/;
export function validEpisode(id) { return EP.test(String(id || '')) && !/\.\./.test(id); }
function money(n) { return '$' + num(n).toFixed(2); }

export function sessionOut(ses, pulls) {
  const mine = pulls.filter(function (p) { return p.ses === ses.id; }).sort(function (a, b) { return (a.at - b.at) || (a.id < b.id ? -1 : 1); });
  const t = totals(ses, pulls);
  return {
    session: ses.id, product: ses.product || '', all_in_cost: t.cost, packs: ses.packs || null,
    clips: (ses.clips || []).map(function (c) { return { clip: c.n, offset_s: c.off || 0, length_s: c.len == null ? null : c.len }; }),
    pulls: mine.map(function (p, i) {
      const s = pullTime(ses, p), ok = validComp(p.comp);
      return {
        n: i + 1, clip: p.clip || null, t_s: s, t: stamp(s), session_t_s: sessionTime(ses, p),
        tier: p.tier, card: p.card || '', serial: p.serial || '', note: p.note || '',
        price: ok ? money(p.comp.median) : NEED,
        comp: ok ? { median: num(p.comp.median), n: num(p.comp.n), asof: p.comp.asof, source: p.comp.source, board_id: p.comp.id || '' } : null
      };
    }),
    totals: { pulls: t.count, priced: t.priced, need_comp: t.needComp, comps_total: t.pulled, difference: t.diff }
  };
}
export function pullsFile(episode, sessions, pulls, gen) {
  return { schema: 'card-desk/pulls', v: 1, episode: episode, gen: gen || new Date().toISOString(),
    sessions: sessions.filter(function (s) { return s.episode === episode; }).sort(function (a, b) { return a.made - b.made; }).map(function (s) { return sessionOut(s, pulls); }) };
}
