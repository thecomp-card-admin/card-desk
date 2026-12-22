// Card Desk: storage, sync and actions. Screens live in index.html and echo/index.html.
import { createStore } from './kit/store.js';
import { createAccount } from './kit/account.js';
import { createSync } from './kit/sync.js';
import { SUPABASE } from './config.js';
import { clipNow, clipTime, num, validComp } from './app/math.js';
import { joinFeed, readFeed } from './app/feed.js';

export const APP_VER = '0.4.0';
export function defaults() {
  return {
    // feePct: eBay's share of a sale. taxPct: your own sales tax (blank until you set it). marginPct: room you want on a show buy.
    set: { feePct: 13.25, ship: 1.36, taxPct: 0, marginPct: 20, cash: 0, live: '' },
    feed: { gen: '' }, grade: { pick: '' }, auto: null, sessions: [], pulls: [], boxes: [], drops: [], buys: [], comps: []
  };
}
export const store = createStore({ app: 'card-desk', schema: 1, defaults: defaults(), migrate: {}, demoSeedUrl: new URL('./demo/seed.json', import.meta.url).href });

const LISTS = { ses: 'sessions', pull: 'pulls', box: 'boxes', drop: 'drops', buy: 'buys', comp: 'comps' };
export function toRecords(d) {
  const out = [{ store: 'set', id: 'main', data: d.set }, { store: 'set', id: 'feed', data: d.feed }, { store: 'set', id: 'grade', data: d.grade || { pick: '' } }];
  Object.keys(LISTS).forEach(function (s) { (d[LISTS[s]] || []).forEach(function (r) { if (r && r.id) out.push({ store: s, id: String(r.id), data: r }); }); });
  return out;
}
export function applyRecord(d, s, id, v) {
  if (s === 'set') { if (v && id === 'main') d.set = Object.assign(defaults().set, v); else if (v && id === 'feed') d.feed = v; else if (v && id === 'grade') d.grade = { pick: String(v.pick || '') }; return; }
  const k = LISTS[s]; if (!k) return;
  const i = d[k].findIndex(function (r) { return String(r.id) === id; });
  if (v == null) { if (i >= 0) d[k].splice(i, 1); }
  else if (i >= 0) d[k][i] = v; else d[k].push(v);
}
export const acct = createAccount(SUPABASE);
export const sync = createSync({ acct: acct, store: store, app: 'card-desk', appVer: APP_VER, toRecords: toRecords, apply: applyRecord, empty: defaults });
export function hasUserData() { const d = store.get(); return d.sessions.length + d.pulls.length + d.boxes.length + d.buys.length > 0; }

export function uid(p) { return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function edit(list, id, fn) { store.update(function (d) { const r = d[list].find(function (x) { return x.id === id; }); if (r) fn(r, d); }); }
export function saveSet(p) { store.update(function (d) { Object.assign(d.set, p); }); }
export function remove(list, id) { store.update(function (d) { d[list] = d[list].filter(function (x) { return x.id !== id; }); if (list === 'sessions') { d.pulls = d.pulls.filter(function (p) { return p.ses !== id; }); if (d.set.live === id) d.set.live = ''; } }); }
export function put(list, r) { store.update(function (d) { const i = d[list].findIndex(function (x) { return x.id === r.id; }); if (i >= 0) d[list][i] = r; else d[list].push(r); }); return r; }

// ---- Rip sessions
export function newSession(o) {
  const s = { id: uid('s'), episode: o.episode, product: o.product || '', cost: num(o.cost), packs: num(o.packs), pack: 0, clips: [], made: Date.now(), done: false };
  store.update(function (d) { d.sessions.push(s); d.set.live = s.id; });
  return s;
}
export function live(d) { d = d || store.get(); return d.sessions.find(function (s) { return s.id === d.set.live && !s.done; }) || null; }
export function startClip(id, off, at) {
  edit('sessions', id, function (s) { if (clipNow(s)) return; s.clips.push({ n: s.clips.length + 1, at: at || Date.now(), off: Math.max(0, Math.floor(off || 0)), len: null }); });
}
export function stopClip(id, at) { edit('sessions', id, function (s) { const c = clipNow(s); if (c) c.len = clipTime(c, at || Date.now()); }); }
export function setClipOffset(id, n, off) { edit('sessions', id, function (s) { const c = s.clips.find(function (x) { return x.n === n; }); if (!c) return; const o = Math.max(0, Math.floor(num(off) || 0)); if (c.len != null) c.len += o - (c.off || 0); c.off = o; }); }
export function endSession(id) { stopClip(id); edit('sessions', id, function (s, d) { s.done = true; if (d.set.live === id) d.set.live = ''; }); }
export function openPack(id, by) { edit('sessions', id, function (s) { s.pack = Math.max(0, (s.pack || 0) + by); if (s.packs) s.pack = Math.min(s.pack, s.packs); }); }

// One tap = one pull, stamped with the clip clock. The name and the comp can come later.
export function logPull(ses, tier, at) {
  const c = clipNow(ses);
  const p = { id: uid('p'), ses: ses.id, clip: c ? c.n : null, at: at || Date.now(), nudge: 0, tier: tier, card: '', serial: '', note: '', comp: null };
  store.update(function (d) { d.pulls.push(p); });
  return p;
}
export function undoPull(sesId) {
  let gone = null;
  store.update(function (d) {
    let k = -1; d.pulls.forEach(function (p, i) { if (p.ses === sesId && (k < 0 || p.at >= d.pulls[k].at)) k = i; });
    if (k >= 0) gone = d.pulls.splice(k, 1)[0];
  });
  return gone;
}
export function editPull(id, p) { edit('pulls', id, function (r) { Object.assign(r, p); }); }
// The comp is copied onto the pull with its date, so an aired number stays the number that aired.
export function setComp(pullId, comp) {
  edit('pulls', pullId, function (r) {
    r.comp = validComp(comp) ? { id: comp.id, median: comp.median, n: comp.n, asof: comp.asof, source: comp.source } : null;
    if (r.comp && !r.card) r.card = comp.card;
  });
}
export function loadFeed(text) {
  const f = readFeed(text); if (!f.ok) return f;
  store.update(function (d) {
    d.comps = f.comps; d.feed = Object.assign({ gen: f.gen }, f.psa ? { psa: f.psa } : {}, f.boxes.length ? { boxes: f.boxes } : {});
    if (f.hasDrops) d.drops = d.drops.filter(function (x) { return x.src !== 'feed'; }).concat(f.drops);
  });
  return f;
}

// ---- The automatic feed. DeskHub saves the weekly comps file under its own account and this account may read it.
// It stays on this device (`auto`), never goes into this account's own records, and is only ever read.
export function book(d) {
  d = d || store.get();
  const a = d.auto; if (a && a.gen && a.gen >= (d.feed.gen || '')) return a;
  return { gen: d.feed.gen || '', comps: d.comps, drops: d.drops, psa: d.feed.psa || null, boxes: d.feed.boxes || [], sha: '' };
}
const FEED_EVERY = 10 * 60000; let feedAt = 0, feedBusy = null; const feedFns = new Set();
export function onFeed(fn) { feedFns.add(fn); }
export function pullFeed(force) {
  const me = acct.state();
  if (store.demo || !me.signedIn || feedBusy || (!force && Date.now() - feedAt < FEED_EVERY)) return feedBusy || Promise.resolve(false);
  const q = 'slate_records?select=id,data,u,user_id&app=eq.card-desk&store=eq.feed&deleted=is.false&user_id=neq.' + encodeURIComponent(me.userId);
  feedBusy = (async function () {
    const m = await acct.rest('GET', q + '&id=eq.meta'); feedAt = Date.now();
    const top = (m || []).filter(function (r) { return r.data; }).sort(function (a, b) { return b.u - a.u; })[0], cur = store.get().auto;
    if (!top || (cur && cur.sha === top.data.sha && cur.boxes)) return false;
    const f = joinFeed((await acct.rest('GET', q + '&order=id.asc&limit=100')).filter(function (r) { return r.user_id === top.user_id; }));
    if (!f || !f.comps.length || (cur && cur.gen > f.gen)) return false;
    store.update(function (d) { d.auto = { gen: f.gen, sha: f.sha, psa: f.psa, comps: f.comps, drops: f.drops, boxes: f.boxes }; });
    feedFns.forEach(function (fn) { fn(f); }); return true;
  })().catch(function () { return false; }).finally(function () { feedBusy = null; });
  return feedBusy;
}
sync.on(function (s) { if (s.state === 'ok') pullFeed(); });
// The last card opened on the Grade tab, kept in the account so every signed-in device opens on it.
export function pickGrade(id) { if ((store.get().grade || {}).pick !== id) store.update(function (d) { d.grade = { pick: id }; }); }

// Demo seed: move its clock so the demo session is always "rolling" at the moment you open it.
export const ready = store.ready.then(function () {
  const d = store.get();
  if (!store.demo || !d.anchor) return;
  const by = Date.now() - d.anchor;
  store.update(function (x) {
    x.sessions.forEach(function (s) { s.made += by; s.clips.forEach(function (c) { c.at += by; }); });
    x.pulls.forEach(function (p) { p.at += by; });
    x.drops.forEach(function (r, i) { r.date = new Date(Date.now() + (9 + 14 * i) * 864e5).toISOString().slice(0, 10); });
    const wk = new Date(Date.now() - 8 * 864e5).toISOString().slice(0, 10);   // demo comps are always about a week old
    x.comps.forEach(function (c) { c.asof = wk; Object.keys(c.graded || {}).forEach(function (k) { c.graded[k].asof = wk; }); }); if (x.feed.psa) x.feed.psa.asof = wk;
    delete x.anchor;
  });
});
