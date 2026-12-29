/* © KVES · Coach-Mass-KVES : test comportemental du service worker (réseau lent, échec, reprise et hors ligne) */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..');
const { chromium } = require('playwright');

const MIME = {
  '.html': 'text/html;charset=utf-8',
  '.js': 'application/javascript;charset=utf-8',
  '.css': 'text/css;charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain;charset=utf-8'
};

let ok = 0, ko = 0;
function t(name, cond, extra) {
  if (cond) { ok++; console.log('OK   : ' + name); }
  else { ko++; console.error('KO   : ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); }
}

const swBase = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const baseCache = (swBase.match(/var CACHE = '([^']+)'/) || [])[1];
const nextCache = baseCache + '-p1test';
const baseVer = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8')).version;

let mode = 'v1-ok';
let slowStarted = 0, slowSent = 0, failHit = 0;
let swServe = baseCache;

const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  if (u === '/sw.js') {
    const body = swServe === baseCache
      ? swBase
      : swBase.replace(/var CACHE = '[^']+'/, "var CACHE = '" + swServe + "'");
    res.writeHead(200, { 'Content-Type': 'application/javascript;charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(body);
  }
  if (u === '/version.json' && swServe !== baseCache) {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ version: baseVer + '-p1', notes: ['Mise à jour simulée P1'] }));
  }
  if (mode === 'v2-fail-slow') {
    if (u === '/docs/raccourci-repas.png') {
      failHit++;
      res.writeHead(500, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
      return res.end('boom');
    }
    if (u === '/docs/raccourci-seance.png') {
      slowStarted = Date.now();
      setTimeout(() => { slowSent = Date.now(); sendStatic(u, res); }, 900);
      return;
    }
  }
  if (mode === 'v2-abort') {
    if (u === '/docs/raccourci-suivi.png') {
      failHit++;
      req.socket.destroy();
      return;
    }
    if (u === '/docs/raccourci-repas.png') {
      slowStarted = Date.now();
      setTimeout(() => { slowSent = Date.now(); sendStatic(u, res); }, 600);
      return;
    }
  }
  if (mode === 'v1-optional-fail' && u === '/SIGNATURE-KVES.sig') {
    res.writeHead(503, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
    return res.end('unavailable');
  }
  sendStatic(u, res);
});

function sendStatic(u, res) {
  const rel = u === '/' ? '/index.html' : u;
  const f = path.join(root, path.normalize(rel));
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) {
    res.writeHead(404); return res.end();
  }
  res.writeHead(200, {
    'Content-Type': MIME[path.extname(f)] || 'application/octet-stream',
    'Cache-Control': 'no-store'
  });
  fs.createReadStream(f).pipe(res);
}

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const baseUrl = 'http://127.0.0.1:' + server.address().port + '/';
  const browser = await chromium.launch({ headless: true });

  // 1) Installation propre v1 même si un fichier OPTIONAL échoue (503) + chargement hors ligne sans erreur console
  mode = 'v1-optional-fail';
  swServe = baseCache;
  const ctx = await browser.newContext({ serviceWorkers: 'allow' });
  const page = await ctx.newPage();
  const consoleErrs = [], pageErrs = [];
  page.on('console', m => { if (m.type() === 'error') consoleErrs.push(m.text()); });
  page.on('pageerror', e => pageErrs.push(e.message));
  await page.goto(baseUrl + 'index.html');
  await page.evaluate(async () => {
    await navigator.serviceWorker.register('sw.js');
    await navigator.serviceWorker.ready;
  });
  await page.waitForTimeout(400);
  const v1Caches = await page.evaluate(() => caches.keys());
  const v1Count = await page.evaluate(async v => (await (await caches.open(v)).keys()).length, baseCache);
  t('v1 install : réussit malgré OPTIONAL en 503', v1Caches.includes(baseCache) && v1Count >= 22, { v1Caches, v1Count });

  // Vérification hors ligne (redémarrage à froid v1)
  consoleErrs.length = 0; pageErrs.length = 0;
  await ctx.setOffline(true);
  await page.goto(baseUrl + 'index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('h1', { timeout: 10000 });
  const offIcons = await page.evaluate(async () => {
    const out = [];
    for (const f of ['docs/raccourci-seance.png', 'docs/raccourci-repas.png', 'docs/raccourci-suivi.png']) {
      try { out.push((await fetch(f)).status); } catch { out.push(0); }
    }
    return out;
  });
  t('v1 hors ligne : app chargée + 3 icônes raccourcis HTTP 200', offIcons.every(s => s === 200), offIcons);
  t('v1 hors ligne : zéro erreur console/page', consoleErrs.length === 0 && pageErrs.length === 0, { consoleErrs, pageErrs });

  // 2) Tentative de mise à jour v2 avec requête lente (900 ms) + requête en échec (500)
  await ctx.setOffline(false);
  swServe = nextCache;
  mode = 'v2-fail-slow';
  slowStarted = 0; slowSent = 0; failHit = 0;
  const failRes = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    await reg.update();
    const w = reg.installing || reg.waiting;
    if (!w) return { state: 'none', endAt: 0 };
    return new Promise(res => {
      const done = () => { if (w.state === 'redundant' || w.state === 'installed' || w.state === 'activated') res({ state: w.state, endAt: Date.now() }); };
      w.addEventListener('statechange', done); done();
      setTimeout(() => res({ state: 'timeout:' + w.state, endAt: Date.now() }), 8000);
    });
  });
  await page.waitForTimeout(1200);
  const afterFailCaches = await page.evaluate(() => caches.keys());
  const stillV1 = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    return { active: !!reg.active, waiting: !!reg.waiting };
  });
  t('v2 réseau lent + 500 : échec propre (redundant, pas activé)', failRes.state === 'redundant' && failHit > 0 && slowStarted > 0, { failRes, failHit, slowStarted });
  t('v2 réseau lent + 500 : aucun cache partiel laissé ou recréé', !afterFailCaches.includes(nextCache), afterFailCaches);
  t('v2 réseau lent + 500 : version v1 reste active et seule', afterFailCaches.includes(baseCache) && stillV1.active && !stillV1.waiting, { afterFailCaches, stillV1 });
  console.log('INFO : timing slowSent=' + slowSent + ' vs failRes.endAt=' + failRes.endAt + ' (écart=' + (slowSent ? failRes.endAt - slowSent : 'n/a') + ' ms)');

  // 3) Tentative de mise à jour v2 avec coupure réseau brutale (socket destroy)
  mode = 'v2-abort';
  slowStarted = 0; slowSent = 0; failHit = 0;
  const abortRes = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    await reg.update();
    const w = reg.installing || reg.waiting;
    if (!w) return { state: 'none' };
    return new Promise(res => {
      const done = () => { if (w.state === 'redundant' || w.state === 'installed' || w.state === 'activated') res({ state: w.state }); };
      w.addEventListener('statechange', done); done();
      setTimeout(() => res({ state: 'timeout:' + w.state }), 8000);
    });
  });
  await page.waitForTimeout(900);
  const afterAbortCaches = await page.evaluate(() => caches.keys());
  t('v2 coupure réseau : échec propre sans cache partiel', abortRes.state === 'redundant' && !afterAbortCaches.includes(nextCache) && afterAbortCaches.includes(baseCache), { abortRes, afterAbortCaches });

  // Vérifier que v1 reste totalement cohérente hors ligne après les deux échecs
  consoleErrs.length = 0; pageErrs.length = 0;
  await ctx.setOffline(true);
  await page.goto(baseUrl + 'index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('h1', { timeout: 10000 });
  const v1StillVer = await page.evaluate(async v => (await (await caches.open(v)).match('version.json')).json(), baseCache);
  t('après 2 MAJ échouées : v1 cohérente hors ligne, zéro erreur', v1StillVer.version === baseVer && consoleErrs.length === 0 && pageErrs.length === 0, { v1StillVer, consoleErrs, pageErrs });

  // 4) Reprise réseau : installation propre v2 en attente (waiting), activation sur message skip, nettoyage v1
  await ctx.setOffline(false);
  mode = 'v2-ok';
  const waitRes = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    await reg.update();
    const w = reg.installing || reg.waiting;
    if (!w) return { state: 'none' };
    return new Promise(res => {
      const done = () => { if (w.state === 'installed' || w.state === 'redundant') res({ state: w.state }); };
      w.addEventListener('statechange', done); done();
      setTimeout(() => res({ state: 'timeout:' + w.state }), 8000);
    });
  });
  t('v2 reprise réseau : installée en attente (waiting, pas auto-activée)', waitRes.state === 'installed', waitRes);

  const infoReply = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    const w = reg.waiting;
    return new Promise(res => {
      const ch = new MessageChannel();
      ch.port1.onmessage = ev => res(ev.data);
      w.postMessage({ type: 'info' }, [ch.port2]);
      setTimeout(() => res({ version: '' }), 3000);
    });
  });
  t('v2 en attente : répond au message info avec la bonne version', infoReply.version === baseVer + '-p1', infoReply);

  const actRes = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    const w = reg.waiting;
    const ctrl = new Promise(res => {
      navigator.serviceWorker.addEventListener('controllerchange', () => res(true), { once: true });
      setTimeout(() => res(false), 6000);
    });
    const st = new Promise(res => {
      const check = () => { if (w.state === 'activated' || w.state === 'redundant') res(w.state); };
      w.addEventListener('statechange', check); check();
      setTimeout(() => res('timeout:' + w.state), 6000);
    });
    w.postMessage({ type: 'skip' });
    const [changed, state] = await Promise.all([ctrl, st]);
    return { changed, state };
  });
  await page.waitForTimeout(200);
  const finalCaches = await page.evaluate(() => caches.keys());
  t('v2 après skip : activée, ancien cache v1 supprimé', actRes.state === 'activated' && finalCaches.includes(nextCache) && !finalCaches.includes(baseCache), { actRes, finalCaches });

  consoleErrs.length = 0; pageErrs.length = 0;
  await ctx.setOffline(true);
  await page.goto(baseUrl + 'index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('h1', { timeout: 10000 });
  const v2OffIcons = await page.evaluate(async () => {
    const out = [];
    for (const f of ['docs/raccourci-seance.png', 'docs/raccourci-repas.png', 'docs/raccourci-suivi.png']) {
      try { out.push((await fetch(f)).status); } catch { out.push(0); }
    }
    return out;
  });
  t('v2 hors ligne : 3 icônes raccourcis HTTP 200, zéro erreur', v2OffIcons.every(s => s === 200) && consoleErrs.length === 0 && pageErrs.length === 0, { v2OffIcons, consoleErrs, pageErrs });

  await ctx.close();
  await browser.close();
  server.close();
  console.log('\n' + ok + ' OK, ' + ko + ' échec(s)');
  process.exit(ko ? 1 : 0);
})().catch(err => { console.error(err); process.exit(1); });
