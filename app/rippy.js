// Rippy, the foil pack. Reads the running totals and reacts; stores nothing.
import { num, validComp } from './math.js';
import { fmt } from '../kit/fmt.js';

// paid: the box is covered. big: the newest color or hit paid for 20% of the box or more. need: cards wait on a comp. idle: nothing yet.
export function mood(ses, pulls, t) {
  if (!ses) return { m: 'idle', h: 'Ready to rip', p: 'Set up a box and I will keep score.' };
  const mine = pulls.filter(function (p) { return p.ses === ses.id && p.tier !== 'base'; }).sort(function (a, b) { return b.at - a.at; });
  const last = mine[0], v = last && validComp(last.comp) ? num(last.comp.median) : 0, k = t.cost > 0 ? v / t.cost : 0;
  if (t.cost > 0 && t.diff >= 0) return { m: 'paid', h: 'Box paid off!', p: 'Everything from here is on top.' };
  if (k >= 0.2) return { m: 'big', h: 'Big one!', p: (last.card ? 'That card' : 'That pull') + ' paid for ' + fmt.pct(k, 0) + ' of the box.' };
  if (t.needComp) return { m: 'need', h: fmt.plural(t.needComp, 'card') + ' to price', p: 'No comp, no number. Add them when you can.' };
  if (t.priced) return { m: 'go', h: 'Keep ripping', p: t.cost > 0 ? fmt.money(-t.diff) + ' to go on this box.' : 'Every priced card counts.' };
  return { m: 'idle', h: ses.pack > 1 ? 'Next pack' : 'Let\u2019s see it', p: 'Tap a button the moment you see the card.' };
}
const FACE = {
  idle: '<ellipse cx="40" cy="58" rx="5" ry="7" fill="#21242e"/><ellipse cx="66" cy="58" rx="5" ry="7" fill="#21242e"/><path d="M42 78 Q53 86 64 78" fill="none" stroke="#21242e" stroke-width="4" stroke-linecap="round"/>',
  need: '<ellipse cx="40" cy="56" rx="6" ry="8" fill="#21242e"/><ellipse cx="66" cy="60" rx="6" ry="8" fill="#21242e"/><circle cx="42" cy="53" r="2.2" fill="#fff"/><circle cx="68" cy="57" r="2.2" fill="#fff"/><path d="M31 42 L47 38" stroke="#21242e" stroke-width="4" stroke-linecap="round"/><path d="M45 80 H60" stroke="#21242e" stroke-width="4" stroke-linecap="round"/>',
  big: '<ellipse cx="40" cy="56" rx="6" ry="9" fill="#21242e"/><ellipse cx="66" cy="56" rx="6" ry="9" fill="#21242e"/><circle cx="42" cy="53" r="2.2" fill="#fff"/><circle cx="68" cy="53" r="2.2" fill="#fff"/><path d="M36 72 Q53 92 70 72 Z" fill="#fff" stroke="#21242e" stroke-width="4" stroke-linejoin="round"/>',
  paid: '<path d="M33 58 Q40 47 47 58 M59 58 Q66 47 73 58" fill="none" stroke="#21242e" stroke-width="5" stroke-linecap="round"/><path d="M36 70 Q53 94 70 70 Z" fill="#fff" stroke="#21242e" stroke-width="4" stroke-linejoin="round"/>'
};
FACE.go = FACE.big;
// Grade tab: submit cheers, clean raises a brow, wait holds its breath, skip is not impressed.
FACE.submit = FACE.paid;
FACE.clean = '<ellipse cx="40" cy="56" rx="6" ry="8" fill="#21242e"/><ellipse cx="66" cy="60" rx="6" ry="8" fill="#21242e"/><circle cx="42" cy="53" r="2.2" fill="#fff"/><circle cx="68" cy="57" r="2.2" fill="#fff"/><path d="M31 42 L47 38" stroke="#21242e" stroke-width="4" stroke-linecap="round"/><path d="M44 80 Q54 86 62 77" fill="none" stroke="#21242e" stroke-width="4" stroke-linecap="round"/>';
FACE.wait = '<ellipse cx="40" cy="58" rx="5" ry="7" fill="#21242e"/><ellipse cx="66" cy="58" rx="5" ry="7" fill="#21242e"/><circle cx="53" cy="80" r="5" fill="#21242e"/>';
FACE.skip = '<path d="M33 56 H47 M59 56 H73" stroke="#21242e" stroke-width="6" stroke-linecap="round"/><path d="M43 82 Q53 74 63 82" fill="none" stroke="#21242e" stroke-width="4" stroke-linecap="round"/>';
const TORN = 'M14 26 L22 16 L30 26 L38 14 L46 26 L54 12 L62 26 L70 15 L78 26 L88 18 L92 28 V110 H12 V28 Z', SHUT = 'M12 16 H92 V110 H12 Z';
export function rippySvg(m) {
  const up = m === 'big' || m === 'paid' || m === 'submit';
  return '<svg viewBox="-6 0 116 124" aria-hidden="true"><path d="' + (m === 'idle' ? SHUT : TORN) + '" fill="#f68d1f" stroke="#21242e" stroke-width="4" stroke-linejoin="round"/>' +
    (m === 'idle' ? '<path d="M12 16 H92 V28 H12 Z" fill="#e48600" stroke="#21242e" stroke-width="4"/>' : '') +
    '<path d="M12 98 H92 V110 H12 Z" fill="#e48600" stroke="#21242e" stroke-width="4"/><path d="M20 34 L36 34 L22 92 L20 92 Z" fill="#ffc071"/>' + FACE[m] +
    (up ? '<path d="M92 60 L103 40 M12 60 L1 40" class="limb"/>' : '<path d="M92 66 L101 78 M12 66 L3 78" class="limb"/>') +
    '<path d="M34 119 H46 M60 119 H72" class="limb"/>' + (m === 'paid' || m === 'submit' ? '<path d="M4 14 h7 v7 h-7z M100 8 h7 v7 h-7z M50 0 h6 v6 h-6z" fill="#ecab37" stroke="#21242e" stroke-width="2"/>' : '') + '</svg>';
}
let was = '';
export function rippyHtml(ses, pulls, t) {
  const x = mood(ses, pulls, t), key = (ses ? ses.id : '') + x.m + x.h, hop = was && was !== key && (x.m === 'big' || x.m === 'paid');
  was = key;
  return '<div class="rippy' + (hop ? ' hop' : '') + '" data-m="' + x.m + '">' + rippySvg(x.m) + '<div class="say"><b>' + x.h + '</b><span>' + x.p + '</span></div></div>';
}
// A fixed line, for screens that are not about a rip. h and p are app text, never card names.
export function rippySay(m, h, p) { return '<div class="rippy" data-m="' + m + '">' + rippySvg(m) + '<div class="say"><b>' + h + '</b><span>' + p + '</span></div></div>'; }
