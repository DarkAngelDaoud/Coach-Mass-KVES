// © KVES · Coach-Mass-KVES : tests accessibilité clavier (FR LTR et AR RTL), confinement Tab/Shift+Tab, inert, ARIA, QR, verrou, 3 états showOnboarding.
var http = require('http'), fs = require('fs'), path = require('path');
var pw = require('playwright');
var ROOT = path.join(__dirname, '..');
var MIME = { '.html': 'text/html;charset=utf-8', '.js': 'application/javascript;charset=utf-8', '.css': 'text/css;charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain;charset=utf-8' };

var ok = 0, fails = 0;
function T(name, cond, extra) {
  if (cond) { ok++; console.log('OK  ' + name); }
  else { fails++; console.error('FAIL ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); }
}

function serve() {
  return new Promise(function (resolve) {
    var srv = http.createServer(function (req, res) {
      var u = decodeURIComponent(req.url.split('?')[0]);
      if (u === '/') u = '/index.html';
      var fp = path.join(ROOT, path.normalize(u));
      if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(fp).pipe(res);
    });
    srv.listen(0, '127.0.0.1', function () { resolve({ server: srv, url: 'http://127.0.0.1:' + srv.address().port + '/' }); });
  });
}

(async function () {
  var srv = await serve();
  var br = await pw.chromium.launch();
  var errs = [];

  async function runLang(lang) {
    // --- État 1 : Premier lancement obligatoire (OB.fresh === true) ---
    var ctx = await br.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    var pg = await ctx.newPage();
    pg.on('pageerror', function (e) { errs.push('[' + lang + '-fresh] ' + e.message); });
    if (lang !== 'fr') {
      await pg.addInitScript(function (l) {
        localStorage.setItem('coach-masse-v1', JSON.stringify({ profile: { lang: l } }));
      }, lang);
    }
    await pg.goto(srv.url);
    await pg.waitForSelector('#modal:not([hidden]) .onb');
    var fInfo = await pg.evaluate(function () {
      var m = document.querySelector('#modal'), req = document.querySelector('#obReqNote');
      return {
        dir: getComputedStyle(document.documentElement).direction,
        lbl: m.getAttribute('aria-labelledby'),
        hasLbl: !!document.getElementById(m.getAttribute('aria-labelledby')),
        desc: m.getAttribute('aria-describedby'),
        reqTxt: req ? req.textContent.trim() : '',
        viewInert: document.querySelector('#view').inert,
        navInert: document.querySelector('#nav').inert,
        inModal: m.contains(document.activeElement),
        hasCloseBtn: !!m.querySelector('[data-act="modalclose"]')
      };
    });
    T('[' + lang + '] fresh : direction ' + (lang === 'ar' ? 'rtl' : 'ltr'), fInfo.dir === (lang === 'ar' ? 'rtl' : 'ltr'), fInfo.dir);
    T('[' + lang + '] fresh : aria-labelledby + aria-describedby=obReqNote + inert arrière-plan', fInfo.lbl && fInfo.hasLbl && fInfo.desc === 'obReqNote' && fInfo.reqTxt.length > 20 && fInfo.viewInert && fInfo.navInert && fInfo.inModal && !fInfo.hasCloseBtn, fInfo);
    if (lang === 'ar') T('[ar] fresh : explication obligatoire traduite en arabe', /[\u0600-\u06FF]/.test(fInfo.reqTxt), fInfo.reqTxt);
    // Tab / Shift+Tab confinés
    await pg.keyboard.press('Shift+Tab');
    T('[' + lang + '] fresh : Shift+Tab confiné dans #modal', await pg.evaluate(function () { return document.querySelector('#modal').contains(document.activeElement); }));
    for (var i = 0; i < 12; i++) await pg.keyboard.press('Tab');
    T('[' + lang + '] fresh : Tab confiné dans #modal', await pg.evaluate(function () { return document.querySelector('#modal').contains(document.activeElement); }));
    // Échap ne ferme pas et affiche un message explicatif live
    await pg.keyboard.press('Escape');
    var escFresh = await pg.evaluate(function () {
      var m = document.querySelector('#modal'), msg = document.querySelector('#obEscMsg');
      return { open: !m.hidden, msgVis: !!msg && !msg.hidden, msgTxt: msg ? msg.textContent.trim() : '', inModal: m.contains(document.activeElement) };
    });
    T('[' + lang + '] fresh : Échap ne ferme pas, explique et garde le focus', escFresh.open && escFresh.msgVis && escFresh.msgTxt.length > 10 && escFresh.inModal, escFresh);
    // aria-pressed sur boutons segmentés
    var segCheck = await pg.evaluate(function () {
      var btns = Array.prototype.slice.call(document.querySelectorAll('[data-act="obg"]'));
      return {
        allAttr: btns.every(function (b) { return b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-pressed') === 'false'; }),
        oneTrue: btns.filter(function (b) { return b.getAttribute('aria-pressed') === 'true'; }).length === 1
      };
    });
    T('[' + lang + '] segHtml : aria-pressed présent et cohérent', segCheck.allAttr && segCheck.oneTrue, segCheck);
    await pg.click('[data-act="obg"][data-v="h"]');
    T('[' + lang + '] segHtml : clic met à jour aria-pressed', await pg.evaluate(function () {
      return document.querySelector('[data-act="obg"][data-v="h"]').getAttribute('aria-pressed') === 'true' &&
             document.querySelector('[data-act="obg"][data-v="n"]').getAttribute('aria-pressed') === 'false';
    }));
    await ctx.close();

    // --- États 2 & 3 : Réouverture propre et réouverture avec modifications (OB.fresh === false) ---
    ctx = await br.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    pg = await ctx.newPage();
    pg.on('pageerror', function (e) { errs.push('[' + lang + '-reopen] ' + e.message); });
    await pg.addInitScript(function (l) {
      localStorage.setItem('coach-masse-v1', JSON.stringify({
        profile: { lang: l, gender: 'h', obj: 'masse', age: 25, height: 178, w0: 70, goal: 75, onboarded: true, healthOk: true, start: '2026-12-01' },
        logs: { '2026-12-01': { weight: 70 } }, sessions: [], measures: []
      }));
    }, lang);
    await pg.goto(srv.url);
    await pg.waitForSelector('#nav');
    // Changement d'onglet : focus sur H1
    await pg.click('#nav [data-v="more"]');
    await pg.waitForSelector('#view h1');
    T('[' + lang + '] onglet more : focus sur H1', await pg.evaluate(function () { return document.activeElement && document.activeElement.tagName === 'H1'; }));
    // Ouvrir le questionnaire depuis Plus > Réglages > Profil
    await pg.click('[data-act="tab"][data-v="settings"]');
    await pg.waitForSelector('[data-act="obopen"]', { state: 'attached' });
    await pg.evaluate(function () {
      var b = document.querySelector('[data-act="obopen"]');
      var d = b && b.closest('details');
      while (d) { d.open = true; d = d.parentElement && d.parentElement.closest('details'); }
      b.focus();
    });
    await pg.keyboard.press('Enter');
    await pg.waitForSelector('#modal:not([hidden]) #ob_age');
    T('[' + lang + '] réouverture propre : pas de #obReqNote, inert arrière-plan', await pg.evaluate(function () {
      return !document.querySelector('#obReqNote') && document.querySelector('#view').inert && document.querySelector('#nav').inert;
    }));
    await pg.keyboard.press('Shift+Tab');
    T('[' + lang + '] réouverture propre : Shift+Tab confiné dans #modal', await pg.evaluate(function () { return document.querySelector('#modal').contains(document.activeElement); }));
    // État 2 : Échap sans modification -> ferme et restaure obopen
    await pg.keyboard.press('Escape');
    await pg.waitForFunction(function () { return document.querySelector('#modal').hidden; });
    T('[' + lang + '] réouverture propre : Échap ferme, retire inert et restaure obopen', await pg.evaluate(function () {
      return !document.querySelector('#view').inert && !document.querySelector('#nav').inert && document.activeElement && document.activeElement.getAttribute('data-act') === 'obopen';
    }));

    // État 3 : Réouverture AVEC modification (#ob_age 25 -> 33)
    await pg.keyboard.press('Enter');
    await pg.waitForSelector('#modal:not([hidden]) #ob_age');
    await pg.fill('#ob_age', '33');
    await pg.keyboard.press('Escape');
    var dirty1 = await pg.evaluate(function () {
      var box = document.querySelector('#obDirtyBox');
      return {
        open: !document.querySelector('#modal').hidden,
        boxVis: !!box && !box.hidden,
        role: box ? box.getAttribute('role') : '',
        focus: document.activeElement ? document.activeElement.getAttribute('data-act') : '',
        age: document.querySelector('#ob_age').value
      };
    });
    T('[' + lang + '] dirty : Échap ne ferme pas, affiche #obDirtyBox (alert), focus obkeep, saisie gardée (33)', dirty1.open && dirty1.boxVis && dirty1.role === 'alert' && dirty1.focus === 'obkeep' && dirty1.age === '33', dirty1);
    // Deuxième Échap : referme l'alerte sans perdre la saisie
    await pg.keyboard.press('Escape');
    T('[' + lang + '] dirty : 2e Échap garde la modale et la saisie (33)', await pg.evaluate(function () {
      return !document.querySelector('#modal').hidden && document.querySelector('#obDirtyBox').hidden && document.querySelector('#ob_age').value === '33';
    }));
    // Clic « Plus tard » en mode dirty -> bloque aussi et montre #obDirtyBox
    await pg.click('[data-act="modalclose"]');
    T('[' + lang + '] dirty : clic Plus tard affiche aussi #obDirtyBox', await pg.evaluate(function () {
      return !document.querySelector('#modal').hidden && !document.querySelector('#obDirtyBox').hidden && document.querySelector('#ob_age').value === '33';
    }));
    // Clic « Continuer la saisie » -> masque #obDirtyBox et garde 33
    await pg.click('[data-act="obkeep"]');
    T('[' + lang + '] dirty : Continuer la saisie masque l’alerte et garde 33', await pg.evaluate(function () {
      return !document.querySelector('#modal').hidden && document.querySelector('#obDirtyBox').hidden && document.querySelector('#ob_age').value === '33';
    }));
    // Clic « Abandonner les modifications » après Échap -> ferme sans sauver 33, restaure obopen
    await pg.keyboard.press('Escape');
    await pg.click('[data-act="obdiscard"]');
    await pg.waitForFunction(function () { return document.querySelector('#modal').hidden; });
    var afterDiscard = await pg.evaluate(function () {
      return {
        ageSaved: window.__coach.D().profile.age,
        focus: document.activeElement ? document.activeElement.getAttribute('data-act') : '',
        viewInert: document.querySelector('#view').inert
      };
    });
    T('[' + lang + '] dirty : Abandonner ferme, n’écrit pas 33 et restaure obopen', afterDiscard.ageSaved === 25 && afterDiscard.focus === 'obopen' && !afterDiscard.viewInert, afterDiscard);

    // Changement d'un bouton segmenté (obg) marque aussi le formulaire comme modifié
    await pg.click('[data-act="obopen"]');
    await pg.waitForSelector('#modal:not([hidden]) [data-act="obg"][data-v="f"]');
    await pg.click('[data-act="obg"][data-v="f"]');
    await pg.keyboard.press('Escape');
    T('[' + lang + '] dirty (segHtml obg) : Échap affiche #obDirtyBox', await pg.evaluate(function () {
      return !document.querySelector('#modal').hidden && !document.querySelector('#obDirtyBox').hidden;
    }));
    await pg.click('[data-act="obdiscard"]');
    await pg.waitForFunction(function () { return document.querySelector('#modal').hidden; });

    // QR plein écran depuis Plus > Partager : role=dialog, aria-modal=true, inert, bouton Fermer, Tab trap, Escape + restore
    await pg.click('#nav [data-v="more"]');
    await pg.waitForSelector('[data-act="qrshow"]', { state: 'attached' });
    await pg.evaluate(function () {
      var b = document.querySelector('[data-act="qrshow"]');
      var d = b && b.closest('details');
      while (d) { d.open = true; d = d.parentElement && d.parentElement.closest('details'); }
      b.focus();
    });
    await pg.keyboard.press('Enter');
    await pg.waitForSelector('.qrfull');
    var qrInfo = await pg.evaluate(function () {
      var q = document.querySelector('.qrfull');
      return {
        role: q.getAttribute('role'),
        modal: q.getAttribute('aria-modal'),
        viewInert: document.querySelector('#view').inert,
        inQr: q.contains(document.activeElement),
        cls: document.activeElement ? document.activeElement.className : ''
      };
    });
    T('[' + lang + '] qrFull : dialog/aria-modal, inert, focus sur bouton Fermer', qrInfo.role === 'dialog' && qrInfo.modal === 'true' && qrInfo.viewInert && qrInfo.inQr && qrInfo.cls.indexOf('qrfullclose') >= 0, qrInfo);
    await pg.keyboard.press('Tab');
    T('[' + lang + '] qrFull : Tab reste confiné dans .qrfull', await pg.evaluate(function () { return document.querySelector('.qrfull').contains(document.activeElement); }));
    await pg.keyboard.press('Escape');
    await pg.waitForFunction(function () { return !document.querySelector('.qrfull'); });
    T('[' + lang + '] qrFull : Échap ferme, retire inert et restaure qrshow', await pg.evaluate(function () {
      return !document.querySelector('#view').inert && document.activeElement && document.activeElement.getAttribute('data-act') === 'qrshow';
    }));
    // Entrée sur le bouton Fermer
    await pg.keyboard.press('Enter');
    await pg.waitForSelector('.qrfullclose');
    await pg.keyboard.press('Enter');
    await pg.waitForFunction(function () { return !document.querySelector('.qrfull'); });
    T('[' + lang + '] qrFull : Entrée sur Fermer ferme et restaure qrshow', await pg.evaluate(function () {
      return !document.querySelector('#view').inert && document.activeElement && document.activeElement.getAttribute('data-act') === 'qrshow';
    }));

    await ctx.close();
  }

  await runLang('fr');
  await runLang('ar');

  T('aucune erreur JS', errs.length === 0, errs);
  console.log(ok + ' OK, ' + fails + ' échec(s)');
  await br.close();
  srv.server.close();
  process.exit(fails ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(2); });
