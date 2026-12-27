# Documentation Technique, SAV & Passation — Glacis Pharma (`glacis-pharma-ms`)

> **Version** : 2026-12 (Refonte Apple Liquid Glass & Bento KPI V45)
> **Public cible** : DSI / Équipe exploitation, Administrateur établissement, Cadre de santé, IDE référent pharmacie
> **Contact auteur & passation** : Guilit KALUSEVI — `guilitkaludevi@gmail.com` — [LinkedIn](https://www.linkedin.com/in/guilit-kalusevi/)

---

## 1. Fiche d'identité

| Champ | Valeur |
| --- | --- |
| **Nom de l'application** | **Glacis Pharma — Suivi des stocks MAS & NETSoins** |
| **Identifiant projet Firebase** | `glacis-pharma-ms` |
| **URL de production (Hosting)** | `https://glacis-pharma-ms.web.app` (et miroir `https://glacis-pharma-ms.firebaseapp.com`) |
| **Dossier source local** | `C:\Users\g.kalusevi\develop\netvie-stock` |
| **Nom du package** | `netvie-stock` (`v0.1.0`) |
| **Dépôt Git distant** | **Aucun distant configuré actuellement** (dépôt Git local sur branche `master`, voir Section 7 pour création du dépôt privé DSI) |
| **Stack technique** | Next.js `16.5.0` (App Router, `output: "export"` vers `out/`), React `19.3.1`, TypeScript `5`, Tailwind CSS `4.3.3`, Motion `14.14.0`, Lucide React `1.86.0` |
| **Backend Serverless** | Firebase Authentication (Email/Mot de passe + Google OAuth) & Cloud Firestore Standard Edition (`(default)`) |
| **Librairies métier clés** | `pdfjs-dist` (`6.5.438`, worker local `public/pdf.worker.min.mjs`), `jspdf` (`4.2.1`), `jszip` (`3.10.2`), `unpdf` (`2.2.3`) |
| **Personas cibles** | **IDE & soignants** en unité de soins (vérification stocks/ruptures en mobilité, décompte « si besoin », alertes haute lisibilité) ; **Cadres / logistique pharmacie** (cockpit Bento KPI stocks & ruptures, ingestion PDF/Excel NETSoins & BL, bons de commande PDF automatiques) |
| **Données hébergées** | Fiches résidents (Unités 1 à 3 + Stock général MAS), prescriptions/stocks, bons de livraison, bons de commande pharmacie, journaux d'audit |
| **Service Worker / PWA** | Aucun `sw.js` actif ; balises mobiles natives Apple (`appleWebApp`, `viewport-fit=cover`, dual `theme-color`, `interactive-widget=resizes-content`) |
| **Support OAuth Firebase** | `oAuthBrandDisplayName`: `Glacis Pharma` · `supportEmail` historique dans `firebase.json`: `guilit.kaludevi@gmail.com` (à transférer vers une boîte générique DSI lors de la passation) |

---

## 2. Architecture Next.js / Export Statique (`out/`) & Arborescence

L'application fonctionne en **Single-Page Application (SPA) exportée statiquement** (`output: "export"` dans `next.config.ts`) et servie par **Firebase Hosting** depuis le dossier `out/`. Il n'existe **aucun serveur Node.js en production** : toute la logique métier (parsing PDF/XLSX, calcul d'autonomie, réconciliation quotidienne, génération de bons de commande PDF) s'exécute côté client dans le navigateur, et la persistance/sécurité reposent sur **Firebase Auth + Cloud Firestore Rules**.

### Flux de données & architecture logique

```mermaid
flowchart LR
  U["Navigateur (IDE / Cadre)"] --> H["Firebase Hosting (out/)"]
  U --> A["Firebase Auth (Email / Google)"]
  U --> F["Cloud Firestore (glacis-pharma-ms)"]
  U --> P["Moteur client PDF/XLSX (pdfjs-dist + xlsx-reader)"]
  U --> PDF["Générateur Bon de Commande PDF (jsPDF)"]
  F --> R["firestore.rules (RBAC strict par établissement)"]
```

### En-têtes de sécurité Firebase Hosting (`firebase.json`)

- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`

### Arborescence principale du projet

```text
netvie-stock/
├── .firebaserc                        # Projet par défaut : glacis-pharma-ms
├── firebase.json                      # Hosting (public: out), Firestore rules/indexes, Auth providers
├── firestore.rules                    # Règles de sécurité RBAC (584 lignes — LECTURE SEULE, ne jamais modifier sans audit)
├── firestore.indexes.json             # Index composites (actuellement vide : indexes: [])
├── next.config.ts                     # output: "export", images.unoptimized: true, Turbopack CSS
├── package.json                       # Scripts build/dev/lint (et scripts expérimentaux vinext/cloudflare non utilisés en prod)
├── public/
│   ├── pdf.worker.min.mjs             # Worker PDF.js local (1,27 Mo) requis pour l'extraction PDF côté client
│   └── samples/
│       ├── bon-livraison-pharmacie-exemple.pdf
│       └── export-netsoins-traitements-exemple.pdf
├── src/
│   ├── app/
│   │   ├── layout.tsx                 # Viewport mobile-native, dual theme-color, métadonnées Apple, fond ambiant réfractif
│   │   ├── globals.css                # Tokens Liquid Glass, Bento KPI V45, motion Apple (--ease-apple / --ease-sheet), a11y
│   │   └── page.tsx                   # MotionConfig(reducedMotion="user"), Auth state listener, bootstrap établissement
│   ├── components/
│   │   ├── AuthGate.tsx               # Connexion Email/MdP, inscription, reset MdP, Google OAuth
│   │   ├── PharmaDashboard.tsx        # Orchestrateur Firestore temps réel, auto-réconciliation & auto-commandes
│   │   ├── PharmaDashboardView.tsx    # Interface principale (dock mobile, sidebar desktop, Bento KPI, 6 onglets)
│   │   ├── AlertBadge.tsx             # Badges de criticité (rupture, critique, a_commander, peremption_proche, ok, termine)
│   │   ├── LiquidVialGauge.tsx        # Jauge visuelle flacon liquide / boîte / paquet avec niveau restant
│   │   ├── InitialStockPanel.tsx      # Saisie guidée du stock initial (régulier & « si besoin »)
│   │   ├── IngestionPanel.tsx         # Import NETSoins (.xlsx/.pdf/.csv/.json) et Bons de Livraison (BL) pharmacie
│   │   ├── PurchaseOrdersPanel.tsx    # Gestion et export PDF des bons de commande automatiques
│   │   ├── SimulatorPanel.tsx         # Calculateur rapide d'autonomie par résident ou stock général
│   │   └── SettingsPanel.tsx          # Délais pharmacie, gestion équipe RBAC, réinitialisation fiches 3 unités
│   └── lib/
│       ├── firebase-client.ts         # Initialisation Firebase SDK (config env NEXT_PUBLIC_FIREBASE_* + fallback prod)
│       ├── firestore-service.ts       # CRUD, listeners onSnapshot, réconciliation, BL, commandes, migration roster
│       ├── calculator.ts              # Calcul autonomie, dates de rupture/commande, conversion ml/cl/unité
│       ├── categories.ts              # Métadonnées catégories (liquide, comprimé, protection, pansement, consommable)
│       ├── browser-pdf.ts             # Extraction texte PDF (pdfjs-dist) et dispatch XLSX/CSV/TXT
│       ├── xlsx-reader.ts             # Décompression/lecture XLSX côté client (JSZip)
│       ├── parsers.ts                 # Parseurs NETSoins & BL pharmacie (rapprochement résident / CIP / médicament)
│       ├── purchase-orders.ts         # Génération plan commande auto + export PDF via jsPDF
│       ├── residents-seed.ts          # Liste canonique des fiches résidents (Unités 1 à 3 + Stock général MAS)
│       ├── types.ts                   # Contrats TypeScript alignés sur firestore.rules
│       └── __tests__/calculator.test.ts # Tests unitaires Vitest du moteur de calcul
└── out/                               # Sortie statique générée par `npm run build` et déployée sur Firebase Hosting
```

> **Note architecture** : Le dépôt contient aussi des fichiers `vite.config.ts`, `wrangler.jsonc`, `data/pharma-stock.db` et des scripts `*:vinext` issus d'un prototype antérieur. **En production, seul le pipeline `npm run build` (Next.js export -> `out/`) + Firebase Hosting est actif.**

---

## 3. Modèle Firestore, Authentification & RBAC (extrait exact de `firestore.rules`)

Base : **Cloud Firestore Standard Edition — `(default)`**, règles strictes en **refus par défaut** (`match /{document=**} { allow read, write: if false; }`).

### Méthodes d'authentification (`firebase.json`)

- **Email / Mot de passe** (`emailPassword: true`, réinitialisation par `sendPasswordResetEmail`).
- **Google Sign-In** (`signInWithPopup` via `GoogleAuthProvider`), URI autorisées :
  - `https://glacis-pharma-ms.firebaseapp.com/__/auth/handler`
  - `https://glacis-pharma-ms.web.app/__/auth/handler`
  - `http://localhost:3000`

### Rôles RBAC (par établissement)

- **`admin`** : Membre référencé dans `establishments/{estId}/members/{uid}` avec `role == 'admin'`. Le créateur (`ownerUid`) est automatiquement `admin` et **ne peut pas être rétrogradé ni supprimé**.
- **`soignant`** : Membre référencé avec `role == 'soignant'`. Accès complet aux stocks, résidents (création/modification), bons de commande et livraisons, **sans droit de suppression sur les résidents** ni de modification des paramètres d'établissement / membres.

### Collections & droits exacts (`firestore.rules`)

| Chemin Firestore | Rôle & champs principaux | Lecture | Création | Modification | Suppression |
| --- | --- | --- | --- | --- | --- |
| `users/{uid}` | Profil utilisateur (`email`, `displayName`, `establishmentId`, `createdAt` immuable) | Propriétaire (`uid`) uniquement | Propriétaire uniquement | Propriétaire (`createdAt` immuable) | **Interdit (`false`)** |
| `establishments/{estId}` | Paramètres établissement (`name`, `ownerUid` immuable, `netvieUrl`, `pharmacyName`, `defaultPharmacyLeadDays` 0–60, `defaultSafetyMarginDays` 0–60, `autoOrderLeadTriggerDays` 0–60, `lastNetvieSyncAt`, `createdAt` immuable) | Membre ou `ownerUid` | Authentifié avec `ownerUid == auth.uid` | `admin` uniquement (`ownerUid`, `createdAt` immuables) | **Interdit (`false`)** |
| `establishments/{estId}/members/{memberUid}` | Annuaire RBAC (`uid` immuable, `email`, `displayName`, `role`: `admin` \| `soignant`, `addedAt` immuable) | Membre ou propriétaire du doc | `admin` (si étab. existe) ou auto-inscription owner en `admin` | `admin` (owner non rétrogradable) | `admin` (owner non supprimable) |
| `establishments/{estId}/residents/{residentId}` | Fiche résident (`fullName`, `unitName`, `netvieId` chambre, `createdAt` immuable) | Membre | Membre | Membre (`createdAt` immuable) | **`admin` uniquement** |
| `establishments/{estId}/treatments/{treatmentId}` | Suivi stock & prescription (27 champs requis + optionnels `category`, `containerLabel`, `stockMode`: `regulier` \| `si_besoin`). Unités: `ml` \| `cl` \| `unite`. Sources: `netsoins` \| `netvie` \| `pdf_import` \| `manual`. | Membre | Membre + validation stricte types/plages | Membre + validation stricte types/plages | Membre |
| `establishments/{estId}/deliveryNotes/{noteId}` | Bons de livraison pharmacie (`reference`, `pharmacyName`, `deliveryDate`, `fileName`, `items` ≤ 200, `matchedCount`, `status`: `processed` \| `partial` \| `error`, `createdAt`, `createdByUid`) | Membre | Membre (`createdByUid == auth.uid`) | **Immuable (`false`)** | **Immuable (`false`)** |
| `establishments/{estId}/purchaseOrders/{orderId}` | Commandes pharmacie (`reference`, `pharmacyName`, `status`, `urgency`: `urgent` \| `anticipation`, `triggerReason`, `items` 1..200, `totalBottles`, `generatedAt`, `sentAt`, `receivedAt`, `createdByUid`) | Membre | Membre (`createdByUid == auth.uid`) | Membre : **uniquement** `status`, `sentAt`, `receivedAt` avec transitions valides (`auto_generated -> sent\|received\|cancelled`, `sent -> received\|cancelled`) | **Interdit (`false`)** |
| `establishments/{estId}/automationLogs/{logId}` | Journal d'audit médico-social (`eventType`, `status`: `success` \| `warning` \| `error`, `title`, `details`, `createdAt`, `createdByUid`) | Membre | Membre (`createdByUid == auth.uid`) | **Immuable (`false`)** | **Immuable (`false`)** |

> **Contraintes critiques de validation** :
> - Toutes les dates doivent être au format `YYYY-MM-DD` ou ISO 8601 (10 à 40 caractères).
> - Les objets `deliveryNotes`, `purchaseOrders` (hors statut) et `automationLogs` sont **append-only** pour garantir la traçabilité médico-sociale.
> - `treatments` accepte les anciens documents 27 champs sans `category`/`containerLabel`/`stockMode` (rétrocompatibilité garantie).

---

## 4. Build (`npm run build`) & Déploiement Hosting seul

### Prérequis poste de maintenance

- Node.js `>= 20` (recommandé LTS 22/24) et npm.
- Accès au projet Firebase `glacis-pharma-ms` (rôle IAM minimum : *Firebase Hosting Admin*).
- `firebase-tools` disponible via `npx firebase-tools`.

### Procédure standard (Windows PowerShell 5.1)

```powershell
# 1. Se placer dans le projet
cd C:\Users\g.kalusevi\develop\netvie-stock

# 2. (Si nouveau poste) Installer les dépendances
npm ci

# 3. Vérifier la compilation TypeScript et générer le build statique out/
npm run build

# 4. (Optionnel) Lancer les tests unitaires du moteur de calcul
npx vitest run

# 5. Déployer UNIQUEMENT Firebase Hosting (JAMAIS firestore ni déploiement nu !)
npx firebase-tools deploy --only hosting --project glacis-pharma-ms
```

### Règles impératives de déploiement

- **TOUJOURS** utiliser `--only hosting --project glacis-pharma-ms`.
- **NE JAMAIS** exécuter `firebase deploy` nu ni `firebase deploy --only firestore` sans revue sécurité DSI préalable et sauvegarde des règles.
- **Vérifier après déploiement** : ouvrir `https://glacis-pharma-ms.web.app`, vérifier la console navigateur (0 erreur) et tester le chargement sur mobile (`390x844`) et desktop (`1440x900`).

### Variables d'environnement optionnelles (`.env.local`)

Les clés publiques Firebase client sont configurées par défaut dans `src/lib/firebase-client.ts` (clés publiques web Firebase, la sécurité est assurée par `firestore.rules`). Pour surcharger via CI/CD :

- `NEXT_PUBLIC_FIREBASE_API_KEY`
- `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
- `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
- `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`
- `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
- `NEXT_PUBLIC_FIREBASE_APP_ID`

---

## 5. Maintenance préventive (MCO) & Sauvegardes

### Fréquence recommandée

| Fréquence | Action MCO | Responsable / Outil |
| --- | --- | --- |
| **Quotidienne** (automatique) | Déduction journalière (`reconcileTreatmentsInFirestore`) & détection auto-commandes déclenchée à l'ouverture de session | Application (vérifiable dans l'onglet *Commandes & BL* -> journal d'audit) |
| **Hebdomadaire** | Export/contrôle des bons de commande ouverts (`auto_generated`, `sent`) et rapprochement des bons de livraison (BL) pharmacie | Cadre / IDE référent pharmacie |
| **Mensuelle** | Sauvegarde export Cloud Firestore (`gcloud firestore export gs://<bucket-backup>/glacis-YYYY-MM`) + vérification de la liste des membres RBAC (`members`) | DSI / Administrateur Firebase |
| **Trimestrielle** | Revue des accès départ/arrivée personnel, test de restauration sur projet Firebase de préproduction, mise à jour dépendances mineures (`npm audit`) | DSI |
| **Annuelle** | Mise à jour majeure Next.js/Firebase/pdfjs-dist (vérifier impérativement la synchronisation de `public/pdf.worker.min.mjs` avec la version `pdfjs-dist` !) | DSI / Mainteneur |

### Sauvegarde manuelle rapide des données Firestore

```powershell
# Export managé Firestore vers un bucket GCS (nécessite gcloud CLI et rôle Datastore Import Export Admin)
gcloud firestore export gs://glacis-pharma-ms-backups/manual-$(Get-Date -Format 'yyyyMMdd-HHmm') --project=glacis-pharma-ms
```

### Points de vigilance MCO spécifiques

1. **`public/pdf.worker.min.mjs`** : Ce fichier doit correspondre **exactement** à la version de `pdfjs-dist` installée dans `node_modules/pdfjs-dist/build/pdf.worker.min.mjs`. Après toute montée de version `npm update pdfjs-dist`, recopier le worker dans `public/`.
2. **Quota & facturation Firebase** : Surveiller les lectures `onSnapshot` (8 listeners par session active) dans la console Firebase (*Usage and billing*). En cas d'accroissement fort du nombre d'utilisateurs simultanés, vérifier les paliers Spark/Blaze et activer une alerte budget.
3. **Données résidents (`residents-seed.ts`)** : La synchronisation automatique (`syncExistingEstablishmentRosterInFirestore`) conserve les `createdAt` existants. Lors d'un départ/arrivée résident, privilégier le bouton **« + Résident » / « Modifier »** dans l'interface plutôt que la réinitialisation globale.
4. **Conduite RGPD / données de santé** : L'application manipule des noms de résidents et traitements. Veiller à ce que l'accès reste restreint aux seuls comptes nominatifs autorisés et envisager une politique de rétention / hébergement certifié HDS selon l'analyse d'impact (AIPD) de la direction.

---

## 6. Runbook Dépannage SAV — Top 8 Incidents

| # | Symptôme / Incident | Cause probable | Diagnostic | Résolution |
| --- | --- | --- | --- | --- |
| **1** | **Erreur d'extraction PDF NETSoins / BL (« Worker failed to load » ou texte vide)** | PDF scanné (image sans couche texte) ou décalage de version entre `pdfjs-dist` et `public/pdf.worker.min.mjs` | Ouvrir DevTools > Network : vérifier HTTP 200 sur `/pdf.worker.min.mjs` et tester avec `public/samples/export-netsoins-traitements-exemple.pdf`. | Si PDF scanné : exporter en `.xlsx`, `.csv` ou PDF natif depuis NETSoins. Si HTTP 404/mismatch worker : recopier `node_modules/pdfjs-dist/build/pdf.worker.min.mjs` vers `public/`, puis `npm run build` et deploy Hosting. |
| **2** | **Aucune ligne reconnue lors d'un import Excel (`.xls` ou `.xlsx`)** | Fichier au format ancien `.xls` (Excel 97–2003) non supporté, ou en-têtes colonnes inattendus | Vérifier l'extension du fichier et le message affiché par `browser-pdf.ts` / `parsers.ts`. | Dans Excel, faire *Enregistrer sous -> Classeur Excel (.xlsx)* ou `.csv`, puis réimporter. Vérifier la correspondance du nom résident / code CIP. |
| **3** | **Échec de connexion Google (`auth/popup-blocked`, `auth/unauthorized-domain`)** | Bloqueur de popup, navigateur embarqué, ou domaine custom absent de la liste OAuth autorisée | Consulter Console > Auth error code et *Firebase Console > Authentication > Settings > Authorized domains*. | Autoriser les popups pour `glacis-pharma-ms.web.app`. Ajouter tout nouveau domaine personnalisé dans Firebase Auth & Google Cloud OAuth Consent Screen. |
| **4** | **« Erreur Firestore : Missing or insufficient permissions »** | Utilisateur authentifié non listé dans `establishments/{estId}/members/{uid}`, ou champ invalide vis-à-vis de `firestore.rules` | Vérifier dans Firebase Console > Firestore si le doc `members/{uid}` existe et si `role` est `admin` ou `soignant`. Contrôler les types/plages du document écrit. | Ajouter le membre via un compte `admin` (onglet *Réglages*) ou depuis la console Firebase. **Ne jamais affaiblir `firestore.rules`**. |
| **5** | **Écran bloqué ou interface obsolète après déploiement (cache navigateur)** | Cache HTTP agressif navigateur/proxy sur `index.html` ou chunks `_next/static` | Tester en navigation privée ou faire *Ctrl+Shift+R* (desktop) / vider les données du site (mobile Safari/Chrome). | Vérifier que `npm run build` a régénéré `out/` avant le deploy Hosting. En cas de blocage persistant, relancer le deploy Hosting et vérifier l'ID de release dans Firebase Console > Hosting. |
| **6** | **Erreur de création/suppression de résident par un soignant** | Comportement RBAC normal : seul un `admin` peut supprimer un résident (`allow delete: if isEstAdmin(estId)`) | Vérifier le badge rôle du compte connecté dans *Réglages > Équipe*. | Demander la suppression à un `admin` établissement ou promouvoir temporairement le compte si validé par la direction. |
| **7** | **Doublon ou bon de commande automatique non généré** | Traitement déjà couvert par une commande ouverte (`auto_generated` ou `sent`), ou traitement classé en mode « Si besoin » (`si_besoin`) | Ouvrir l'onglet *Commandes & BL* et vérifier la liste des commandes ouvertes et le journal `automationLogs`. | Passer l'ancienne commande en `received` ou `cancelled` si obsolète. Vérifier le paramètre `autoOrderLeadTriggerDays` dans *Réglages*. |
| **8** | **Affichage dégradé / zoom auto iOS sur champs texte / animations saccadées** | Safari mobile ancien, mode *Réduire la transparence* / *Réduire les animations* OS, ou taille d'écran `< 390px` | Tester `https://glacis-pharma-ms.web.app` sur DevTools responsive `390x844` et vérifier les préférences d'accessibilité OS. | Les champs mobile imposent `>= 16px`, `prefers-reduced-motion` bascule en fondu `200ms`, `prefers-reduced-transparency` désactive les flous. Signaler toute régression CSS avec capture d'écran + modèle de téléphone. |

---

## 7. Checklist de passation post-départ

À exécuter avant/lors du transfert officiel vers la DSI et l'équipe d'exploitation :

- [ ] **Transfert du code source & dépôt GitHub privé DSI** :
  - Créer un dépôt GitHub (ou GitLab interne) **privé** sous l'organisation DSI (ex. `dsi-mas/glacis-pharma-ms`).
  - Vérifier `.gitignore` (exclure `node_modules/`, `.next/`, `out/`, `.env*`, `data/*.db*`, `.firebase/`).
  - Commiter l'état validé (`src/`, `public/`, `firebase.json`, `firestore.rules`, `firestore.indexes.json`, `DOC_TECHNIQUE_SAV_PASSATION.md`).
  - Configurer `git remote add origin <URL_REPO_PRIVE>` et pousser la branche principale protégée (`main` ou `master`).
- [ ] **Gouvernance Firebase & GCP** :
  - Ajouter le compte institutionnel DSI en rôle **Owner** sur le projet Firebase `glacis-pharma-ms`.
  - Mettre à jour `supportEmail` dans la console Firebase Authentication (actuellement `guilit.kaludevi@gmail.com`) vers l'adresse générique DSI.
  - Configurer les alertes de facturation / quota Firestore et un export automatique hebdomadaire GCS.
  - Retirer les accès personnels sortants uniquement **après** validation complète d'un build/déploiement test par la DSI.
- [ ] **Validation des comptes établissement (`establishments/{estId}/members`)** :
  - Vérifier qu'au moins **2 administrateurs internes** (ex. Direction / Cadre de santé + Référent DSI) disposent du rôle `admin`.
  - Vérifier la procédure d'ajout/retrait des comptes `soignant`.
- [ ] **Vérification opérationnelle bout-en-bout** :
  - Lancer `npm run build` et `npx vitest run` sur un poste DSI propre.
  - Réaliser un déploiement Hosting seul test : `npx firebase-tools deploy --only hosting --project glacis-pharma-ms`.
  - Tester sur mobile (`390x844`) et poste bureau : connexion, saisie stock initial, décompte « si besoin », import PDF exemple (`public/samples/`), génération bon de commande PDF.
- [ ] **Archivage documentaire & conformité** :
  - Valider la présente fiche avec le DPO / RSSI (registre des traitements RGPD, durée de conservation, procédure d'incident).
  - Stocker une copie de `DOC_TECHNIQUE_SAV_PASSATION.md` dans la GED / wiki DSI.
  - Conserver le contact de transition pour questions éventuelles :
    - **Guilit KALUSEVI** — `guilitkaludevi@gmail.com` — [linkedin.com/in/guilit-kalusevi](https://www.linkedin.com/in/guilit-kalusevi/)
