# Matrice de compatibilité, d'accessibilité et politique des releases — `Coach-Mass-KVES`

Référence : **Lot P1 PWA** (`KVES-Pilotage-Central` issue `#5`, mission `8167327804`).  
Base vérifiée : `main` = `263f6efb12f434535a7a56cd1f190bf8e3b05a18` (`V21.14`) — date de mesure : **2026-12-28**.  
Périmètre : **PWA uniquement** (aucune conversion Android / TWA / APK / AAB / Capacitor / Play Store).

---

## 1. Résultats des tests automatisés et d'émulation (exécutés le 2026-12-28)

Les tests ci-dessous ont été exécutés localement avec Playwright en mode `headless` sur serveur HTTP local (`127.0.0.1`), **sans appareil physique**.

| Navigateur / moteur | Profil | SW actif | Hors ligne + redémarrage à froid | 3 icônes raccourcis hors ligne | Erreurs console / page hors ligne | Raccourci `?raccourci=seance` | RTL arabe (`360 px`) | `prefers-reduced-motion: reduce` | Débordement horizontal (`360×640`) | `h1` / `img[alt]` / boutons nommés |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Chromium** (`1259`) | Desktop `1280×800` | ✅ | ✅ | `[200, 200, 200]` | **`0` / `0`** | ✅ | — | ✅ (`matchMedia` vrai) | `0 px` | ✅ / `0` sans `alt` / `0` sans nom |
| **Chromium** (`1259`) | Mobile émulé `360×640` | ✅ | ✅ | `[200, 200, 200]` | **`0` / `0`** | ✅ | ✅ (`dir="rtl"`, `lang="ar"`, `h1="اليوم"`, `overflow: 0 px`) | ✅ | `0 px` | ✅ / `0` sans `alt` / `0` sans nom |
| **WebKit** (`2388`, moteur Safari) | Desktop `1280×800` | ✅ | ✅ | `[200, 200, 200]` | **`0` / `0`** | ✅ | — | ✅ | `0 px` | ✅ / `0` sans `alt` / `0` sans nom |
| **WebKit** (`2388`, moteur Safari) | Mobile émulé `360×640` | ✅ | ✅ | `[200, 200, 200]` | **`0` / `0`** | ✅ | Non exécuté *(testé sur Chromium)* | ✅ | `0 px` | ✅ / `0` sans `alt` / `0` sans nom |
| **Firefox** (`1572`) | Mobile émulé `360×640` | ⚠️ Non vérifié | ⚠️ Non vérifié | ⚠️ Non vérifié | ⚠️ Non vérifié | ⚠️ Non vérifié | ⚠️ Non vérifié | ⚠️ Non vérifié | ⚠️ Non vérifié | Échec d'outillage : binaire `firefox-1572` incompatible avec le pilote Playwright (`firefox-1586` attendu) |

### Test comportemental du service worker (`tests/sw-reseau-lent.js`)
Exécuté sur Chromium (`12/12 OK, 0 échec`) et intégré à `.github/workflows/verification.yml` :
- Installation `v1` réussie même avec un fichier `OPTIONAL` (`SIGNATURE-KVES.sig`) en `HTTP 503`.
- Redémarrage à froid hors ligne : application chargée, 3 icônes `docs/raccourci-*.png` en `HTTP 200`, **`0` erreur console/page**.
- Mise à jour `v2` avec requête lente (`900 ms`) + `HTTP 500` (`docs/raccourci-repas.png`) : `v2` passe `redundant`, **aucun cache partiel laissé ou recréé**, `v1` reste active et seule. *(Mesure Chromium : `cache.addAll()` rejette dès l'erreur, `~897 ms` avant la réponse lente, sans recréer le cache.)*
- Mise à jour `v2` avec coupure réseau brutale (`req.socket.destroy()`) : échec propre, aucun cache partiel, `v1` toujours cohérente hors ligne (`0` erreur).
- Reprise réseau : `v2` s'installe en attente (`waiting`, pas d'auto-activation), répond au message `info` avec la version attendue, s'active après `skip` en supprimant `v1`, et sert les 3 icônes hors ligne (`HTTP 200`, `0` erreur).

---

## 2. Essais sur appareils physiques — **NON EFFECTUÉS (à réaliser)**

Aucun test ci-dessous n'a été exécuté sur matériel réel dans le cadre du lot P1 automatisé.

| Cible physique | Hors ligne / redémarrage | Raccourcis | Installation PWA | RTL arabe | `prefers-reduced-motion` | Lecteur d'écran | Statut |
|---|---|---|---|---|---|---|---|
| **Chrome Android** (téléphone) | À tester | À tester | À tester | À tester | À tester | **TalkBack** : à tester | **À effectuer** |
| **Safari iOS — mode installé** (écran d'accueil) | À tester | N/A (limite iOS) | À tester | À tester | À tester | **VoiceOver** : à tester | **À effectuer** |
| **Safari iOS — onglet** | À tester (attention éviction stockage) | N/A | Guide d'ajout | À tester | À tester | **VoiceOver** : à tester | **À effectuer** |
| **Edge desktop** | À tester | À tester | À tester | À tester | À tester | Narrateur : à tester | **À effectuer** |
| **Chrome desktop** | Émulé ✅ (physique à confirmer) | À tester | À tester | Émulé ✅ | Émulé ✅ | À tester | **Partiel** |
| **Firefox desktop** | À tester *(hors ligne SW + UI)* | N/A (limite Firefox) | N/A | À tester | À tester | À tester | **À effectuer** |

---

## 3. Cohérence `manifest.webmanifest` (`theme_color`)

- **Écart constaté :** `manifest.webmanifest` déclarait `"background_color": "#EEF3F7"` (clair, verrouillé par `tests/run.js:859`) et `"theme_color": "#0B1621"` (sombre), tandis que `index.html` adapte déjà `<meta name="theme-color">` via `prefers-color-scheme` (`#EEF3F7` clair / `#0B1621` sombre).
- **Correction appliquée :** `"theme_color"` aligné sur **`"#EEF3F7"`** (cohérent avec `"background_color"` et le mode clair avant chargement CSS/JS). En mode sombre, `<meta name="theme-color" content="#0B1621" media="(prefers-color-scheme: dark)">` prend immédiatement le relais.
- **Alternative possible** *(si le propriétaire préfère une barre de couleur marque unique comme `Auto-Manag-KVES`)* : `"#054571"`. Non retenue ici afin de préserver la cohérence stricte avec `background_color` (`#EEF3F7`).
- **Impact signature :** `manifest.webmanifest` est couvert par `SIGNATURE-KVES.txt` (18 fichiers inchangés, aucun asset exclu ajouté). `SIGNATURE-KVES.txt` a été recalculé via `build.js` et `SIGNATURE-KVES.sig` a été vidé : **signature privée du propriétaire requise avant toute fusion**.

---

## 4. Politique des releases et origine de l'écart de tags (`V19.4` vs `V21.14`)

- **Constat vérifié :**
  - Dépôt source `DarkAngelDaoud/Coach-Mass-KVES` : derniers tags/releases **`V19.4`** (`2026-12-02`), `Version19.2` (`2026-12-02`), `v18.3` (`2026-11-22`). Ce dépôt ne possède **que** `verification.yml` et `codeql.yml` (**pas de `version.yml`**).
  - Dépôt miroir officiel `Coach-Mass-KVES/Coach-Mass-KVES` : releases automatisées **`V21.14` (`2026-12-28`), `V21.12`, `V21.11`, `V21.10`, `V21.9`, `V21.7`, `V21.5`** créées par `.github/workflows/publier.yml` (job `version`, après vérification de `SIGNATURE-KVES.sig` et contrôle du site en ligne).
  - Par comparaison, `DarkAngelDaoud/Auto-Manag-KVES` possède à la fois `version.yml` côté source **et** `publier.yml` côté organisation (d'où la présence de `V2.1.112` des deux côtés).
- **Convention retenue (aucun tag déplacé, supprimé ni réécrit) :**
  - **Source de vérité des releases publiées de `Coach-Mass-KVES` :** le dépôt miroir officiel `Coach-Mass-KVES/Coach-Mass-KVES` (format de tag **`V<majeur>.<mineur>`**, ex. `V21.14`).
  - Les anciens tags du dépôt source (`v18.3`, `Version19.2`, `V19.4`) sont conservés tels quels comme historique antérieur au workflow miroir.
  - *Option future (hors P1, décision propriétaire) :* ajouter un `version.yml` côté source uniquement si une release miroir sur `DarkAngelDaoud/Coach-Mass-KVES` est souhaitée.

---

## 5. Limites connues et points hors P1

- **Réseau / navigateur :** `periodicsync` (rappels en arrière-plan) est limité à Chromium sous conditions d'engagement ; `showSaveFilePicker` (copie auto JSON) n'est pas disponible sur Firefox ni Safari iOS (repli export/import manuel).
- **Signature (`SIGNATURE-KVES.txt`) :** `docs/raccourci-*.png` et `icon-maskable-512.png` restent hors manifeste de signature (décision séparée du propriétaire).
- **Stockage iOS :** en onglet Safari (hors installation sur l'écran d'accueil), risque d'éviction du stockage après inactivité → installer l'application et exporter régulièrement ses sauvegardes.
- **Format de données, calculs métier et CSP :** **inchangés**.
