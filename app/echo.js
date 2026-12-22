// Echo: the rip scoreboard (sits in frame during a rip) and the Grade page. Big taps, sourced comps only.
// A running rip opens the scoreboard. With no rip, or at echo/#grade, it is the Grade page's turn.
import * as A from '../app.js';
import { clipNow, clipTime, pullTime, stamp, totals, validComp } from './math.js';
import { rippyHtml, rippySay } from './rippy.js';
import { NEED } from './export.js';
import { fmt } from '../kit/fmt.js';
import { demoBanner } from '../kit/backup.js';
import { registerSW } from '../kit/pwa.js';
import { mountSyncChip } from '../kit/account-ui.js';
import { barsHtml, basisText, emptyText, gradeModel, oldText, rippyLine, stampHtml } from './gradeview.js';

const store = A.store, view = document.getElementById('view');
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
const TIER = { base: 'Base', color: 'Color', hit: 'Hit' };
let chip = null, only = false, page = location.hash === '#grade' ? 'grade' : 'board';

function renderGrade(d) {
  const b = A.book(d), m = gradeModel(b, d.set, (d.grade || {}).pick, only), x = m.c;
  if (!x) {
    const e = emptyText(b, A.acct.state().signedIn);
    view.innerHTML = '<div class="center">' + rippySay('idle', e.h, e.p) + '<div><span class="pill" id="syncChip" hidden></span></div><button class="btn ghost" data-g="board">Scoreboard</button><button class="look-btn" id="lookBtn"></button></div>'; after(); return;
  }
  const size = x.card.length > 60 ? 26 : x.card.length > 34 ? 30 : 36;
  view.innerHTML = '<div class="gr"><div class="sb-top gr-top"><span class="gr-title">Grade it or skip it</span><span class="grow"></span><span>Card ' + (m.i + 1) + ' of ' + m.list.length + '</span><span class="pill" id="syncChip" hidden></span><button class="look-btn" id="lookBtn"></button></div>' +
    '<section class="gr-main"><div><h1 style="font-size:' + size + 'px">' + esc(x.card) + '</h1><div class="muted gr-set">' + esc(x.product) + '</div></div>' + stampHtml(x) + '<div><div class="gr-ask">A PSA 10 has to sell for</div><div class="gr-need">' + fmt.money(x.need) + '</div></div></section>' +
    '<div class="gr-side">' + rippyLine(x) + '<section class="gr-keep"><h2>What you keep after fees</h2>' + barsHtml(x) + '<div>' + oldText(x) + '<p class="muted gr-basis">' + basisText(x, b.psa) + '</p></div></section></div>' +
    '<nav class="gr-foot" aria-label="Cards"><button class="btn ghost" data-g="prev">Previous</button><button class="btn" data-g="next">Next card</button><button class="btn ghost" data-g="only"' + (m.look ? '' : ' disabled') + '>' + (only && m.look ? 'Show all ' + m.all.length : 'Only worth a look: ' + m.look) + '</button><button class="btn ghost" data-g="board">Scoreboard</button></nav></div>';
  after();
}
function render() {
  const d = store.get(), s = A.live(d);
  if (page === 'grade') { renderGrade(d); return; }
  if (!s) {
    view.innerHTML = '<div class="center">' + rippyHtml(null) + '<div><h1 style="font-size:2.6rem">No rip running</h1><p>Set one up on your phone and it shows up here.</p><span class="pill" id="syncChip" hidden></span></div><button class="btn" data-g="grade">Grade it or skip it</button><button class="look-btn" id="lookBtn"></button></div>';
    after(); return;
  }
  const t = totals(s, d.pulls), c = clipNow(s), w = t.cost > 0 ? Math.min(100, t.pulled / t.cost * 100) : 0;
  const mine = d.pulls.filter(function (p) { return p.ses === s.id && p.tier !== 'base'; }).sort(function (a, b) { return b.at - a.at; }).slice(0, 4);
  view.innerHTML = '<div class="sb"><div class="sb-top"><span class="grow">' + esc(s.product || s.episode) + '</span><span>Pack ' + s.pack + (s.packs ? ' of ' + s.packs : '') + '</span><span class="clock"><span class="dot' + (c ? ' on' : '') + '"></span><span id="clk">' + (c ? stamp(clipTime(c, Date.now())) : 'Off') + '</span></span><span class="pill" id="syncChip" hidden></span><button class="look-btn" id="lookBtn"></button></div>' +
    '<div class="sb-main"><div>Pulled so far</div><div class="huge" style="font-size:min(8rem,' + (46 / fmt.money(t.pulled).length).toFixed(2) + 'rem)">' + fmt.money(t.pulled) + '</div><div class="bar"><i style="width:' + w.toFixed(1) + '%"></i></div><div style="font-size:1.5rem">' + (t.cost == null ? 'No box cost set' : 'Paid ' + fmt.money(t.cost) + ' · ' + (t.diff >= 0 ? 'up ' : 'down ') + fmt.money(Math.abs(t.diff))) + '</div><div class="need" style="min-height:1.6em">' + (t.needComp ? fmt.plural(t.needComp, 'pull') + ' still to price' : '') + '</div></div>' +
    '<div class="sb-side">' + rippyHtml(s, d.pulls, t) + '<div class="sb-list">' + (mine.length ? mine.map(function (p) { return '<div class="line"><span class="t">' + (s.clips.length > 1 && p.clip ? '<small>Clip ' + p.clip + '</small>' : '') + stamp(pullTime(s, p)) + '</span><span>' + esc(p.card || TIER[p.tier]) + '</span><span class="v">' + (validComp(p.comp) ? fmt.money(p.comp.median) : '<span class="need">' + NEED + '</span>') + '</span></div>'; }).join('') : '<p class="muted">Tap a button the moment you see the card.</p>') + '</div></div>' +
    '<div class="sb-foot"><button class="btn" data-t="base">Base</button><button class="btn" data-t="color">Color</button><button class="btn" data-t="hit">Hit</button><button class="btn ghost" data-a="pack">Next pack</button><button class="btn ghost" data-a="undo">Undo</button><button class="btn ghost" data-a="cam">' + (c ? 'Stop clock' : 'Start clock') + '</button></div></div>';
  after();
}
function after() { CompLook.button(document.getElementById('lookBtn')); if (chip) chip(); }
view.addEventListener('click', function (e) {
  const b = e.target.closest('button'), s = A.live(); if (!b) return;
  if (b.dataset.g) {
    if (b.dataset.g === 'grade' || b.dataset.g === 'board') { page = b.dataset.g; try { history.replaceState(null, '', location.pathname + location.search + (page === 'grade' ? '#grade' : '')); } catch (x) {} render(); return; }
    if (b.dataset.g === 'only') { only = !only; render(); return; }
    const d = store.get(), m = gradeModel(A.book(d), d.set, (d.grade || {}).pick, only), k = m.list.length;
    if (k) A.pickGrade(m.list[(m.i + (b.dataset.g === 'next' ? 1 : k - 1)) % k].id);
    return;
  }
  if (!s) return;
  if (b.dataset.t) A.logPull(s, b.dataset.t);
  else if (b.dataset.a === 'pack') A.openPack(s.id, 1);
  else if (b.dataset.a === 'undo') A.undoPull(s.id);
  else if (b.dataset.a === 'cam') { if (clipNow(s)) A.stopClip(s.id); else A.startClip(s.id, 0); }
});
setInterval(function () { const k = document.getElementById('clk'), s = A.live(), c = s && clipNow(s); if (k && c) k.textContent = stamp(clipTime(c, Date.now())); }, 500);
demoBanner(store); registerSW('../sw.js', '../');
store.subscribe(render);
A.ready.then(function () {
  render(); chip = mountSyncChip('#syncChip', A.acct, A.sync, { store: store, hasData: A.hasUserData, demo: store.demo }); chip();
  A.sync.start();
  // While a rip is running or the Grade page is up, look for taps from the phone every 10 s instead of every 60.
  setInterval(function () { if (A.sync.enabled && (A.live() || page === 'grade') && A.acct.state().signedIn && document.visibilityState === 'visible') A.sync.run('live'); }, 10000);
});
