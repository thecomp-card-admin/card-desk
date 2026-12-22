// Echo scoreboard: sits in frame during a rip. Big taps, one running total, sourced comps only.
import * as A from '../app.js';
import { clipNow, clipTime, pullTime, stamp, totals, validComp } from './math.js';
import { rippyHtml } from './rippy.js';
import { NEED } from './export.js';
import { fmt } from '../kit/fmt.js';
import { demoBanner } from '../kit/backup.js';
import { registerSW } from '../kit/pwa.js';
import { mountSyncChip } from '../kit/account-ui.js';

const store = A.store, view = document.getElementById('view');
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
const TIER = { base: 'Base', color: 'Color', hit: 'Hit' };
let chip = null;

function render() {
  const d = store.get(), s = A.live(d);
  if (!s) {
    view.innerHTML = '<div class="center">' + rippyHtml(null) + '<div><h1 style="font-size:2.6rem">No rip running</h1><p>Set one up on your phone and it shows up here.</p><span class="pill" id="syncChip" hidden></span></div><button class="look-btn" id="lookBtn"></button></div>';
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
  const b = e.target.closest('button'), s = A.live(); if (!b || !s) return;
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
  // While a rip is running, look for names and comps from the phone every 10 s instead of every 60.
  setInterval(function () { if (A.sync.enabled && A.live() && A.acct.state().signedIn && document.visibilityState === 'visible') A.sync.run('live'); }, 10000);
});
