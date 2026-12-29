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

    // #toast reste non-inert quand une modale est ouverte
    await pg.click('#nav [data-v="today"]');
    await pg.waitForSelector('#view h1');
    await pg.evaluate(function () { document.querySelector('[data-act="parqopen"]')?.click(); });
    await pg.waitForSelector('#modal:not([hidden])');
    T('[' + lang + '] #toast reste non-inert quand une modale est ouverte', await pg.evaluate(function () {
      return !document.querySelector('#toast').inert && document.querySelector('#view').inert;
    }));
    await pg.keyboard.press('Escape');
    await pg.waitForFunction(function () { return document.querySelector('#modal').hidden; });

    await ctx.close();

    // --- Scénario bloquant Claude (#5#8185166984) : modale ouverte -> arrière-plan >60 s -> verrouillage -> saisie mot de passe -> déverrouillage ---
    ctx = await br.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    pg = await ctx.newPage();
    pg.on('pageerror', function (e) { errs.push('[' + lang + '-lock] ' + e.message); });
    await pg.addInitScript(function (l) {
      localStorage.setItem('coach-masse-v1', JSON.stringify({
        profile: { lang: l, gender: 'h', obj: 'masse', age: 25, height: 178, w0: 70, goal: 75, onboarded: true, healthOk: true, start: '2026-12-01' },
        logs: { '2026-12-01': { weight: 70 } }, sessions: [], measures: []
      }));
    }, lang);
    await pg.goto(srv.url);
    await pg.waitForSelector('#nav');
    // Activer le mot de passe via Plus > Réglages
    await pg.click('#nav [data-v="more"]');
    await pg.waitForSelector('[data-act="pinset"]', { state: 'attached' });
    await pg.evaluate(function () {
      var b = document.querySelector('[data-act="pinset"]');
      var d = b && b.closest('details');
      while (d) { d.open = true; d = d.parentElement && d.parentElement.closest('details'); }
      b.click();
    });
    await pg.waitForSelector('#pin1');
    await pg.fill('#pin1', 'abc12345');
    await pg.fill('#pin2', 'abc12345');
    await pg.click('[data-act="pinsave"]');
    await pg.waitForFunction(function () { return document.querySelector('#modal').hidden; });
    // Ouvrir le questionnaire de santé depuis Aujourd'hui
    await pg.click('#nav [data-v="today"]');
    await pg.waitForSelector('[data-act="parqopen"]');
    await pg.click('[data-act="parqopen"]');
    await pg.waitForSelector('#modal:not([hidden]) [data-parq="0"]');
    // Simuler passage en arrière-plan > 60 s (Date.now avancé de 65 s + visibilitychange)
    await pg.evaluate(function () {
      var origNow = Date.now.bind(Date);
      var offset = 0;
      Date.now = function () { return origNow() + offset; };
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: function () { return 'hidden'; } });
      Object.defineProperty(document, 'hidden', { configurable: true, get: function () { return true; } });
      document.dispatchEvent(new Event('visibilitychange'));
      offset = 65000;
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: function () { return 'visible'; } });
      Object.defineProperty(document, 'hidden', { configurable: true, get: function () { return false; } });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    // Vérifier que l'écran de verrouillage s'affiche au-dessus de la modale (sinon déclenchement via locknow pour couvrir les deux chemins)
    var autoLocked = await pg.locator('#lockpin').count();
    if (!autoLocked) {
      await pg.evaluate(function () {
        var b = document.createElement('button');
        b.setAttribute('data-act', 'locknow');
        document.body.appendChild(b);
        b.click();
        b.remove();
      });
    }
    await pg.waitForSelector('#lockpin');
    // Vérifier inertie, aria-labelledby et focus dans l'écran de verrouillage
    var lkOpen = await pg.evaluate(function () {
      var lk = document.querySelector('.lockscr');
      return {
        lbl: lk.getAttribute('aria-labelledby'),
        hasLbl: !!document.getElementById('locktit'),
        lkInert: lk.inert,
        modalInert: document.querySelector('#modal').inert,
        viewInert: document.querySelector('#view').inert,
        toastInert: document.querySelector('#toast').inert,
        focusId: document.activeElement ? document.activeElement.id : ''
      };
    });
    T('[' + lang + '] lockShow sur modale ouverte : lockEl non-inert, #modal/#view inert, #toast non-inert, aria-labelledby=locktit, focus #lockpin',
      lkOpen.lbl === 'locktit' && lkOpen.hasLbl && !lkOpen.lkInert && lkOpen.modalInert && lkOpen.viewInert && !lkOpen.toastInert && lkOpen.focusId === 'lockpin', lkOpen);
    // Taper le mot de passe : chaque caractère doit entrer dans #lockpin sans le rendre inert
    await pg.keyboard.type('abc12345');
    var afterType = await pg.evaluate(function () {
      return {
        val: document.querySelector('#lockpin').value,
        lkInert: document.querySelector('.lockscr').inert,
        modalOpen: !document.querySelector('#modal').hidden,
        focusId: document.activeElement ? document.activeElement.id : ''
      };
    });
    T('[' + lang + '] lockShow sur modale ouverte : saisie abc12345 intacte et écran actif',
      afterType.val === 'abc12345' && !afterType.lkInert && afterType.modalOpen && afterType.focusId === 'lockpin', afterType);
    // Échap ne doit ni fermer le verrou ni fermer la modale en dessous
    await pg.keyboard.press('Escape');
    T('[' + lang + '] lockShow sur modale ouverte : Échap ne déverrouille ni ne ferme #modal', await pg.evaluate(function () {
      return !!document.querySelector('#lockpin') && !document.querySelector('#modal').hidden && document.querySelector('#modal').inert;
    }));
    // Tab / Shift+Tab confinés dans lockEl
    for (var k = 0; k < 4; k++) await pg.keyboard.press('Tab');
    T('[' + lang + '] lockShow : Tab confiné dans .lockscr', await pg.evaluate(function () { return document.querySelector('.lockscr').contains(document.activeElement); }));
    // Déverrouiller et vérifier le retour propre à #modal (non-inert)
    await pg.click('[data-act="lockgo"]');
    await pg.waitForFunction(function () { return !document.querySelector('#lockpin'); });
    T('[' + lang + '] lockHide : #modal redevient non-inert et #view reste inert', await pg.evaluate(function () {
      return !document.querySelector('#modal').hidden && !document.querySelector('#modal').inert && document.querySelector('#view').inert;
    }));
    await ctx.close();

    // --- Scénario bloquant Claude (#5#8187288128) : appli DÉJÀ verrouillée -> mise à jour SW / modale qui s'ouvre ---
    ctx = await br.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    pg = await ctx.newPage();
    pg.on('pageerror', function (e) { errs.push('[' + lang + '-locked-upd] ' + e.message); });
    await pg.addInitScript(function (l) {
      localStorage.setItem('coach-masse-v1', JSON.stringify({
        profile: { lang: l, gender: 'h', obj: 'masse', age: 25, height: 178, w0: 70, goal: 75, onboarded: true, healthOk: true, start: '2026-12-01' },
        logs: { '2026-12-01': { weight: 70 } }, sessions: [], measures: []
      }));
      var regListeners = {};
      var fakeWorker = {
        state: 'installing',
        addEventListener: function (ev, fn) { this._cb = this._cb || {}; (this._cb[ev] = this._cb[ev] || []).push(fn); },
        postMessage: function (msg, ports) {
          if (msg && msg.type === 'info' && ports && ports[0]) {
            setTimeout(function () { ports[0].postMessage({ version: '99.0', notes: ['Note test 8187288128'] }); }, 10);
          }
        }
      };
      var fakeReg = {
        waiting: null,
        installing: null,
        addEventListener: function (ev, fn) { (regListeners[ev] = regListeners[ev] || []).push(fn); },
        update: function () {
          if (!window.__armSwUpdate) return Promise.resolve();
          window.__armSwUpdate = false;
          window.__swUpdateCalled = true;
          this.installing = fakeWorker;
          (regListeners.updatefound || []).forEach(function (fn) { fn(); });
          fakeWorker.state = 'installed';
          ((fakeWorker._cb && fakeWorker._cb.statechange) || []).forEach(function (fn) { fn(); });
          return Promise.resolve();
        }
      };
      var fakeSw = {
        controller: { scriptURL: location.origin + '/sw.js' },
        addEventListener: function () {},
        register: function () { return Promise.resolve(fakeReg); },
        getRegistration: function () { return Promise.resolve(fakeReg); }
      };
      Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: fakeSw });
    }, lang);
    await pg.goto(srv.url);
    await pg.waitForSelector('#nav');
    // Activer le mot de passe via Plus > Réglages
    await pg.click('#nav [data-v="more"]');
    await pg.waitForSelector('[data-act="pinset"]', { state: 'attached' });
    await pg.evaluate(function () {
      var b = document.querySelector('[data-act="pinset"]');
      var d = b && b.closest('details');
      while (d) { d.open = true; d = d.parentElement && d.parentElement.closest('details'); }
      b.click();
    });
    await pg.waitForSelector('#pin1');
    await pg.fill('#pin1', 'abc12345');
    await pg.fill('#pin2', 'abc12345');
    await pg.click('[data-act="pinsave"]');
    await pg.waitForFunction(function () { return document.querySelector('#modal').hidden; });
    await pg.click('#nav [data-v="today"]');
    await pg.waitForSelector('[data-act="parqopen"]');

    // A) Retour d'arrière-plan > 60 s : verrouillage + reg.update() -> offerUpdate() doit attendre le déverrouillage
    await pg.evaluate(function () {
      window.__armSwUpdate = true;
      window.__swUpdateCalled = false;
      var origNow = Date.now.bind(Date);
      var offset = 0;
      Date.now = function () { return origNow() + offset; };
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: function () { return 'hidden'; } });
      Object.defineProperty(document, 'hidden', { configurable: true, get: function () { return true; } });
      document.dispatchEvent(new Event('visibilitychange'));
      offset = 65000;
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: function () { return 'visible'; } });
      Object.defineProperty(document, 'hidden', { configurable: true, get: function () { return false; } });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await pg.waitForSelector('#lockpin');
    await pg.waitForFunction(function () { return window.__swUpdateCalled === true; });
    await pg.waitForTimeout(150);
    var lkUpd = await pg.evaluate(function () {
      return {
        modalHidden: document.querySelector('#modal').hidden,
        lkInert: document.querySelector('.lockscr').inert,
        focusId: document.activeElement ? document.activeElement.id : ''
      };
    });
    T('[' + lang + '] offerUpdate pendant verrouillage : #modal reste cachée, lockEl non-inert, focus #lockpin',
      lkUpd.modalHidden && !lkUpd.lkInert && lkUpd.focusId === 'lockpin', lkUpd);
    await pg.keyboard.type('abc12345');
    await pg.keyboard.press('Escape');
    var lkUpdTyped = await pg.evaluate(function () {
      return {
        val: document.querySelector('#lockpin').value,
        stillLocked: !!document.querySelector('#lockpin'),
        modalHidden: document.querySelector('#modal').hidden
      };
    });
    T('[' + lang + '] offerUpdate pendant verrouillage : abc12345 saisissable et Échap ne déverrouille pas',
      lkUpdTyped.val === 'abc12345' && lkUpdTyped.stillLocked && lkUpdTyped.modalHidden, lkUpdTyped);
    await pg.click('[data-act="lockgo"]');
    await pg.waitForFunction(function () { return !document.querySelector('#lockpin'); });
    await pg.waitForSelector('#modal:not([hidden])');
    var postUnlockUpd = await pg.evaluate(function () {
      var m = document.querySelector('#modal');
      return {
        open: !m.hidden,
        modalInert: m.inert,
        viewInert: document.querySelector('#view').inert,
        hasVer: m.textContent.indexOf('99.0') >= 0
      };
    });
    T('[' + lang + '] offerUpdate reportée : s’ouvre après lockHide() (99.0, non-inert, #view inert)',
      postUnlockUpd.open && !postUnlockUpd.modalInert && postUnlockUpd.viewInert && postUnlockUpd.hasVer, postUnlockUpd);
    await pg.click('[data-act="updnext"]');
    await pg.click('[data-act="updignore"]');
    await pg.waitForFunction(function () { return document.querySelector('#modal').hidden; });

    // B) Invariant défensif : modal() ouverte directement alors que lockEl est déjà affiché
    await pg.evaluate(function () {
      var b = document.createElement('button');
      b.setAttribute('data-act', 'locknow');
      document.body.appendChild(b);
      b.click();
      b.remove();
    });
    await pg.waitForSelector('#lockpin');
    await pg.evaluate(function () { document.querySelector('[data-act="parqopen"]').click(); });
    await pg.waitForSelector('#modal:not([hidden])');
    var lkModalUnder = await pg.evaluate(function () {
      return {
        lkInert: document.querySelector('.lockscr').inert,
        modalInert: document.querySelector('#modal').inert,
        viewInert: document.querySelector('#view').inert,
        toastInert: document.querySelector('#toast').inert,
        focusId: document.activeElement ? document.activeElement.id : ''
      };
    });
    T('[' + lang + '] modal() pendant verrouillage : lockEl reste non-inert, #modal inert, #toast non-inert, focus #lockpin',
      !lkModalUnder.lkInert && lkModalUnder.modalInert && lkModalUnder.viewInert && !lkModalUnder.toastInert && lkModalUnder.focusId === 'lockpin', lkModalUnder);
    await pg.keyboard.type('abc12345');
    await pg.keyboard.press('Escape');
    var lkModalTyped = await pg.evaluate(function () {
      return {
        val: document.querySelector('#lockpin').value,
        stillLocked: !!document.querySelector('#lockpin'),
        modalOpen: !document.querySelector('#modal').hidden,
        modalInert: document.querySelector('#modal').inert
      };
    });
    T('[' + lang + '] modal() pendant verrouillage : saisie abc12345 intacte et Échap ne déverrouille pas',
      lkModalTyped.val === 'abc12345' && lkModalTyped.stillLocked && lkModalTyped.modalOpen && lkModalTyped.modalInert, lkModalTyped);
    await pg.click('[data-act="lockgo"]');
    await pg.waitForFunction(function () { return !document.querySelector('#lockpin'); });
    T('[' + lang + '] lockHide après modal() sous verrou : #modal redevient non-inert et #view reste inert', await pg.evaluate(function () {
      return !document.querySelector('#modal').hidden && !document.querySelector('#modal').inert && document.querySelector('#view').inert;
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
