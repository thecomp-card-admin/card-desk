// The Score tab's markup. No storage, nothing to type. Phone only.
import { scoreBoard, sayScore, WAITS } from './score.js';
import { esc, shortDate } from './gradeview.js';
import { fmt } from '../kit/fmt.js';
import { rippySay } from './rippy.js';

const whole = function (n) { return '$' + fmt.int(Math.abs(n)); };
function bars(x) {
  const top = Math.max(x.paid, x.worth, 0.01);
  return '<div class="keeps score">' + [['Paid', x.paid, 'paid'], ['Worth', x.worth, 'worth'], ['Keep', x.keep, 'keep']].map(function (b) {
    return '<div class="keep"><span>' + b[0] + '</span><span class="track"><i data-b="' + b[2] + '" style="width:' + Math.min(100, b[1] / top * 100).toFixed(1) + '%"></i></span><b>' + fmt.money(b[1]) + '</b></div>'; }).join('') + '</div>';
}
function basis(x) {
  const est = x.n - x.sold;
  return fmt.plural(x.n, 'card') + ' priced: ' + x.sold + ' from sales' + (est ? ', ' + est + ' estimated' : '') + '. Keep is what is left after eBay fees and postage. ' +
    (x.gone ? fmt.plural(x.gone, 'card has', 'cards have') + ' sold, so Keep is still an estimate.' : (x.all ? 'No card has sold yet.' : 'None of these has sold yet.'));
}
function newer(x) {
  if (!x.now) return '';
  const c = x.now.cards.slice().sort(function (a, b) { return Math.abs(b.now - b.was) - Math.abs(a.now - a.was); }), k = c[0];
  return '<p class="newer"><b>Newer sales:</b> ' + esc(k.card) + ' is at ' + fmt.money(k.now) + ', was ' + fmt.money(k.was) + ' (' + shortDate(k.asof) + ')' + (c.length > 1 ? ', plus ' + (c.length - 1) + ' more' : '') + '. That makes ' + (x.all ? 'them' : 'this box') + ' worth <b>' + fmt.money(x.now.worth) + '</b>, with ' + fmt.money(x.now.keep) + ' to keep.</p>';
}
export function scoreHtml(book, set, pick, signedIn) {
  const s = scoreBoard(book.boxes, set);
  if (!s.all) return rippySay('idle', 'No finished boxes yet', signedIn ? 'They load by themselves with the weekly feed.' : 'Sign in from Data and they load by themselves.');
  const x = s.done.find(function (b) { return b.id === pick; }) || s.all, say = sayScore(x);
  const row = function (b) {
    return '<button class="score-line" type="button" data-score="' + esc(b.id) + '" aria-pressed="' + (b === x) + '"' + (b.all ? ' data-all' : '') + '><span class="nm">' + (b.all ? 'All ' + fmt.plural(b.of, 'box', 'boxes') : esc(b.short)) + '<small class="' + ((b.now || b).diff >= 0 ? 'up' : 'down') + '">' + (b.diff >= 0 ? 'Up ' : 'Down ') + whole(b.diff) + (b.now ? ', now ' + (b.now.diff >= 0 ? 'up ' : 'down ') + whole(b.now.diff) : '') + '</small></span><span>' + whole(b.paid) + '</span><span>' + whole(b.worth) + '</span><span>' + whole(b.keep) + '</span></button>'; };
  return rippySay(say.m, say.h, say.p) +
    '<section class="card" id="scoreCard"><h1 class="gname">' + (x.all ? 'All ' + fmt.plural(x.of, 'finished box', 'finished boxes') : esc(x.product)) + '</h1>' + bars(x) +
    (x.best ? '<p style="margin:.7rem 0 0">Best card: <b>' + esc(x.best.card) + ', ' + fmt.money(x.best.median) + '</b></p>' : '') + newer(x) + '<p class="small muted" style="margin:.35rem 0 0">' + basis(x) + '</p></section>' +
    '<section class="glist"><div class="score-head"><span>Box</span><span>Paid</span><span>Worth</span><span>Keep</span></div>' + s.done.map(row).join('') + row(s.all) +
    (s.wait.length ? '<details class="score-wait"><summary><span><b>' + fmt.plural(s.wait.length, 'more rip') + ' not counted yet.</b>' + (s.hot ? ' One of them, ' + esc(s.hot.short) + ', already has a ' + whole(s.hot.best.median) + ' card.' : ' Tap to see why.') + '</span></summary><ul>' + s.wait.map(function (b) {
      return '<li>' + esc(b.product) + '<small>' + (WAITS[b.wait] || WAITS.cards) + '</small></li>'; }).join('') + '</ul></details>' : '') + '</section>' +
    '<p class="small on-bg">Board numbers from ' + fmt.date(book.gen.slice(0, 10) + 'T12:00') + '. Bulk lots are left out.</p>';
}
