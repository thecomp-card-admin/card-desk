// Shared pieces of the Grade screens (phone tab and Echo page). Text and markup only, no storage.
import { STAMP, gradeList, counts, say } from './grade.js';
import { NEED } from './export.js';
import { fmt } from '../kit/fmt.js';
import { rippySay } from './rippy.js';

export function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
export function shortDate(d) { return new Date(d + 'T12:00').toLocaleDateString(fmt.locale, { month: 'short', day: 'numeric' }); }

// Everything a Grade screen needs, worked out once. pick: the card last tapped on any device.
export function gradeModel(book, set, pick, onlyLook) {
  const all = gradeList(book.comps, book.psa, set, fmt.day()), n = counts(all), look = all.length - n.skip;
  const list = onlyLook && look ? all.filter(function (x) { return x.call !== 'skip'; }) : all;
  let i = list.findIndex(function (x) { return x.id === pick; }); if (i < 0) i = 0;
  return { all: all, list: list, look: look, i: i, c: list[i] || null };
}
export function stampHtml(x) { return '<span class="stamp" data-call="' + x.call + '">' + STAMP[x.call] + '</span>'; }
export function rippyLine(x) { const s = say(x); return rippySay(x.call, s.h, s.p); }
export function barsHtml(x) {
  const top = Math.max(x.keepRaw, x.keep10 || 0, x.keep9 || 0, 0.01);
  return '<div class="keeps">' + [['Sell raw', x.keepRaw, 'raw'], ['PSA 10', x.keep10, 'ten'], ['PSA 9', x.keep9, 'nine']].map(function (b) {
    return '<div class="keep"><span>' + b[0] + '</span><span class="track"><i data-b="' + b[2] + '" style="width:' + (b[1] == null ? 0 : Math.max(0, b[1] / top * 100)).toFixed(1) + '%"></i></span><b' + (b[1] == null ? ' class="need">' + NEED : '>' + (b[1] < 0 ? '\u2212' : '') + fmt.money(Math.abs(b[1]))) + '</b></div>'; }).join('') + '</div>';
}
export function basisText(x, psa) {
  const t = x.ten, n = x.nine;
  const g = t && n && t.n === n.n ? 'PSA 10 and PSA 9: ' + t.n + ' sold each to ' + shortDate(t.asof)
    : t ? 'PSA 10: ' + t.n + ' sold to ' + shortDate(t.asof) + (n ? ', PSA 9: ' + n.n + ' sold' : ', PSA 9: no price')
    : x.checked ? 'PSA 10: none sold, checked ' + shortDate(x.checked) : 'PSA 10: not looked up';
  return 'Raw: ' + x.raw.n + ' sold to ' + shortDate(x.raw.asof) + '. ' + g + '. PSA ' + x.level + ' costs ' + fmt.money(x.fee) + ' (checked ' + shortDate(psa.asof) + '). Shipping to PSA is not counted.';
}
export function oldText(x) { return x.old ? '<p class="need oldp">The raw price is from ' + shortDate(x.raw.asof) + ', more than 30 days ago.</p>' : ''; }
export function emptyText(book, signedIn) {
  if (book.comps.length && !book.psa) return { h: 'No PSA fees yet', p: 'They arrive with the next weekly comps feed.' };
  return { h: 'No comps yet', p: signedIn ? 'They load by themselves once DeskHub sends the weekly feed.' : 'Sign in from Data and they load by themselves.' };
}
