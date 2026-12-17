# Architecture · Coach-Mass-KVES (© KVES)

Application web installable (PWA), hors ligne, sans serveur ni dépendance d'exécution. Les données restent dans le téléphone. Scripts classiques (pas de module) partagés dans une même portée.

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | Page unique, CSP stricte (`default-src 'self'`, pas de style ni de script en ligne), métadonnées de partage |
| `theme-init.js` | Applique le thème (clair/sombre) avant l'affichage, pour éviter un flash |
| `avis-config.js` | Clé publique de la Boîte à avis (messages chiffrés) et contacts |
| `langues.js` | Textes : français (référence) → anglais, arabe, darija (écriture latine) |
| `donnees.js` | Données fixes `window.CM_DATA` : exercices, figures animées, repas, courses, muscles |
| `app.source.js` | Code de l'application, lisible, c'est LE fichier à modifier |
| `app.js` | Généré par `node build.js` (minifié par terser) : ne jamais le modifier à la main |
| `styles.css` | Styles, thèmes, paysage, impression |
| `sw.js` | Service worker : cache, mise à jour sur acceptation, rappels |
| `version.json` | Version et notes affichées à la mise à jour |
| `SIGNATURE-KVES.txt/.sig`, `kves-cle-publique.txt` | Empreintes SHA-256 des fichiers + signature (clé privée gardée par KVES) |
| `securite.js`, `tests/run.js` | Contrôle de sécurité et tests automatiques |

Ordre de chargement : `theme-init.js` (en-tête) → `avis-config.js` → `langues.js` → `donnees.js` → `app.js`. Si `donnees.js` manque, l'application affiche un message de réinstallation au lieu de planter.

## Cycle d'une version
1. Modifier `app.source.js` (et `donnees.js`, `styles.css`, `langues.js` si besoin).
2. Mettre à jour `VERSION` (app.source.js), `CACHE` (sw.js), `version.json`, `README.md`, `MISE-A-JOUR.txt`.
3. `cd tests && npm ci && cd ..` (une fois : installe terser et Playwright aux versions de `tests/package-lock.json`, suivies par Dependabot), puis `NODE_PATH=tests/node_modules node build.js` : écrit `app.js` et recalcule les empreintes de `SIGNATURE-KVES.txt`. `node build.js --check` vérifie sans écrire (la CI le lance à chaque modification).
4. `node tests/run.js` : lance un serveur local et pilote Chromium (Playwright). Environ 4 minutes, plus de 400 vérifications.
5. Signer avec l'outil privé KVES (`SIGNATURE-KVES.sig`), puis publier. Ne jamais publier si le `.sig` ne correspond pas à `SIGNATURE-KVES.txt`.

## Données
Un seul objet `D` (profil `D.profile`, `logs` par date, `measures`, `sessions`, `levels`, `avis`), enregistré en JSON dans `localStorage['coach-masse-v1']`. `SCHEMA` et `MIGR` convertissent les anciennes données. Tout ce qui est lu (stockage, sauvegarde importée) passe par `cleanProfile`/`cleanV` : types forcés, clés sûres, tailles limitées.
- Sauvegardes : copies automatiques dans IndexedDB (`bkSnap`, `bkAuto`), export/import de fichier (option de mot de passe).
- Copie de sécurité : `safePut` écrit une copie dans le cache `coach-masse-safe` (restaurée si le stockage est effacé), `safeWipe` l'efface avec les données.
- Format 2 (20.3) : chaque séance a un `uid` (pour les séances d'avant, calculé sur leur contenu par `sessHash`, donc identique sur deux appareils) et `D.meta` garde la date de modification de chaque élément (`s` séances, `del` séances supprimées, `l` champs du suivi par jour, `p` profil, `lv` niveaux). `save()` appelle `stamp()`, qui compare avec l'empreinte du dernier enregistrement (`SNAP`, `snapOf`) ; un remplacement complet de `D` (import, restauration, effacement) repart d'une nouvelle empreinte sans marquer de suppressions.
- Fusion (`mergeInto`) : réunion des séances par `uid` (une suppression plus récente l'emporte), suivi du jour et profil champ par champ (le plus récent gagne, `NOSYNC` exclut les champs propres à l'appareil), mesures et avis réunis. Utilisée par « Recevoir et fusionner », par « Importer > Fusionner », et entre fenêtres : `save()` fusionne d'abord si le jeton `coach-masse-v1-w` a été changé par une autre fenêtre ; l'événement `storage` fusionne en direct.
- Mises à jour : `preUpdSnap` fait une copie (`kind: 'maj'`) avant d'accepter une mise à jour ; les données d'une ancienne version sont copiées telles quelles avant conversion (`RAW_MIG`). `forceUpd` (À propos) interroge `version.json` sans cache (le service worker laisse passer les requêtes `no-store`) puis installe la nouvelle version.
- Copie automatique dans un fichier (ordinateur) : File System Access, lien et clé AES non exportable dans IndexedDB `coach-masse-fichier` (`fsLoad`, `fsWrite`, `fsCard`).
- Verrouillage et chiffrement (20.4) : mot de passe local, écran `lockShow`, écran d'ouverture `introShow`. `coach-masse-pin-v1` garde l'enveloppe `{v:2, s, it, iv, k}` : PBKDF2-SHA256 (600 000) du mot de passe → clé qui chiffre la clé des données `VK` (AES-256-GCM, non exportable). Avec un mot de passe, tout texte stocké est une enveloppe `{"cmE":1,w,iv,ct}` (`vEnc`/`vDec`, `isEnv`) qui recopie `w` : données (`storeWrite`, écritures chiffrées dans l'ordre via `VQ`), copie de sécurité (`enc`), copies `bkSnap` ; les photos sont stockées `{iv, eb}` (`phSeal`/`phOpen`). Au démarrage, des données chiffrées restent dans `ENC_RAW` (aucune écriture) jusqu'au déverrouillage (`vOpen`, puis `vAfter`). `vStart`/`vStop` activent ou retirent le chiffrement et réécrivent toutes les copies (`vReseal`). Sans mot de passe (20.6), la clé d'appareil (`dkGet`, base `coach-masse-dk`, non exportable) produit des enveloppes `{"cmE":2,iv,ct}` ; `vStop` obtient cette clé avant de retirer le mot de passe. Un ancien verrou (empreinte seule) est converti au premier déverrouillage.

## Affichage
- `render()` reconstruit l'écran courant : `view.innerHTML = map[tab]()` avec les onglets `today`, `train`, `meals`, `track`, `history`, `more` et les sous-écrans (`manuel`, `settings`, `avis`, `sources`, `sante`…). L'état d'écran est la variable `tab`. Les clics passent par une délégation d'événements (`data-act`).
- Toute donnée affichée passe par `esc()`. Les affectations `innerHTML` sont comptées par `securite.js` : en ajouter une fait échouer le contrôle (préférer `createElement`).
- Pas de style en ligne (CSP) : largeurs dynamiques via `data-w`/`data-d` appliquées par `applyDyn`.
- Boucles : `frame` (requestAnimationFrame, 33 ms) anime les figures ; `R.timer` rythme la séance ; `rmCheck` (30 s) gère les rappels ; `MutationObserver` traduit les textes ajoutés. Aucune de ces boucles ne doit appeler `render()` en continu (voir `tests/run.js`, test anti-boucle).

## Séance et animations
`startSession` ouvre le lecteur de séance (voix, minuteur, métronome, repos). Les exercices (`EX`) et leurs dessins (`FIGS`) sont dans `donnees.js` : deux poses `a`/`b` (polylignes, tête, accessoires, segments `hl` surlignés). `animSvg` interpole les poses ; `mannequinSvg` dessine le mannequin face/dos avec les muscles sollicités (`pulseFront` les fait pulser). Les 11 groupes musculaires sont dans `MUSCLE_NAMES`.

## Illustrations (20.0)
Section « illustrations » de `app.source.js`, tout en SVG généré, sans image externe (CSP inchangée) :
- `CAST` : 8 personnages illustratifs originaux (couleur du mannequin `c`, fond `bg`, peau, coiffure). `avatarSvg(clé, 'sm'|'lg')` dessine l'avatar rond.
- `companion()` : partenaire affiché dans la carte du coach (Aujourd'hui), d'après `CAST_OBJ` (objectif × genre), avec la pastille d'objectif `objBadge` (↑ masse, ↓ perte, ✦ tonification, = maintien).
- `castFor(id)` : personnage qui montre un exercice (`CAST_EX`, sinon rotation `CAST_ROT`). La classe `cast-<clé>` posée sur le dessin fixe les couleurs CSS `--mc` (corps) et `--sk` (tête) du mannequin et des muscles.
- `FOOD`, `foodIco(k)`, `foodIcons(shop)` : émojis d'aliments (rendus par la police d'émojis du téléphone, comme dans les vidéos KVES) indexés sur les clés de courses (`SHOPN`) ; les repas transmettent leur `shop` via `slotMeal`.
Les noms des personnages ne se traduisent pas ; les autres textes ajoutés réutilisent des traductions existantes (« Repos », « {1} séries »).

## Textes et langues
La phrase française est la clé. `langues.js` associe chaque phrase à sa traduction (blocs `X`, motifs `PT` avec `{1}`, `{2}`). `trText` traduit à la volée les nœuds de texte du DOM. Ajouter un texte = l'écrire en français dans le code puis ajouter ses 3 traductions ; les tests signalent les oublis.

## Mise à jour et hors ligne
`sw.js` met en cache tous les fichiers listés dans `FILES` (tout ou rien) et sert « cache d'abord ». Une nouvelle version s'installe en attente et ne remplace l'ancienne que si la personne accepte (`skip`). L'annonce et le choix (mettre à jour ou ignorer) passent par `PEND`/`ACCEPT` et `version.json` ; `checkUpdate` affiche les nouveautés après une mise à jour. Penser à changer `CACHE` à chaque version.

## Sécurité et confidentialité
- CSP stricte, aucune requête vers un serveur tiers, aucune bibliothèque externe.
- Intégrité : l'application recalcule les empreintes de ses fichiers et vérifie la signature Ed25519 avec `kves-cle-publique.txt` (état affiché dans Plus, `sigRun`).
- Boîte à avis : messages chiffrés (ECDH P-256) avec la clé publique de `avis-config.js`, envoyés par e-mail ou WhatsApp, lisibles seulement par KVES.
- `node securite.js` contrôle : pas de dépendance publiée, pas de `eval`, comptage des `innerHTML`, CSP, fichiers publics autorisés.

## Tests
`tests/run.js` crée des profils d'essai, pilote l'interface (viewport mobile, paysage, thèmes, langues) et vérifie calculs, écrans, sauvegardes, verrouillage, mise à jour, accessibilité et sécurité. Chaque ligne `t('nom', condition)` compte pour une vérification. Un échec affiche `ECHEC : nom`.
