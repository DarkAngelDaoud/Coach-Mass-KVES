/* © KVES · Coach-Mass-KVES : construit app.js depuis app.source.js et met à jour les empreintes.
   Préparation (une fois) : cd tests && npm ci   (terser et Playwright, versions figées dans tests/package-lock.json)
   Usage : NODE_PATH=tests/node_modules node build.js          (écrit app.js et SIGNATURE-KVES.txt)
           NODE_PATH=tests/node_modules node build.js --check  (vérifie seulement, sans rien écrire) */
var fs = require('fs'), path = require('path'), crypto = require('crypto');
function at(f) { return path.join(__dirname, f); }
function rd(f) { return fs.readFileSync(at(f), 'utf8'); }

(async function () {
  var terser = require('terser'), check = process.argv.indexOf('--check') >= 0;
  var src = rd('app.source.js');
  var app = (await terser.minify(src, { compress: { passes: 2 }, format: { comments: false } })).code;
  var version = (src.match(/var VERSION = '([^']+)'/) || [])[1];
  if (!version) throw new Error('VERSION introuvable dans app.source.js');

  function parseSwFiles(swTxt) {
    var m = swTxt.match(/var FILES\s*=\s*\[([^\]]+)\]/);
    if (!m) throw new Error('Liste FILES introuvable dans sw.js');
    var seen = {}, list = [];
    (m[1].match(/['"]([^'"]+)['"]/g) || []).forEach(function (q) {
      var f = q.slice(1, -1).replace(/^\.\//, '');
      if (f && !seen[f]) { seen[f] = true; list.push(f); }
    });
    if (!list.length) throw new Error('Liste FILES vide dans sw.js');
    return list;
  }

  var oldSig = rd('SIGNATURE-KVES.txt');
  var eol = oldSig.indexOf('\r\n') >= 0 ? '\r\n' : '\n';
  var swFiles = parseSwFiles(rd('sw.js'));
  var seenSig = {}, headerLines = [], sigEntries = [];
  oldSig.replace(/\r?\n$/, '').split(/\r?\n/).forEach(function (line) {
    var m = line.match(/^[0-9a-f]{64}  (.+)$/);
    if (!m) { headerLines.push(line.replace(/(· version )[0-9.]+/, '$1' + version)); return; }
    var f = m[1];
    if (seenSig[f]) return;
    seenSig[f] = true;
    sigEntries.push(f);
  });
  var missing = swFiles.filter(function (f) { return !seenSig[f]; }).sort(function (a, b) { return a.localeCompare(b, 'en'); });
  sigEntries = sigEntries.concat(missing);
  var hashLines = sigEntries.map(function (f) {
    var data = f === 'app.js' ? Buffer.from(app) : fs.readFileSync(at(f));
    return crypto.createHash('sha256').update(data).digest('hex') + '  ' + f;
  });
  var sig = headerLines.concat(hashLines).join(eol) + eol;

  var changed = [];
  if (app !== rd('app.js')) changed.push('app.js');
  if (sig !== oldSig) changed.push('SIGNATURE-KVES.txt');
  if (!changed.length) return console.log('Version ' + version + ' : tout est à jour.');
  if (check) {
    if (missing.length) console.error('Fichiers sw.js FILES absents de SIGNATURE-KVES.txt : ' + missing.join(', '));
    console.error('Pas à jour : ' + changed.join(', ') + '. Lance : node build.js');
    process.exit(1);
  }
  fs.writeFileSync(at('app.js'), app);
  fs.writeFileSync(at('SIGNATURE-KVES.txt'), sig);
  console.log('Version ' + version + ' : mis à jour : ' + changed.join(', '));
  if (changed.indexOf('SIGNATURE-KVES.txt') >= 0) console.log('IMPORTANT : signe à nouveau la version avec ton outil privé (SIGNATURE-KVES.sig n\'est plus valable).');
})().catch(function (e) { console.error('Échec : ' + e.message); process.exit(1); });
