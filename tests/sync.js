// Card Desk sync, end to end against the local Supabase stand-in (real Postgres running supabase/slate.sql).
// Phone sets up a rip, the Echo taps, the phone names the card, the Echo total moves. Then the
// DeskHub reader reads the same rows read-only. Run: CHROME=/usr/bin/google-chrome node tests/sync.js
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const S = require('./supa-standin.js');
const ROOT = path.resolve(__dirname, '..'), BASE = '/card-desk/';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };
let failures = 0;
function check(n, ok, d) { console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? ' (' + d + ')' : '')); if (!ok) failures++; }
function serve(cfg) {
  const srv = http.createServer(function (req, res) {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (!p.startsWith(BASE)) { res.writeHead(404); return res.end(); }
    if (p === BASE + 'config.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end(cfg); }
    p = path.join(ROOT, p.slice(BASE.length)); if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
    if (!fs.existsSync(p)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); fs.createReadStream(p).pipe(res);
  });
  return new Promise(function (r) { srv.listen(0, '127.0.0.1', function () { r(srv); }); });
}
const sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
async function until(fn, ms, what) { const end = Date.now() + ms; while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch (e) {} await sleep(150); } throw new Error('timeout: ' + what); }
(async function () {
  const sb = await S.start(); await sb.addUser('vp@example.com');
  const srv = await serve("export const SUPABASE = { url: '" + sb.url + "', key: '" + sb.key + "' };");
  const url = 'http://127.0.0.1:' + srv.address().port + BASE;
  const br = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const errs = [];
  async function dev(w, h) { const c = await br.newContext({ viewport: { width: w, height: h } }), p = await c.newPage(); p.on('pageerror', function (e) { errs.push(String(e)); }); p.on('dialog', function (d) { d.accept(); }); return p; }
  async function code(p, root) { await p.waitForSelector(root + ' [data-k=email]'); await p.fill(root + ' [data-k=email]', 'vp@example.com'); await p.click(root + ' form button[type=submit]'); await p.waitForSelector(root + ' [data-k=code]'); await p.fill(root + ' [data-k=code]', sb.code('vp@example.com')); await p.click(root + ' form[data-f=code] button[type=submit]'); await p.waitForSelector(root + ' [data-a=out]'); }

  const ph = await dev(390, 844); await ph.goto(url + '?demo=1'); await ph.waitForSelector('.tiers'); await ph.click('[data-t=hit]');
  check('demo makes no server calls', sb.log.length === 0);
  await ph.goto(url + '#data'); await ph.waitForSelector('#feed', { state: 'attached' });
  await ph.setInputFiles('#feed', { name: 'f.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ v: 1, kind: 'card-feed', gen: '2026-12-21', comps: [{ id: 'a', card: 'Test Player Blue', median: 42, n: 6, asof: '2026-12-14', source: 'eBay sold' }] })) });
  await sleep(200); await code(ph, '#account');
  await ph.goto(url + '#rip'); await ph.waitForSelector('#rf'); await ph.fill('#rE', '2027-01-09_test'); await ph.fill('#rC', '100'); await ph.click('#rf button'); await ph.waitForSelector('#cam'); await ph.click('#cam');
  await until(async function () { return (await sb.rows("where app='card-desk' and store='ses'")).some(function (r) { return r.data.clips.length === 1; }); }, 8000, 'session uploaded');
  check('phone: rip and running clip reach the account', true);

  const ec = await dev(1280, 800); await ec.goto(url + 'echo/'); await ec.waitForSelector('#syncChip'); await ec.click('#syncChip'); await code(ec, '.acct-sheet'); await ec.click('.acct-sheet [data-close]');
  await until(function () { return ec.$('.sb-foot'); }, 8000, 'echo shows the rip'); check('echo: signs in from the chip and shows the running rip', true);
  await ec.click('[data-t=hit]');
  await until(async function () { return (await sb.rows("where app='card-desk' and store='pull'")).length === 1; }, 8000, 'tap uploaded');
  await ph.evaluate(function () { window.dispatchEvent(new Event('online')); });
  await until(function () { return ph.$('.line[data-pull]'); }, 8000, 'phone sees tap'); check('echo tap shows up on the phone', true);
  await ph.click('.line[data-pull]'); await ph.fill('.sheet [data-q]', 'blue'); await ph.click('.sheet [data-id=a]'); await ph.click('.sheet button[type=submit]');
  await until(async function () { return /\$42\.00/.test(await ec.textContent('.huge')); }, 15000, 'echo total');
  check('naming it on the phone moves the total on the Echo within 15 s', true);

  // DeskHub reader: its own user, reads only what it was granted, writes nothing. The laptop gets pull lists from it.
  await sb.addUser('hub@example.com', 'pw-test-only'); await sb.addUser('other@example.com');
  await sb.db.query("insert into slate_grants (owner, grantee, app) select o.id, g.id, 'tax-office' from auth.users o, auth.users g where o.email = 'vp@example.com' and g.email = 'hub@example.com'");
  await sb.db.query("insert into slate_records (user_id, app, store, id, data, u) select id, 'card-desk', 'pull', 'theirs', '{}', 1 from auth.users where email = 'other@example.com'");
  const rd = async function (pth, tok, init) { return fetch(sb.url + pth, Object.assign({ headers: { apikey: sb.key, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' } }, init)); };
  const tk = (await (await fetch(sb.url + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: sb.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'hub@example.com', password: 'pw-test-only' }) })).json()).access_token;
  const q = '/rest/v1/slate_records?select=store,id,data&app=eq.card-desk';
  check('DeskHub reader sees nothing before the grant', (await (await rd(q, tk)).json()).length === 0);
  const sql = fs.readFileSync(path.join(ROOT, 'supabase/slate.sql'), 'utf8'), m = /-- CARD APPS GRANT[\s\S]*?-- (insert[\s\S]*?;)/.exec(sql);
  await sb.db.query(m[1].replace(/\n-- ?/g, '\n'));
  const got = await (await rd(q, tk)).json();
  check('DeskHub reader sees the rip after the grant, and nobody else\'s', got.some(function (r) { return r.store === 'pull'; }) && got.some(function (r) { return r.store === 'ses'; }) && !got.some(function (r) { return r.id === 'theirs'; }), got.length + ' rows');
  await rd('/rest/v1/rpc/push_slate', tk, { method: 'POST', body: JSON.stringify({ p_app: 'card-desk', p_rows: [{ store: 'pull', id: got.find(function (r) { return r.store === 'pull'; }).id, u: 9e15, data: { x: 1 } }] }) });
  const own = await sb.rows("where app='card-desk' and store='pull' and user_id=(select id from auth.users where email='vp@example.com')");
  check('DeskHub reader cannot change VP rows', own.length === 1 && own[0].data.tier === 'hit');
  // The automatic feed: DeskHub saves it under its own user; VP's app reads it once the owner of that row allows it.
  const psa = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixture-grade.json'), 'utf8')).psa, C = function (id, m, x) { return Object.assign({ id: id, card: 'Card ' + id, median: m, n: 5, asof: new Date(Date.now() - 864e5).toISOString().slice(0, 10), source: 'eBay sold' }, x); };
  const feedRows = function (sha, comps, u) { return [{ store: 'feed', id: 'meta', u: u, data: { gen: '2099-01-01', sha: sha, parts: 2, comps: comps.length, psa: psa } }, { store: 'feed', id: 'p0', u: u, data: { sha: sha, comps: comps.slice(0, 1) } }, { store: 'feed', id: 'p1', u: u, data: { sha: sha, comps: comps.slice(1) } }]; };
  const hubPush = function (rows) { return rd('/rest/v1/rpc/push_slate', tk, { method: 'POST', body: JSON.stringify({ p_app: 'card-desk', p_rows: rows }) }); };
  await hubPush(feedRows('s1', [C('g1', 200), C('g2', 3)], 10));
  await ph.goto(url + '#grade'); await ph.reload(); await sleep(2500);
  check('feed: not readable before the new permission line', !(await ph.$('#gradeCard')));
  const m2 = /-- WEEKLY FEED GRANT[\s\S]*?-- (insert[\s\S]*?;)/.exec(sql); await sb.db.query(m2[1].replace(/\n-- ?/g, '\n')); await sb.db.query(m2[1].replace(/\n-- ?/g, '\n'));
  const gr = (await sb.db.query("select o.email o, g.email g, app from slate_grants s join auth.users o on o.id = s.owner join auth.users g on g.id = s.grantee where o.email = 'hub@example.com'")).rows;
  check('permission line: hub feed to VP only, Card Desk only', gr.length === 1 && gr[0].g === 'vp@example.com' && gr[0].app === 'card-desk', JSON.stringify(gr));
  await ph.reload(); await until(function () { return ph.$('#gradeCard'); }, 8000, 'feed on the phone');
  check('feed: arrives on the phone by itself, no file', /Card g1/.test(await ph.innerText('#gradeCard')) && /updates by itself/.test(await ph.evaluate(function () { location.hash = '#data'; return new Promise(function (r) { setTimeout(function () { r(document.body.innerText); }, 200); }); })));
  const mine = await sb.rows("where app='card-desk' and user_id=(select id from auth.users where email='vp@example.com') and (store='feed' or id in ('g1','g2'))");
  check('feed: stays out of VP\'s own records', mine.length === 0, mine.length + ' rows');
  await ph.goto(url + '#grade'); await ph.waitForSelector('#gMore'); await ph.click('#gMore');
  const half = feedRows('s2', [C('g1', 999), C('g3', 5)], 20); await hubPush(half.slice(0, 2)); await ph.reload(); await sleep(2500);
  check('feed: a half-arrived update is ignored', /\$200\.00/.test(await ph.innerText('.glist')));
  await hubPush(half.slice(2)); await ph.reload(); await until(async function () { return /\$999\.00/.test(await ph.innerText('.glist')); }, 8000, 'feed update'); check('feed: the full update replaces the old prices', true);
  await rd('/rest/v1/rpc/push_slate', tk, { method: 'POST', body: JSON.stringify({ p_app: 'card-desk', p_rows: [{ store: 'comp', id: 'a', u: 9e15, data: { x: 1 } }] }) });
  const bx = feedRows('s3', [C('g1', 999), C('g3', 5)], 30); bx[0].data.boxes = 1; bx[2].data.boxes = [{ id: 'b1', product: 'Sync Test Box', short: 'Sync Box', paid: 10, cards: [30, 1], sold: 2 }];
  await hubPush(bx); await ph.reload(); await ph.evaluate(function () { location.hash = '#score'; }); await until(function () { return ph.$('#scoreCard'); }, 8000, 'boxes on the phone');
  check('feed: boxes reach the Score tab by themselves', /Sync Box/.test(await ph.innerText('.glist')) && /\$31\.00/.test(await ph.innerText('#scoreCard')));
  await ph.evaluate(function () { const k = 'card-desk:data', o = JSON.parse(localStorage.getItem(k)); delete o.data.auto.boxes; localStorage.setItem(k, JSON.stringify(o)); });
  await ph.reload(); await until(function () { return ph.$('#scoreCard'); }, 8000, 'boxes after an app update'); check('feed: a copy saved by the older app is fetched again', true);
  check('hub writes never touch VP rows', (await sb.rows("where app='card-desk' and store='comp' and id='a' and user_id=(select id from auth.users where email='vp@example.com')"))[0].data.median === 42);
  check('no page errors', errs.length === 0, errs.join(' | '));
  await br.close(); srv.close(); if (sb.stop) await sb.stop();
  console.log(failures ? failures + ' failed' : 'all sync checks passed'); process.exit(failures ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
