// Card Desk sync, end to end against the local Supabase stand-in (real Postgres running supabase/slate.sql).
// Phone sets up a rip, the Echo taps, the phone names the card, the Echo total moves. Then the laptop key
// reader reads the same rows read-only. Run: CHROME=/usr/bin/google-chrome node tests/sync.js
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

  // Laptop key: reads VP's rows for the apps it covers, nothing else, and stops when turned off.
  const K = 'a'.repeat(64), rd = async function (k, app, after) { const r = await fetch(sb.url + '/rest/v1/rpc/read_slate', { method: 'POST', headers: { apikey: sb.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_key: k, p_app: app, p_after: after || 0, p_limit: 1000 }) }); return { s: r.status, j: await r.json() }; };
  check('laptop key: refused before it is registered', (await rd(K, 'card-desk')).s === 403);
  await sb.addUser('hub@example.com'); await sb.addUser('other@example.com');
  await sb.db.query("insert into slate_grants (owner, grantee, app) select o.id, g.id, 'tax-office' from auth.users o, auth.users g where o.email = 'vp@example.com' and g.email = 'hub@example.com'");
  await sb.db.query("insert into slate_records (user_id, app, store, id, data, u) select id, 'card-desk', 'pull', 'theirs', '{}', 1 from auth.users where email = 'other@example.com'");
  const sql = fs.readFileSync(path.join(ROOT, 'supabase/slate.sql'), 'utf8'), m = /-- (insert into public\.slate_keys[\s\S]*?;)/.exec(sql), fp = require('crypto').createHash('sha256').update(K).digest('hex');
  await sb.db.query(m[1].replace(/\n-- ?/g, '\n').replace('FINGERPRINT', fp));
  const got = await rd(K, 'card-desk');
  check('laptop key: reads the rip', got.s === 200 && got.j.some(function (r) { return r.store === 'pull'; }) && got.j.some(function (r) { return r.store === 'ses'; }), got.j.length + ' rows');
  check('laptop key: never another person\'s rows', !got.j.some(function (r) { return r.id === 'theirs'; }));
  check('laptop key: other apps, wrong keys and the fingerprint itself are refused', (await rd(K, 'tax-office')).s === 403 && (await rd('b'.repeat(64), 'card-desk')).s === 403 && (await rd(fp, 'card-desk')).s === 403 && (await rd('', 'card-desk')).s === 403);
  check('laptop key: only newer rows after a point', (await rd(K, 'card-desk', got.j[got.j.length - 1].seq)).j.length === 0);
  const no = async function (role, q) { try { await sb.asUser(null, function (c) { return c.query(q); }, role); return false; } catch (e) { return e.code === '42501'; } };
  check('laptop key: the key list cannot be read or changed through the API', await no('anon', 'select * from public.slate_keys') && await no('authenticated', 'select * from public.slate_keys') && await no('anon', "insert into public.slate_keys (hash, owner, apps) values ('x', gen_random_uuid(), '{card-desk}')"));
  await sb.db.query("update public.slate_keys set revoked_at = now()"); check('laptop key: turned off means refused', (await rd(K, 'card-desk')).s === 403);
  check('no page errors', errs.length === 0, errs.join(' | '));
  await br.close(); srv.close(); if (sb.stop) await sb.stop();
  console.log(failures ? failures + ' failed' : 'all sync checks passed'); process.exit(failures ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
