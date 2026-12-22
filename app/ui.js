// Phone screens: Buy (Rip Math, Drops, Show Floor) · Rip · Pulls · Grade · Score · Data.
import * as A from '../app.js';
import { allIn, boxSim, chase, clipNow, clipTime, floorCheck, num, pullTime, stamp, totals, validComp } from './math.js';
import { findComps } from './feed.js';
import { pullsFile, validEpisode, NEED } from './export.js';
import { fmt } from '../kit/fmt.js';
import { mountBackup, demoBanner, toast } from '../kit/backup.js';
import { registerSW, wireInstall, wireOnline } from '../kit/pwa.js';
import { rippyHtml, rippySay } from './rippy.js';
import { barsHtml, basisText, emptyText, gradeModel, oldText, rippyLine, shortDate, stampHtml } from './gradeview.js';
import { scoreHtml } from './scoreview.js';
import { wireSwipe } from '../kit/swipe.js';
import { mountAccount, mountSyncChip } from '../kit/account-ui.js';

const store = A.store, $ = function (id) { return document.getElementById(id); };
const view = $('view');
const TABS = ['buy', 'rip', 'pulls', 'grade', 'score', 'data'];
let buyTab = 'math', paint = null, sheet = null, showSkips = false, scorePick = '';

export function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
const need = '<span class="need">' + NEED + '</span>';
function price(c) { return validComp(c) ? fmt.money(c.median) : need; }
function basis(c) { return validComp(c) ? fmt.date(c.asof + 'T12:00') + ' · ' + c.n + ' sold · ' + esc(c.source) : 'No dated comp on the Board'; }
function tierName(t) { return { base: 'Base', color: 'Color', hit: 'Hit' }[t] || t; }
function val(id) { const e = $(id); return e ? e.value.trim() : ''; }

// Comp picker: search the loaded Board comps. There is no way to type a price.
function compPicker(host, cur, onPick) {
  const d = A.book();
  host.innerHTML = '<label class="small">Board comp<input type="search" data-q placeholder="Player or card #" autocomplete="off"></label><div class="pick" data-r hidden></div><p class="small" data-c></p>';
  const q = host.querySelector('[data-q]'), r = host.querySelector('[data-r]'), c = host.querySelector('[data-c]');
  q.style.width = '100%';
  function show() { c.innerHTML = validComp(cur) ? '<b>' + esc(cur.card || 'Comp') + '</b> ' + price(cur) + '<br><span class="muted">' + basis(cur) + '</span> <button class="btn ghost" type="button" data-x>Clear</button>' : need + ' <span class="muted">' + (d.comps.length ? fmt.plural(d.comps.length, 'comp') + ' loaded' : 'No comps yet. Sign in from Data') + '</span>'; }
  q.addEventListener('input', function () {
    const hits = findComps(d.comps, q.value, 6);
    r.hidden = !q.value.trim();
    r.innerHTML = hits.length ? hits.map(function (x) { return '<button type="button" data-id="' + esc(x.id) + '"><span>' + esc(x.card) + '<small>' + basis(x) + '</small></span><b>' + fmt.money(x.median) + '</b></button>'; }).join('') : '<p class="small muted" style="padding:.5rem .75rem;margin:0">No Board comp for that.</p>';
  });
  host.addEventListener('click', function (e) {
    const b = e.target.closest('[data-id]');
    if (b) { cur = d.comps.find(function (x) { return x.id === b.dataset.id; }); q.value = ''; r.hidden = true; show(); onPick(cur); }
    else if (e.target.closest('[data-x]')) { cur = null; show(); onPick(null); }
  });
  show();
}

// ---------------------------------------------------------------- Buy
function vBuy() {
  view.innerHTML = '<div class="seg" role="group" aria-label="Buy tools">' + [['math', 'Rip Math'], ['drops', 'Drops'], ['floor', 'Show Floor']].map(function (x) {
    return '<button type="button" data-seg="' + x[0] + '" aria-pressed="' + (buyTab === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div><div id="sub" class="stack"></div>';
  view.querySelectorAll('[data-seg]').forEach(function (b) { b.addEventListener('click', function () { buyTab = b.dataset.seg; vBuy(); }); });
  ({ math: vMath, drops: vDrops, floor: vFloor })[buyTab]($('sub'));
}

function vMath(el, id) {
  const d = store.get();
  const b = Object.assign({ id: '', product: '', episode: '', price: '', ship: '', taxPct: d.set.taxPct || '', packs: '', target: '', odds: '', cards: 1, oddsUrl: '', comp: null, lines: [] }, id ? d.boxes.find(function (x) { return x.id === id; }) : {});
  el.innerHTML = '<section class="card"><h1>Rip it or buy the single?</h1><form id="mf"><div class="fields">' +
    '<label class="wide">Box<input id="mP" value="' + esc(b.product) + '" placeholder="Product name" required></label>' +
    '<label>Box price $<input id="mPr" inputmode="decimal" value="' + esc(b.price) + '" required></label>' +
    '<label>Shipping $<input id="mSh" inputmode="decimal" value="' + esc(b.ship) + '"></label>' +
    '<label>Sales tax %<input id="mTx" inputmode="decimal" value="' + esc(b.taxPct) + '"></label>' +
    '<label>Packs in the box<input id="mPk" inputmode="numeric" value="' + esc(b.packs) + '" required></label>' +
    '<label class="wide">Card you want<input id="mT" value="' + esc(b.target) + '" placeholder="Card or insert"></label>' +
    '<label>Odds: 1 in how many packs<input id="mO" inputmode="decimal" value="' + esc(b.odds) + '" required></label>' +
    '<label>Cards sharing those odds<input id="mC" inputmode="numeric" value="' + esc(b.cards) + '"></label>' +
    '<label class="wide">Where the odds are published (link)<input id="mU" type="url" value="' + esc(b.oddsUrl) + '" placeholder="https://"></label>' +
    '<label class="wide">Episode id (optional)<input id="mE" value="' + esc(b.episode) + '" placeholder="Folder name of the video"></label>' +
    '</div><div id="mComp" style="margin:.75rem 0"></div><button class="btn" type="submit">Work it out</button></form></section>' +
    '<section class="card" id="mOut" hidden></section>' +
    (d.boxes.length ? '<section class="card"><h2>Saved boxes</h2>' + d.boxes.slice().reverse().map(function (x) {
      return '<button class="line" type="button" data-box="' + x.id + '"><span class="t">' + (x.out ? x.out.boxes + ' box' : '--') + '</span><span>' + esc(x.product) + '<small>' + esc(x.target || 'No card named') + '</small></span><span class="v">' + (x.out ? fmt.money(x.out.spend) : '') + '</span></button>'; }).join('') + '</section>' : '');
  let comp = b.comp;
  compPicker($('mComp'), comp, function (c) { comp = c; });
  function read() {
    const x = { id: b.id || A.uid('b'), product: val('mP'), episode: val('mE'), price: num(val('mPr')), ship: num(val('mSh')) || 0, taxPct: num(val('mTx')) || 0, packs: num(val('mPk')), target: val('mT'), odds: num(val('mO')), cards: num(val('mC')) || 1, oddsUrl: val('mU'), comp: comp ? { id: comp.id, card: comp.card, median: comp.median, n: comp.n, asof: comp.asof, source: comp.source } : null, made: b.made || Date.now() };
    x.cost = allIn(x); x.oddsSourced = /^https:\/\/\S+\.\S+/.test(x.oddsUrl); x.out = chase(x);
    return x;
  }
  function out(x) {
    const o = $('mOut'), r = x.out;
    if (!r) { o.hidden = false; o.innerHTML = '<p>Check the numbers: price, packs, and odds of 1 or more.</p>'; return; }
    let seed = 7;
    function run() { const s = boxSim({ packs: x.packs, cost: x.cost, boxes: 100, seed: seed, lines: [{ odds: r.oneIn, comp: x.comp }] }); return 'You would find it in ' + s.found + ' of 100 boxes and spend ' + fmt.money(s.spent) + '. Only this card is counted, so other hits would soften the loss.'; }
    o.hidden = false;
    o.innerHTML = '<h2>To pull one, on average</h2><div class="big">' + fmt.money(r.spend) + '</div>' +
      '<p>' + fmt.num(r.boxes, r.boxes < 10 ? 1 : 0) + ' boxes at ' + fmt.money(x.cost) + ' each, all in.</p>' +
      '<dl class="kv"><dt>Buying the single</dt><dd>' + price(x.comp) + '</dd>' +
      (r.times ? '<dt>Chasing costs</dt><dd>' + fmt.num(r.times, 1) + ' times the single</dd>' : '') +
      '<dt>Chance in one box</dt><dd>' + fmt.pct(r.chancePerBox, r.chancePerBox < 0.01 ? 2 : 1) + '</dd>' +
      '<dt>Boxes for a coin-flip chance</dt><dd>' + fmt.int(r.boxesForHalf) + '</dd></dl>' +
      '<p class="small muted">' + basis(x.comp) + '. ' + (x.oddsSourced ? 'Odds: <a href="' + esc(x.oddsUrl) + '" rel="noopener">published here</a>.' : '<span class="need">Odds have no source link, so keep this off camera.</span>') + '</p>' +
      '<h3>100 boxes, simulated</h3><p id="mSim">' + run() + '</p>' +
      '<div class="row wrap gap"><button class="btn ghost" type="button" id="mAgain">Rip 100 more</button><button class="btn ghost danger" type="button" id="mDel">Delete</button></div>';
    $('mAgain').addEventListener('click', function () { seed += 1; $('mSim').textContent = run(); });
    $('mDel').addEventListener('click', function () { A.remove('boxes', x.id); vBuy(); });
  }
  $('mf').addEventListener('submit', function (e) {
    e.preventDefault();
    const x = read();
    if (x.episode && !validEpisode(x.episode)) { toast('Episode id: letters, numbers, spaces, - and _ only', true); return; }
    b.id = x.id; b.made = x.made;
    if (x.out) A.put('boxes', x);
    out(x); $('mOut').scrollIntoView({ block: 'start', behavior: 'smooth' });
  });
  el.querySelectorAll('[data-box]').forEach(function (n) { n.addEventListener('click', function () { vMath(el, n.dataset.box); window.scrollTo(0, 0); }); });
  if (id) out(b);
}

function vDrops(el) {
  const d = A.book(), today = fmt.day();
  const up = d.drops.filter(function (x) { return x.date >= today; }).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.product < b.product ? -1 : 1; });
  el.innerHTML = '<section class="card"><h1>Coming out</h1>' + (up.length ? up.map(function (x) {
    const n = fmt.daysBetween(today, x.date);
    return '<div class="line" style="cursor:default"><span class="t">' + (n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n + ' days') + '</span><span>' + esc(x.product) + '<small>' + fmt.date(x.date + 'T12:00') + '</small></span><span class="v">' + esc({ rip: 'Rip', flip: 'Flip', watch: 'Watch', skip: 'Skip' }[x.call] || x.call) + '</span></div>'; }).join('')
    : '<p class="muted">No release dates yet. They come with the weekly feed.</p>') +
    (d.gen ? '<p class="small muted">Feed from ' + fmt.date(d.gen.slice(0, 10) + 'T12:00') + '. Dates move, so check before you buy.</p>' : '') + '</section>';
}

function vFloor(el) {
  const d = store.get(), spent = d.buys.reduce(function (s, x) { return s + (num(x.paid) || 0); }, 0), left = (num(d.set.cash) || 0) - spent;
  el.innerHTML = '<section class="card"><h1>Cash left</h1><div class="big">' + fmt.money(left) + '</div><p class="muted">' + fmt.money(spent) + ' spent on ' + fmt.plural(d.buys.length, 'card') + '</p>' +
    '<form class="row gap wrap" id="cf"><label class="small">Cash you brought $ <input id="cC" inputmode="decimal" value="' + esc(d.set.cash || '') + '" style="width:7rem"></label><button class="btn ghost">Set</button></form></section>' +
    '<section class="card"><h2>Check a price</h2><form id="ff"><div class="fields"><label class="wide">Card<input id="fC" placeholder="Card you are looking at"></label><label>Asking $<input id="fA" inputmode="decimal" required></label></div><div id="fComp" style="margin:.75rem 0"></div><div id="fOut"></div><div class="row wrap gap"><button class="btn" type="submit">Check it</button><button class="btn ghost" type="button" id="fBuy">I bought it</button></div></form></section>' +
    (d.buys.length ? '<section class="card"><h2>Bought</h2>' + d.buys.slice().reverse().map(function (x) { return '<div class="line" style="cursor:default"><button class="btn ghost" type="button" data-un="' + x.id + '" aria-label="Remove ' + esc(x.card || 'card') + '">Undo</button><span>' + esc(x.card || 'Card') + '<small>Comp ' + (validComp(x.comp) ? fmt.money(x.comp.median) : NEED) + '</small></span><span class="v">' + fmt.money(x.paid) + '</span></div>'; }).join('') + '</section>' : '');
  let comp = null;
  compPicker($('fComp'), null, function (c) { comp = c; if (c && !val('fC')) $('fC').value = c.card; });
  $('cf').addEventListener('submit', function (e) { e.preventDefault(); A.saveSet({ cash: num(val('cC')) || 0 }); vBuy(); });
  $('ff').addEventListener('submit', function (e) {
    e.preventDefault();
    const r = floorCheck({ ask: val('fA'), comp: comp, feePct: d.set.feePct, ship: d.set.ship, marginPct: d.set.marginPct });
    $('fOut').innerHTML = r ? '<p class="verdict">' + { buy: 'Good price', fair: 'Fine to keep, no room to resell', over: 'Over the comp' }[r.verdict] + '</p><dl class="kv"><dt>Comp</dt><dd>' + fmt.money(r.median) + '</dd><dt>Asking</dt><dd>' + fmt.pct(r.pctOfComp) + ' of comp</dd><dt>Offer up to</dt><dd>' + fmt.money(r.maxPay) + '</dd><dt>If you resold it</dt><dd>' + fmt.signed(r.profit, 2) + '</dd></dl><p class="small muted">' + basis(comp) + '. Resale is after ' + fmt.num(d.set.feePct, 2) + '% fees and ' + fmt.money(d.set.ship) + ' to ship.</p>'
      : '<p>' + need + ' No verdict without a Board comp.</p>';
  });
  $('fBuy').addEventListener('click', function () {
    const paid = num(val('fA')); if (paid == null) { toast('Type what you paid', true); return; }
    A.put('buys', { id: A.uid('y'), card: val('fC'), paid: paid, comp: comp ? { id: comp.id, median: comp.median, n: comp.n, asof: comp.asof, source: comp.source } : null, at: Date.now() }); vBuy();
  });
  el.querySelectorAll('[data-un]').forEach(function (b) { b.addEventListener('click', function () { A.remove('buys', b.dataset.un); vBuy(); }); });
}

// ---------------------------------------------------------------- Rip
function vRip() {
  const d = store.get(), s = A.live(d);
  if (!s) {
    const open = d.sessions.filter(function (x) { return !x.done; });
    view.innerHTML = rippyHtml(null) + '<section class="card"><h1>Start a rip</h1><form id="rf"><div class="fields">' +
      '<label class="wide">Episode id<input id="rE" placeholder="Folder name of the video" required></label><label class="wide">Product<input id="rP" placeholder="What you are opening"></label>' +
      '<label>All-in cost $<input id="rC" inputmode="decimal"></label><label>Packs<input id="rN" inputmode="numeric"></label></div><p class="small muted">The episode id is where the pull list lands for the edit, so use the video folder name exactly.</p><button class="btn" type="submit">Set up the rip</button></form></section>' +
      (open.length ? '<section class="card"><h2>Pick up where you left off</h2>' + open.map(function (x) { return '<button class="line" type="button" data-go="' + x.id + '"><span class="t">' + x.pack + ' pk</span><span>' + esc(x.product || x.episode) + '<small>' + esc(x.episode) + '</small></span><span class="v">Open</span></button>'; }).join('') + '</section>' : '');
    $('rf').addEventListener('submit', function (e) {
      e.preventDefault();
      if (!validEpisode(val('rE'))) { toast('Episode id: letters, numbers, spaces, - and _ only', true); return; }
      A.newSession({ episode: val('rE'), product: val('rP'), cost: val('rC'), packs: val('rN') }); vRip();
    });
    view.querySelectorAll('[data-go]').forEach(function (b) { b.addEventListener('click', function () { A.saveSet({ live: b.dataset.go }); vRip(); }); });
    return;
  }
  const t = totals(s, d.pulls), c = clipNow(s), mine = d.pulls.filter(function (p) { return p.ses === s.id; }).sort(function (a, b) { return b.at - a.at; });
  view.innerHTML = rippyHtml(s, d.pulls, t) +
    '<section class="card"><div class="row between gap"><span><span class="dot' + (c ? ' on' : '') + '"></span>' + (c ? 'Clip ' + c.n : 'Clock is stopped') + '<br><span class="clock" id="clk" style="font-size:1.4rem">' + (c ? stamp(clipTime(c, Date.now())) : '--:--') + '</span></span><button class="btn' + (c ? ' ghost' : '') + '" id="cam">' + (c ? 'Stop the clock' : 'Start the clock') + '</button></div>' +
    (c ? '' : '<p class="small muted" style="margin:.5rem 0 0">Tap it the moment you hit record, and again when you stop, so pull times match the footage.</p>') + '</section>' +
    '<section class="card"><p class="muted" style="margin:0">Pulled so far</p><div class="big">' + fmt.money(t.pulled) + '</div>' + costLine(t) +
    '<div class="row between gap" style="margin-top:.6rem"><button class="btn ghost" id="pkM" aria-label="One pack back">−</button><span>Pack <b>' + s.pack + '</b>' + (s.packs ? ' of ' + s.packs : '') + '</span><button class="btn ghost" id="pkP" aria-label="Next pack">+</button></div></section>' +
    '<div class="tiers"><button class="btn" data-t="base">Base</button><button class="btn" data-t="color">Color</button><button class="btn" data-t="hit">Hit</button></div>' +
    '<section class="card"><div class="row between"><h2 style="margin:0">' + esc(s.product || s.episode) + '</h2><button class="btn ghost" id="undo"' + (mine.length ? '' : ' disabled') + '>Undo last</button></div>' +
    (mine.length ? mine.slice(0, 6).map(function (p) { return pullLine(s, p); }).join('') : '<p class="muted">Tap a button the moment you see the card.</p>') + '</section>' +
    '<button class="btn ghost" id="end">Finish this rip</button>';
  $('cam').addEventListener('click', function () { if (clipNow(A.live())) A.stopClip(s.id); else A.startClip(s.id, 0); vRip(); });
  $('pkM').addEventListener('click', function () { A.openPack(s.id, -1); vRip(); });
  $('pkP').addEventListener('click', function () { A.openPack(s.id, 1); vRip(); });
  view.querySelectorAll('[data-t]').forEach(function (b) { b.addEventListener('click', function () { const p = A.logPull(A.live(), b.dataset.t); vRip(); if (b.dataset.t !== 'base') toast(tierName(b.dataset.t) + ' at ' + stamp(pullTime(A.live(), p)) + '. Name it any time.'); }); });
  $('undo').addEventListener('click', function () { A.undoPull(s.id); vRip(); });
  $('end').addEventListener('click', function () { if (confirm('Finish this rip? You can still name cards and add comps in Pulls.')) { A.endSession(s.id); location.hash = 'pulls'; } });
  wireLines();
  paint = function () { const k = $('clk'), n = clipNow(s); if (k && n) k.textContent = stamp(clipTime(n, Date.now())); };
}
function costLine(t) {
  if (t.cost == null) return '<p class="small muted">No box cost set. Add it in Pulls.</p>';
  const w = t.cost > 0 ? Math.min(100, t.pulled / t.cost * 100) : 100;
  return '<div class="bar" style="margin:.5rem 0"><i style="width:' + w.toFixed(1) + '%"></i></div><p style="margin:0">Paid ' + fmt.money(t.cost) + ' · ' + (t.diff >= 0 ? 'up ' : 'down ') + fmt.money(Math.abs(t.diff)) + '</p>' + (t.needComp ? '<p class="small need" style="margin:.25rem 0 0">' + fmt.plural(t.needComp, 'pull') + ' still need' + (t.needComp === 1 ? 's' : '') + ' a comp</p>' : '');
}
function pullLine(s, p) {
  return '<button class="line" type="button" data-pull="' + p.id + '"><span class="t">' + stamp(pullTime(s, p)) + '</span><span>' + esc(p.card || tierName(p.tier) + (p.tier === 'base' ? '' : ', no name yet')) + (p.serial ? ' ' + esc(p.serial) : '') + '<small>' + tierName(p.tier) + (p.clip ? ' · clip ' + p.clip : ' · clock was off') + '</small></span><span class="v">' + (p.tier === 'base' && !validComp(p.comp) ? '' : price(p.comp)) + '</span></button>';
}
function wireLines() { view.querySelectorAll('[data-pull]').forEach(function (b) { b.addEventListener('click', function () { openPull(b.dataset.pull); }); }); }

function openPull(id) {
  const d = store.get(), p = d.pulls.find(function (x) { return x.id === id; }); if (!p) return;
  const s = d.sessions.find(function (x) { return x.id === p.ses; });
  let comp = p.comp ? Object.assign({ card: p.card }, p.comp) : null, tier = p.tier, nudge = p.nudge || 0;
  sheet = document.createElement('div'); sheet.className = 'sheet'; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-label', 'Edit pull'); sheet.setAttribute('data-noswipe', '');
  sheet.innerHTML = '<form class="card stack"><div class="row between"><h2 style="margin:0">Pull at <span data-ts></span></h2><button class="btn ghost" type="button" data-close>Close</button></div>' +
    '<div class="row wrap gap"><button class="btn ghost" type="button" data-n="-5">5 s earlier</button><button class="btn ghost" type="button" data-n="5">5 s later</button></div>' +
    '<div class="seg" role="group" aria-label="Kind of card" style="margin:0">' + ['base', 'color', 'hit'].map(function (x) { return '<button type="button" data-tier="' + x + '" aria-pressed="' + (x === tier) + '">' + tierName(x) + '</button>'; }).join('') + '</div>' +
    '<div class="fields"><label class="wide">Card<input data-k="card" value="' + esc(p.card) + '"></label><label>Serial<input data-k="serial" value="' + esc(p.serial) + '" placeholder="12/99"></label><label>Note<input data-k="note" value="' + esc(p.note) + '"></label></div><div data-comp></div>' +
    '<div class="row wrap gap"><button class="btn" type="submit">Save</button><button class="btn ghost danger" type="button" data-del>Delete</button></div></form>';
  document.body.appendChild(sheet);
  const q = function (x) { return sheet.querySelector(x); };
  function ts() { q('[data-ts]').textContent = stamp(pullTime(s, Object.assign({}, p, { nudge: nudge }))); } ts();
  compPicker(q('[data-comp]'), comp, function (c) { comp = c; if (c && !q('[data-k=card]').value) q('[data-k=card]').value = c.card; });
  function close() { sheet.remove(); sheet = null; route(); }
  sheet.addEventListener('click', function (e) {
    const n = e.target.closest('[data-n]'), t = e.target.closest('[data-tier]');
    if (n) { nudge += Number(n.dataset.n); ts(); }
    else if (t) { tier = t.dataset.tier; sheet.querySelectorAll('[data-tier]').forEach(function (b) { b.setAttribute('aria-pressed', String(b === t)); }); }
    else if (e.target.closest('[data-del]')) { A.remove('pulls', id); close(); }
    else if (e.target === sheet || e.target.closest('[data-close]')) close();
  });
  q('form').addEventListener('submit', function (e) {
    e.preventDefault();
    A.editPull(id, { card: q('[data-k=card]').value.trim(), serial: q('[data-k=serial]').value.trim(), note: q('[data-k=note]').value.trim(), tier: tier, nudge: nudge });
    A.setComp(id, comp); close();
  });
}

// ---------------------------------------------------------------- Pulls
function vPulls() {
  const d = store.get(), all = d.sessions.slice().sort(function (a, b) { return b.made - a.made; });
  if (!all.length) { view.innerHTML = '<section class="card"><h1>No rips yet</h1><p class="muted">Start one in Rip. Every card you tap lands here with its place in the video.</p></section>'; return; }
  view.innerHTML = all.map(function (s) {
    const t = totals(s, d.pulls), mine = d.pulls.filter(function (p) { return p.ses === s.id; }).sort(function (a, b) { return a.at - b.at; });
    return '<section class="card"><div class="row between gap"><h2 style="margin:0">' + esc(s.product || s.episode) + '</h2><b>' + fmt.money(t.pulled) + '</b></div><p class="small muted">' + esc(s.episode) + ' · ' + fmt.plural(t.count, 'pull') + (s.done ? '' : ' · still open') + '</p>' + costLine(t) +
      mine.filter(function (p) { return p.tier !== 'base'; }).map(function (p) { return pullLine(s, p); }).join('') +
      (mine.some(function (p) { return p.tier === 'base'; }) ? '<p class="small muted">Plus ' + mine.filter(function (p) { return p.tier === 'base'; }).length + ' base</p>' : '') +
      '<details><summary class="small" style="min-height:44px;display:flex;align-items:center">Fix cost, episode or clip times</summary><form data-ses="' + s.id + '"><div class="fields"><label>Episode id<input data-k="episode" value="' + esc(s.episode) + '"></label><label>All-in cost $<input data-k="cost" inputmode="decimal" value="' + esc(s.cost == null ? '' : s.cost) + '"></label>' +
      s.clips.map(function (c) { return '<label>Clip ' + c.n + ' had already run (s)<input data-clip="' + c.n + '" inputmode="numeric" value="' + (c.off || 0) + '"></label>'; }).join('') + '</div><div class="row wrap gap" style="margin-top:.6rem"><button class="btn">Save</button>' +
      (s.done ? '<button class="btn ghost" type="button" data-reopen="' + s.id + '">Reopen</button>' : '') + '<button class="btn ghost" type="button" data-exp="' + s.id + '"' + (store.demo ? ' disabled' : '') + '>Download pull list</button><button class="btn ghost danger" type="button" data-rm="' + s.id + '">Delete rip</button></div>' + (store.demo ? '<p class="small muted">Demo data never leaves the app.</p>' : '') + '</form></details></section>';
  }).join('');
  wireLines();
  view.querySelectorAll('form[data-ses]').forEach(function (f) { f.addEventListener('submit', function (e) {
    e.preventDefault(); const id = f.dataset.ses, ep = f.querySelector('[data-k=episode]').value.trim();
    if (!validEpisode(ep)) { toast('Episode id: letters, numbers, spaces, - and _ only', true); return; }
    f.querySelectorAll('[data-clip]').forEach(function (i) { A.setClipOffset(id, Number(i.dataset.clip), i.value); });
    const s = store.get().sessions.find(function (x) { return x.id === id; });
    A.put('sessions', Object.assign({}, s, { episode: ep, cost: num(f.querySelector('[data-k=cost]').value) })); vPulls(); toast('Saved');
  }); });
  view.querySelectorAll('[data-reopen]').forEach(function (b) { b.addEventListener('click', function () { const s = store.get().sessions.find(function (x) { return x.id === b.dataset.reopen; }); A.put('sessions', Object.assign({}, s, { done: false })); A.saveSet({ live: s.id }); location.hash = 'rip'; }); });
  view.querySelectorAll('[data-rm]').forEach(function (b) { b.addEventListener('click', function () { if (confirm('Delete this rip and all its pulls?')) { A.remove('sessions', b.dataset.rm); vPulls(); } }); });
  view.querySelectorAll('[data-exp]').forEach(function (b) { b.addEventListener('click', function () {
    if (store.demo) return;
    const x = store.get(), s = x.sessions.find(function (y) { return y.id === b.dataset.exp; });
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(pullsFile(s.episode, x.sessions, x.pulls), null, 2)], { type: 'application/json' })); a.download = 'pulls.json'; document.body.appendChild(a); a.click(); a.remove();
  }); });
}

// ---------------------------------------------------------------- Grade
function vGrade() {
  const d = store.get(), b = A.book(d), m = gradeModel(b, d.set, (d.grade || {}).pick), x = m.c;
  if (!x) { const e = emptyText(b, A.acct.state().signedIn); view.innerHTML = rippySay('idle', e.h, e.p); return; }
  const more = m.all.length - m.look, open = showSkips || x.call === 'skip' || !m.look;
  const row = function (r) {
    return '<button class="grow-line" type="button" data-grade="' + esc(r.id) + '" aria-pressed="' + (r.id === x.id) + '">' + stampHtml(r) + '<span class="nm">' + esc(r.card) + '</span><span class="v">' + fmt.money(r.need) + '<small>raw ' + fmt.money(r.raw.median) + '</small></span></button>'; };
  view.innerHTML = rippyLine(x) +
    '<section class="card" id="gradeCard"><div class="row between gap"><div style="min-width:0"><h1 class="gname">' + esc(x.card) + '</h1>' + (x.product ? '<p class="small muted" style="margin:0">' + esc(x.product) + '</p>' : '') + '</div>' + stampHtml(x) + '</div>' +
    '<h2 class="ksub">What you keep after fees</h2>' + barsHtml(x) +
    '<p style="margin:.75rem 0 0">A PSA 10 has to sell for <b>' + fmt.money(x.need) + '</b> to beat selling it raw.' + (x.ten ? ' They sell for ' + fmt.money(x.ten.median) + '.' : '') + '</p>' + oldText(x) +
    '<p class="small muted" style="margin:.5rem 0 0">' + basisText(x, b.psa) + '</p></section>' +
    '<section class="glist"><h2><span>' + (m.look ? m.look + ' of ' + m.all.length + ' cards ' + (m.look === 1 ? 'is' : 'are') + ' worth a look' : 'None of ' + m.all.length + ' cards is worth grading') + '</span><small>PSA 10 needs</small></h2>' +
    m.all.filter(function (r) { return open || r.call !== 'skip'; }).map(row).join('') +
    (more && !open ? '<button class="gmore" type="button" id="gMore">See ' + more + ' more, all SKIP</button>' : '') + '</section>' +
    '<p class="small on-bg">Comps from ' + fmt.date(b.gen.slice(0, 10) + 'T12:00') + '. A card with no dated comp is not listed.</p>';
  view.querySelectorAll('[data-grade]').forEach(function (n) { n.addEventListener('click', function () { A.pickGrade(n.dataset.grade); vGrade(); window.scrollTo(0, 0); }); });
  if ($('gMore')) $('gMore').addEventListener('click', function () { showSkips = true; vGrade(); });
}

// ---------------------------------------------------------------- Score
function vScore() {
  const d = store.get();
  view.innerHTML = scoreHtml(A.book(d), d.set, scorePick, A.acct.state().signedIn);
  view.querySelectorAll('[data-score]').forEach(function (n) { n.addEventListener('click', function () { scorePick = n.dataset.score; vScore(); window.scrollTo(0, 0); }); });
}

// ---------------------------------------------------------------- Data
function vData() {
  const d = store.get(), b = A.book(d), auto = !!(d.auto && b === d.auto);
  view.innerHTML = '<section class="card"><h1>Comps feed</h1><p>' + (b.comps.length ? '<b>' + fmt.plural(b.comps.length, 'comp') + '</b> from ' + fmt.date(b.gen.slice(0, 10) + 'T12:00') + '. ' + (auto ? 'It updates by itself every week.' : 'Loaded by hand.') : 'No comps yet. Every price will read ' + NEED + '. Sign in below and the weekly feed loads by itself.') + '</p>' +
    (b.psa ? '<p class="small muted">PSA fees checked ' + shortDate(b.psa.asof) + '.</p>' : '') +
    '<details><summary class="small" style="min-height:44px;display:flex;align-items:center">Load a feed file by hand</summary><label class="btn ghost">Choose file<input type="file" id="feed" accept="application/json,.json" hidden></label></details><p class="small muted">Prices only come in this way. There is nowhere to type one.</p></section>' +
    '<section class="card"><h2>Your numbers</h2><form id="sf"><div class="fields"><label>Selling fees %<input id="sF" inputmode="decimal" value="' + esc(d.set.feePct) + '"></label><label>Shipping a card $<input id="sS" inputmode="decimal" value="' + esc(d.set.ship) + '"></label><label>Your sales tax %<input id="sT" inputmode="decimal" value="' + esc(d.set.taxPct || '') + '"></label><label>Room to resell %<input id="sM" inputmode="decimal" value="' + esc(d.set.marginPct) + '"></label></div><button class="btn" style="margin-top:.75rem">Save</button></form></section>' +
    '<section class="card"><h2>Light or dark</h2><div id="look"></div><p class="small muted" style="margin:.5rem 0 0">Auto follows this device. On the Echo it also goes dark from 9 PM to 6 AM.</p></section><section class="card"><h2>Account and sync</h2><div id="account"></div></section><section class="card"><h2>Backup</h2><div id="backup"></div></section>' +
    '<section class="card"><p class="small"><a href="echo/">Open the Echo scoreboard</a> · <a href="?demo=1">Demo data</a> · <a href="./">Real data</a></p></section>';
  $('feed').addEventListener('change', function (e) {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    f.text().then(function (t) { const r = A.loadFeed(t); toast(r.ok ? fmt.plural(r.comps.length, 'comp') + ' loaded' + (r.bad ? ', ' + r.bad + ' skipped with no source' : '') : r.error, !r.ok); if (r.ok) vData(); });
  });
  $('sf').addEventListener('submit', function (e) { e.preventDefault(); A.saveSet({ feePct: Math.min(99, Math.max(0, num(val('sF')) || 0)), ship: num(val('sS')) || 0, taxPct: num(val('sT')) || 0, marginPct: Math.min(100, Math.max(0, num(val('sM')) || 0)) }); toast('Saved'); });
  CompLook.mount($('look'));
  mountAccount($('account'), A.acct, A.sync, { store: store, hasData: A.hasUserData, demo: store.demo });
  mountBackup($('backup'), store, { onImport: vData });
}

function route() {
  let t = location.hash.replace('#', ''); if (TABS.indexOf(t) < 0) t = A.live() ? 'rip' : 'buy';
  document.querySelectorAll('nav.tabs a').forEach(function (a) { if (a.getAttribute('href') === '#' + t) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  paint = null;
  $('foot').textContent = t === 'score' ? 'Score uses the Board\u2019s own totals, estimates included.' : 'Prices are dated sold comps only. No comp, no number.';
  ({ buy: vBuy, rip: vRip, pulls: vPulls, grade: vGrade, score: vScore, data: vData })[t]();
}
window.addEventListener('hashchange', function () { route(); window.scrollTo(0, 0); });
setInterval(function () { if (paint) paint(); }, 500);

demoBanner(store); wireInstall($('install')); wireOnline($('net')); registerSW('sw.js');
wireSwipe({ ignore: '.sheet, .tiers' });
function redraw() { const f = document.activeElement; if (sheet || (f && /INPUT|SELECT|TEXTAREA/.test(f.tagName))) return; route(); }
A.ready.then(function () {
  route(); mountSyncChip($('syncChip'), A.acct, A.sync, { store: store, hasData: A.hasUserData, demo: store.demo });
  let last = 0;
  A.sync.on(function (s) {   // redraw after records arrive, but never over a form being typed in or an open sheet
    if (s.state !== 'ok' || !s.changed || s.lastSyncAt === last) return; last = s.lastSyncAt;
    redraw();
  });
  A.onFeed(redraw);
  A.sync.start();
});
