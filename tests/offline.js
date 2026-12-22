// Comp Kit offline + smoke test (Playwright, Chromium). Copy into every app; add app checks at the marked spot.
// Run: npm i -D playwright && npx playwright install chromium && node tests/offline.js
// Env: CHROME=/path/to/chrome (use an existing browser), BASE=/<repo>/ (default: /<package name>/), SHOTS=dir (screenshots).
// Serves the repo under BASE like GitHub Pages does.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const BASE = process.env.BASE || '/' + PKG.name + '/';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };

function serve() {
  const srv = http.createServer(function (req, res) {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (!p.startsWith(BASE)) { res.writeHead(404); return res.end(); }
    p = path.join(ROOT, p.slice(BASE.length));
    if (!p.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
    if (!fs.existsSync(p)) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(p).pipe(res);
  });
  return new Promise(function (r) { srv.listen(0, '127.0.0.1', function () { r(srv); }); });
}

let failures = 0;
function check(name, ok, detail) {
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' (' + detail + ')' : ''));
  if (!ok) failures++;
}

(async function () {
  const srv = await serve();
  const url = 'http://127.0.0.1:' + srv.address().port + BASE;
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const errors = [];
  ctx.on('page', function (p) {
    p.on('console', function (m) { if (m.type() === 'error') errors.push(m.text() + (process.env.DEBUG ? ' @' + JSON.stringify(m.location()) : '')); });
    p.on('pageerror', function (e) { errors.push(String(e)); });
    p.on('requestfailed', function (r) { if (process.env.DEBUG) console.log('requestfailed', r.url()); });
  });
  const page = await ctx.newPage();

  // 1. Install + precache.
  await page.goto(url);
  await page.waitForFunction(function () { return navigator.serviceWorker && navigator.serviceWorker.controller; }, null, { timeout: 15000 }).catch(function () {});
  await page.reload();
  await page.waitForFunction(function () { return !!navigator.serviceWorker.controller; }, null, { timeout: 15000 });
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const version = /VERSION = '([^']+)'/.exec(sw)[1];
  const assets = eval(/const ASSETS = (\[[\s\S]*?\]);/.exec(sw)[1]);
  const missing = assets.filter(function (a) { const f = a === './' ? 'index.html' : a.endsWith('/') ? a + 'index.html' : a; return !fs.existsSync(path.join(ROOT, f)); });
  check('every ASSETS entry exists on disk', missing.length === 0, missing.join(', '));
  const cached = await page.evaluate(async function (v) { const c = await caches.open(v); return (await c.keys()).length; }, version);
  check('SW precache count matches ASSETS', cached === assets.length, 'cache ' + cached + ' / assets ' + assets.length);
  const themed = await page.evaluate(function () { return [].some.call(document.styleSheets, function (s) { return /theme\.css$/.test(s.href || ''); }); });
  check('theme.css is linked', themed);

  // 2. Offline reload of / and /echo/.
  await ctx.setOffline(true);
  await page.reload(); await page.waitForLoadState('load');
  check('offline reload: / renders', (await page.evaluate(function () { return document.body.innerText.trim().length; })) > 0);
  const echo = await ctx.newPage();
  await echo.setViewportSize({ width: 1280, height: 800 });
  await echo.goto(url + 'echo/'); await echo.waitForLoadState('load'); await echo.waitForTimeout(400);
  check('offline /echo/ renders', (await echo.evaluate(function () { return document.body.innerText.trim().length; })) > 0);
  const fits = await echo.evaluate(function () { return document.documentElement.scrollHeight <= innerHeight + 1 && document.documentElement.scrollWidth <= innerWidth + 1; });
  check('/echo/ fits 1280x800 without scrolling', fits);
  await ctx.setOffline(false);

  // 3. Demo mode shows the banner and never touches real data.
  const before = await page.evaluate(function () { return JSON.stringify(Object.assign({}, localStorage)); });
  await page.goto(url + '?demo=1'); await page.waitForSelector('.demo-banner');
  const after = await page.evaluate(function () { return JSON.stringify(Object.assign({}, localStorage)); });
  check('demo mode never touches localStorage', before === after);

  // 4. Card Desk.
  const demoTxt = await page.evaluate(function () { return document.body.innerText; });
  check('demo: rip screen shows total, cost and a running clip', /\$65\.50/.test(demoTxt) && /Paid \$120\.00/.test(demoTxt) && /Clip 2/.test(demoTxt));
  check('demo: unpriced pull says [NEED COMP]', /\[NEED COMP\]/.test(demoTxt));
  await page.goto(url + '?demo=1#pulls'); await page.waitForSelector('[data-exp]', { state: 'attached' });
  check('demo: pull list cannot be downloaded', await page.evaluate(function () { return document.querySelector('[data-exp]').disabled; }));
  const de = await ctx.newPage(); await de.setViewportSize({ width: 1280, height: 800 });
  await de.goto(url + 'echo/?demo=1'); await de.waitForSelector('.sb-foot');
  const eb = await de.evaluate(function () { const f = document.querySelector('.sb-foot').getBoundingClientRect(); return { h: document.documentElement.scrollHeight, w: document.documentElement.scrollWidth, bottom: f.bottom, small: [].some.call(document.querySelectorAll('.sb-foot .btn'), function (b) { return b.getBoundingClientRect().height < 88 || b.scrollWidth > b.clientWidth + 1; }) }; });
  check('demo scoreboard fits 1280x800 with banner, big taps', eb.h <= 801 && eb.w <= 1281 && eb.bottom <= 800 && !eb.small, JSON.stringify(eb));
  if (process.env.SHOTS) { await de.screenshot({ path: process.env.SHOTS + '/cd-echo.png' }); }
  const r0 = await de.textContent('.sb-side'); await de.click('[data-t=hit]');
  check('echo: tap logs a pull with the clip time', /14:3\d$/.test((await de.textContent('.sb-side .line .t')).trim()) && (await de.textContent('.sb-side')) !== r0, await de.textContent('.sb-side .line .t'));
  await de.click('[data-a=undo]'); check('echo: undo removes it', (await de.textContent('.sb-side')) === r0);
  await de.evaluate(function () { location.hash = '#grade'; }); await de.reload(); await de.waitForSelector('.gr-foot');
  const g1 = await de.evaluate(function () { const f = document.querySelector('.gr-foot').getBoundingClientRect(); return { bottom: f.bottom, small: [].some.call(document.querySelectorAll('.gr-foot .btn'), function (b) { return b.getBoundingClientRect().height < 88 || b.scrollWidth > b.clientWidth + 1; }), clip: [].some.call(document.querySelectorAll('.gr-main, .gr-keep'), function (x) { return x.scrollHeight > x.clientHeight + 1; }), t: document.body.innerText }; });
  check('echo grade: fits, big taps, first card is the one to submit', g1.bottom <= 800 && !g1.small && !g1.clip && /SUBMIT/.test(g1.t) && /\$379\.15/.test(g1.t) && /Card 1 of 8/.test(g1.t), JSON.stringify(g1));
  await de.click('[data-g=next]'); check('echo grade: Next card', /IF CLEAN/.test(await de.innerText('.gr-main'))); await de.click('[data-g=prev]'); await de.click('[data-g=prev]'); check('echo grade: Previous wraps to the last card', /Card 8 of 8/.test(await de.innerText('.gr-top')));
  await de.click('[data-g=only]'); check('echo grade: only cards worth a look', /of 4/.test(await de.innerText('.gr-top')) && /Show all 8/.test(await de.innerText('.gr-foot')));
  await de.click('[data-g=board]'); check('echo grade: back to the scoreboard', !!(await de.$('.sb-foot')));
  await de.close();

  await echo.close(); await page.bringToFront();
  // Real data path: feed, Rip Math, rip, clock, naming, export.
  await page.goto(url + '#data'); await page.reload(); await page.waitForSelector('#feed', { state: 'attached' });
  const feed = { v: 1, kind: 'card-feed', gen: '2026-12-21', comps: [
    { id: 'a', card: 'Test Player #12 Blue /150', ep: '1', median: 42, n: 6, asof: '2026-12-14', source: 'eBay sold, 30-day median' },
    { id: 'b', card: 'No Source Guy', median: 9, n: 3, asof: '2026-12-14', source: '' },
    { id: 'c', card: 'No Count Guy', median: 9, n: 0, asof: '2026-12-14', source: 'x' }], drops: [{ id: 'd', product: 'Future Box', date: '2099-01-01', call: 'watch' }] };
  await page.setInputFiles('#feed', { name: 'feed.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(feed)) });
  await page.waitForFunction(function () { return /1 comp loaded|1 comp/.test(document.getElementById('view').innerText); });
  check('feed: a comp with no source or no count is refused', (await page.evaluate(function () { return JSON.parse(localStorage.getItem('card-desk:data')).data.comps.length; })) === 1);
  check('no screen lets you type a comp', !(await page.$('input[name=median], [data-k=median], [data-k=price]')));
  await page.goto(url + '#buy'); await page.waitForSelector('#mf');
  await page.fill('#mP', 'Test Box'); await page.fill('#mPr', '100'); await page.fill('#mSh', '10'); await page.fill('#mTx', '10'); await page.fill('#mPk', '20'); await page.fill('#mO', '400');
  await page.click('#mf button[type=submit]'); await page.waitForSelector('#mOut .big');
  const m1 = await page.innerText('#mOut');
  check('rip math: 1:400 packs, 20-pack box at $121 = 20 boxes, $2,420', /\$2,420\.00/.test(m1) && /20 boxes at \$121\.00/.test(m1), m1.slice(0, 80));
  check('rip math: no comp = [NEED COMP], no "times the single"; unsourced odds flagged', /\[NEED COMP\]/.test(m1) && !/times the single/.test(m1) && /no source link/.test(m1));
  await page.fill('#mComp [data-q]', 'blue 150'); await page.click('#mComp [data-id=a]'); await page.fill('#mU', 'https://example.com/odds'); await page.click('#mf button[type=submit]');
  const m2 = await page.innerText('#mOut'); check('rip math: with the comp, 57.6 times the single', /57\.6 times the single/.test(m2) && !/no source link/.test(m2));
  await page.click('[data-seg=floor]'); await page.fill('#fA', '25'); await page.click('#ff button[type=submit]');
  check('show floor: no verdict without a comp', /No verdict/.test(await page.innerText('#fOut')));
  await page.fill('#fComp [data-q]', 'test player'); await page.click('#fComp [data-id=a]'); await page.click('#ff button[type=submit]');
  check('show floor: $25 on a $42 comp is a good price', /Good price/.test(await page.innerText('#fOut')) && /\$28\.06/.test(await page.innerText('#fOut')), (await page.innerText('#fOut')).replace(/\n/g, ' '));
  await page.goto(url + '#grade'); await page.waitForTimeout(100);
  check('grade: a feed with no PSA fees gives no answer', /No PSA fees yet/.test(await page.innerText('#view')));
  await page.goto(url + '#buy'); await page.waitForSelector('[data-seg=drops]');
  await page.click('[data-seg=drops]'); check('drops list the feed dates', /Future Box/.test(await page.innerText('#sub')));

  await page.goto(url + '#rip'); await page.waitForSelector('#rf');
  await page.fill('#rE', '../evil'); await page.click('#rf button'); check('episode id cannot be a path', !!(await page.$('#rf')));
  await page.fill('#rE', '2027-01-09_test-box'); await page.fill('#rP', 'Test Box'); await page.fill('#rC', '121'); await page.fill('#rN', '20'); await page.click('#rf button');
  await page.waitForSelector('#cam'); await page.click('#cam'); await page.waitForTimeout(1200); await page.click('[data-t=hit]'); const t0 = Date.now(); await page.click('#pkP'); await page.click('[data-t=base]');
  check('messages do not block the next tap', Date.now() - t0 < 1500, (Date.now() - t0) + ' ms');
  await page.click('#cam'); await page.click('[data-t=color]');
  await page.click('.line[data-pull]:last-of-type'); await page.waitForSelector('.sheet');
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/cd-sheet.png' });
  await page.fill('.sheet [data-q]', 'player'); await page.click('.sheet [data-id=a]'); await page.fill('.sheet [data-k=serial]', '12/150'); await page.click('.sheet button[type=submit]');
  await page.waitForFunction(function () { return /\$42\.00/.test(document.querySelector('.big').textContent); });
  check('naming a pull with a comp moves the total', true);
  await page.goto(url + '#pulls'); await page.waitForSelector('[data-exp]', { state: 'attached' }); await page.click('details summary');
  const dl = page.waitForEvent('download'); await page.click('[data-exp]'); const ex = JSON.parse(fs.readFileSync(await (await dl).path(), 'utf8'));
  const xs = ex.sessions[0];
  check('export v1: episode, clip clock, price string, [NEED COMP]', ex.v === 1 && ex.episode === '2027-01-09_test-box' && xs.pulls.length === 3 && /^00:0[12]$/.test(xs.pulls[0].t) && xs.pulls[0].price === '$42.00' && xs.pulls[0].serial === '12/150' && xs.pulls[2].price === '[NEED COMP]' && xs.pulls[2].clip === null && xs.totals.difference === -79, JSON.stringify(xs.pulls.map(function (p) { return [p.t, p.price]; })));
  await page.fill('form[data-ses] [data-clip="1"]', '30'); await page.click('form[data-ses] button:not([type])'); await page.waitForTimeout(100);
  check('clip head start shifts every pull in that clip', /00:3[12]/.test(await page.innerText('#view')));
  for (const w of [[390, 844], [375, 667]]) {
    await page.setViewportSize({ width: w[0], height: w[1] });
    for (const t of ['buy', 'rip', 'pulls', 'grade', 'data']) {
      await page.goto(url + '?demo=1#' + t); await page.reload(); await page.waitForSelector('#view .card');
      const o = await page.evaluate(function () { return { over: document.documentElement.scrollWidth - innerWidth, tiny: [].filter.call(document.querySelectorAll('button, .btn, .tabs a, summary'), function (b) { const r = b.getBoundingClientRect(); return r.width && r.height < 40; }).length }; });
      check(t + ' fits ' + w.join('x'), o.over <= 0 && !o.tiny, JSON.stringify(o));
      if (process.env.SHOTS && w[0] === 390) await page.screenshot({ path: process.env.SHOTS + '/cd-' + t + '.png' });
    }
  }

  // Grade on the phone.
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto(url + '?demo=1#grade'); await page.reload(); await page.waitForSelector('#gradeCard');
  check('grade: opens on the best card, skips folded away', /Send it in/.test(await page.innerText('.rippy')) && (await page.$$('[data-grade]')).length === 4 && /4 of 8 cards are worth a look/.test(await page.innerText('.glist')));
  await page.click('[data-grade=demo-8]'); check('grade: a held card with no PSA 10 sold says WAIT and [NEED COMP]', /No PSA 10 sold yet/.test(await page.innerText('.rippy')) && /\[NEED COMP\]/.test(await page.innerText('#gradeCard')) && /none sold, checked/.test(await page.innerText('#gradeCard')));
  await page.click('#gMore'); check('grade: See more lists every card', (await page.$$('[data-grade]')).length === 8);
  check('grade: nothing to type anywhere', !(await page.$('#view input, #view select, #view textarea')));

  check('no console errors', errors.length === 0, errors.join(' | '));
  await browser.close(); srv.close();
  console.log(failures ? failures + ' check(s) failed' : 'all checks passed');
  process.exit(failures ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
