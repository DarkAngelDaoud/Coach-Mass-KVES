#!/usr/bin/env node
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const repo = path.resolve(__dirname, '..');
const rd = f => { try { return fs.readFileSync(path.join(repo, f)); } catch { return null; } };
const pubBuf = rd('kves-cle-publique.txt');
if (!pubBuf) { console.error('ÉCHEC : kves-cle-publique.txt manquant.'); process.exit(1); }
const pubRaw = Buffer.from(pubBuf.toString('utf8').trim(), 'base64url');
if (pubRaw.length !== 32) { console.error('ÉCHEC : clé publique invalide.'); process.exit(1); }
const DER = Buffer.from('302a300506032b6570032100', 'hex');
const key = crypto.createPublicKey({ key: Buffer.concat([DER, pubRaw]), format: 'der', type: 'spki' });
const txtBuf = rd('SIGNATURE-KVES.txt'), sigBuf = rd('SIGNATURE-KVES.sig');
if (!txtBuf || !sigBuf || !sigBuf.toString('utf8').trim()) {
  console.error('ÉCHEC : SIGNATURE-KVES.txt ou SIGNATURE-KVES.sig manquant ou vide.');
  process.exit(1);
}
const sig = Buffer.from(sigBuf.toString('utf8').trim(), 'base64url');
if (!crypto.verify(null, txtBuf, key, sig)) {
  console.error('ÉCHEC : la signature ne correspond pas à la clé publique.');
  process.exit(1);
}
const entries = [];
for (const line of txtBuf.toString('utf8').split(/\r?\n/)) {
  const m = line.match(/^([0-9a-f]{64})  (\S.*)$/);
  if (m) entries.push({ h: m[1], p: m[2] });
}
if (!entries.length) { console.error('ÉCHEC : aucune empreinte trouvée dans SIGNATURE-KVES.txt.'); process.exit(1); }
let bad = 0;
for (const f of entries) {
  const b = rd(f.p);
  const h = b ? crypto.createHash('sha256').update(b).digest('hex') : null;
  if (h !== f.h) { console.error('MODIFIÉ ou absent : ' + f.p); bad++; }
}
if (bad) { console.error('ÉCHEC : ' + bad + ' fichier(s) modifié(s) ou absent(s).'); process.exit(1); }
const fp = crypto.createHash('sha256').update(pubRaw).digest('hex').slice(0, 16).toUpperCase().replace(/(.{4})(?=.)/g, '$1 ');
console.log('Signature valide : ' + entries.length + ' fichiers, clé ' + fp);
