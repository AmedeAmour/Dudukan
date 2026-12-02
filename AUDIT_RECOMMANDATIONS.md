# Dudukan – Audit complet et recommandations (décembre 2026)

Public cible : enseignants, fonctionnaires, indépendants de classe petite et moyenne en Afrique francophone, souvent peu à l'aise avec le numérique et peu habitués à noter leurs dépenses.

Problème principal : les utilisateurs s'inscrivent mais ne reviennent pas régulièrement.

---

## 1. État des lieux

| Domaine | Constat |
|---|---|
| Stack | React 19 + Vite 8, PWA (vite-plugin-pwa), Supabase (Auth + Postgres), Vercel (fonctions serverless), FedaPay (paiement Plus) |
| Deux apps en une | Version gratuite (`src/screens`) et version Plus/Premium « projets de vie » (`src/premium`) |
| Données | **Tout le budget de l'utilisateur est stocké dans un seul objet JSON** (`user_data.data`), synchronisé en entier toutes les 2 s après une modification |
| Auth | E-mail + mot de passe uniquement |
| Notifications | Rappels **locaux** calculés dans la page (`NotificationObserver`) : ils ne s'affichent que si l'app est ouverte |
| Play Store | **Aucune base** : pas de projet Android, pas de TWA/Capacitor, pas de `assetlinks.json`, pas de politique de confidentialité, pas de suppression de compte dans l'app |
| Qualité | Pas de tests automatisés ; plusieurs fichiers de 1 000+ lignes (Admin, ProjectDetail, PremiumDashboard) ; styles majoritairement en ligne ; nombreux journaux/logs et maquettes HTML dans le dépôt |

---

## 2. Problèmes techniques à corriger (par priorité)

### Critique
1. **Contournement possible du paiement Plus.** `src/App.jsx` accorde l'accès Plus si `user_metadata.is_premium === true`. Or `user_metadata` est **modifiable par l'utilisateur lui-même** (`supabase.auth.updateUser({ data: { is_premium: true } })` depuis la console du navigateur). → Ne se fier qu'à la RPC `has_premium_access` (ou à `app_metadata`, que seul le serveur écrit). Les webhooks FedaPay doivent écrire dans `app_metadata`, pas `user_metadata`.
2. **Même faille côté admin (affichage).** `isAdminUser` accepte `user_metadata.is_admin`/`role`. Le serveur (`api/_utils/adminAuth.js`) est correct, donc pas de fuite de données, mais l'écran admin s'ouvre. Retirer `user_metadata` de la vérification client.
3. **Risque de perte de données multi-appareils.** Le blob JSON entier est écrasé à chaque sauvegarde (« le dernier qui écrit gagne »). Un téléphone resté hors-ligne peut effacer les saisies faites sur un autre appareil. Le document `DATA_LOSS_INVESTIGATION.md` montre que le problème s'est déjà produit. → Migrer vers des tables normalisées (`transactions`, `debts`, `categories`, `profiles`) avec insertions ligne par ligne + file d'attente hors-ligne.
4. **CSP qui bloque les polices.** `vercel.json` n'autorise pas `fonts.googleapis.com` / `fonts.gstatic.com` : en production les polices Inter/Manrope/Outfit ne se chargent probablement pas. → Auto-héberger les polices (mieux pour les connexions lentes) ou les ajouter à la CSP.

### Important
5. **Pas de modification/suppression d'une opération**, et la date est toujours « maintenant ». Une personne qui se trompe ou qui saisit le lendemain ne peut pas corriger → frustration et abandon.
6. `resteAVivre` divise le solde par **30** au lieu des jours restants (`daysRemaining`) : le « par jour » affiché est faux en fin de mois.
7. Les identifiants `id: Date.now()` peuvent entrer en collision ; utiliser `crypto.randomUUID()`.
8. `resetData` fait `localStorage.clear()` (efface tout, y compris les autres comptes) et les erreurs de synchro sont avalées silencieusement (`catch {}`) : l'utilisateur ne sait jamais que sa saisie n'est pas sauvegardée. → Indicateur « Enregistré ✓ / En attente de connexion ».
9. `index.html` : `lang="en"` au lieu de `fr` ; `user-scalable=no` empêche de zoomer (gênant pour les personnes à vue faible, et refusé par les audits d'accessibilité).
10. Icônes PWA : le même PNG est déclaré en 192 et 512 px ; fournir de vraies tailles.
11. Nettoyage du dépôt : fichiers `*.log`, `build_log.txt`, `check_milestones.js`, maquettes `stitch_smart_life_project_planner/` (captures PNG embarquées dans `src`), adresse admin codée en dur.
12. Ajouter : tests (au moins sur les calculs de `FinanceContext` et les webhooks FedaPay), suivi d'erreurs (Sentry), découpage des gros composants, CSS par composant plutôt que styles en ligne.

---

## 3. UX / visuel pour un public peu familier du numérique

Constat : l'interface est propre mais pensée pour des habitués (« Planification intelligente », « Donnez une mission à chaque unité de votre monnaie », formulaires, 5 onglets, score financier à 0-100).

Recommandations :
- **Saisie en 2 touches.** Écran d'ajout = grosses icônes illustrées (🍚 Marché, 🚕 Transport, 📱 Crédit/Data, ⚡ Électricité, 💧 Eau, 🏫 Scolarité, ⛪ Église/Mosquée, 👪 Famille, 💊 Santé) + clavier numérique avec raccourcis de montants (500, 1 000, 2 000, 5 000, 10 000 F). Pas de champ « note » obligatoire.
- **Catégories africaines par défaut** : tontine, aide famille/« pression sociale », crédit téléphonique, mobile money (frais), scolarité, cérémonies (mariage, baptême, funérailles), condiments.
- **Saisie vocale** : « J'ai payé 1500 pour le taxi » → l'app propose la catégorie (API de reconnaissance vocale du navigateur/Android ; Claude ou un modèle léger côté serveur pour l'extraction).
- **Langage simple** : « Ce qu'il me reste », « J'ai dépensé », « J'ai reçu » au lieu de « Solde », « Opération », « Score ». Remplacer le score /100 par un visage/feu tricolore 🟢🟡🔴.
- **Montants lisibles** : « 150 000 F » en grand, pas « XOF 150 000 ».
- **Accessibilité** : taille de texte réglable, contraste élevé, zones tactiles ≥ 48 px, audio des messages clés en option (lecture vocale).
- **Langues locales à terme** : fon, yoruba, wolof, bambara, mooré… au moins pour les libellés et l'audio.
- **Onboarding guidé** : 3 écrans maximum, avec une première dépense saisie ensemble (« Qu'avez-vous acheté aujourd'hui ? »). L'utilisateur doit voir un résultat utile dès la 1re minute.

---

## 4. Fonctionnalités pour faire revenir les utilisateurs (rétention)

Le levier n°1 manque : **aujourd'hui aucun rappel n'arrive si l'app est fermée.** Tout le reste en dépend.

### A. Rappels qui fonctionnent vraiment (priorité absolue)
- **Notifications push réelles** : Web Push (VAPID) pour la PWA, puis Firebase Cloud Messaging dans l'app Play Store, envoyées par un cron serveur (Vercel Cron / Supabase pg_cron) selon l'horaire choisi.
- **Rappels WhatsApp / SMS** (canal le plus utilisé par la cible) : un message court le soir « Bonsoir 👋 Combien avez-vous dépensé aujourd'hui ? Répondez directement : *taxi 1000* ». Idéalement **saisie par WhatsApp** (WhatsApp Business API) sans ouvrir l'app.
- **Rappels liés aux moments clés** : jour de paie (« Votre salaire est arrivé ? Préparons le mois en 1 minute »), 15 du mois (bilan mi-mois), fin de mois, échéance d'une dette, cotisation de tontine.

### B. Une raison d'ouvrir l'app chaque jour
- **« Mon argent du jour »** en grand sur l'accueil : « Aujourd'hui vous pouvez dépenser 3 200 F » (solde ÷ jours restants), qui se met à jour après chaque saisie.
- **Série (streak)** : « 🔥 7 jours de suite ! » + badges simples (1re semaine, 1er mois complet, 1re épargne, dette remboursée).
- **Bilan du soir / de la semaine** en une phrase et un emoji, partageable.
- **Conseil du jour** court et local (gérer les sollicitations familiales, préparer la rentrée scolaire, épargner pour la Tabaski/Noël).

### C. Fonctionnalités à forte valeur pour cette cible
- **Tontine** : suivi des cotisations, du tour de passage, rappels — très concret et social.
- **« Qui me doit / à qui je dois »** : prêts entre proches, avec rappel et message WhatsApp pré-rédigé poli à envoyer.
- **Calendrier des grosses dépenses** : rentrée scolaire, fêtes, loyer, factures SBEE/CIE/Senelec… avec épargne automatique proposée (« mettez 5 000 F de côté par semaine »).
- **Défis d'épargne** (52 semaines, 500 F par jour) avec barre de progression visible.
- **Lecture des SMS mobile money** (MTN MoMo, Moov, Orange Money, Wave) dans l'app Android, avec autorisation explicite → dépenses proposées automatiquement. ⚠️ Google Play restreint fortement la permission `READ_SMS` : prévoir plutôt le partage/copier-coller du SMS ou l'import manuel, ou une déclaration Play justifiée.
- **Mode hors-ligne fiable** : saisie sans réseau, synchronisation plus tard (fréquent dans la cible).
- **Export/rapport PDF mensuel simple** (jsPDF est déjà installé) — utile pour un prêt bancaire ou une coopérative.

### D. Acquisition et confiance
- **Connexion par numéro de téléphone (OTP SMS/WhatsApp)** et/ou Google en un clic : beaucoup d'utilisateurs ciblés n'utilisent pas leur e-mail et oublient les mots de passe. C'est probablement un frein majeur à l'inscription.
- **Parrainage** : « Invitez un collègue → 1 mois Plus offert » ; très efficace dans les milieux enseignants/administrations.
- **Partenariats** : syndicats d'enseignants, mutuelles, coopératives, microfinance ; sessions de formation en salle des professeurs.
- **Tutoriels vidéo courts (30 s)** dans l'app et sur WhatsApp/TikTok, en français simple et en langues locales.

### E. Mesurer
La table `user_activity_events` ne capte que `app_open`. Ajouter : inscription terminée, 1re dépense, nombre de saisies/jour, rappel reçu → app ouverte. Suivre la rétention J1/J7/J30 dans l'admin pour savoir quelles actions marchent.

---

## 5. Google Play Store – ce qu'il faut préparer

Rien n'existe encore. Approche recommandée : **Trusted Web Activity (TWA) via Bubblewrap ou PWABuilder** — on réutilise la PWA existante, publication rapide. Passer à **Capacitor** plus tard si l'on veut des fonctions natives (notifications planifiées locales fiables, lecture de SMS, widget).

Checklist :
1. **Prérequis PWA** : manifest complet (icônes 192/512 réelles + maskable, `id`, `lang: "fr"`, captures), service worker OK, score Lighthouse PWA.
2. **Digital Asset Links** : `public/.well-known/assetlinks.json` avec l'empreinte SHA-256 de la clé de signature Play (sinon la barre d'URL s'affiche dans l'app).
3. **Compte Google Play Console** (25 $) ; pour un compte personnel récent : **test fermé avec au moins 12 testeurs pendant 14 jours** avant la production.
4. **Politique de confidentialité publique** (URL) + **formulaire Sécurité des données** (données financières, e-mail, identifiant).
5. **Suppression de compte** obligatoire : bouton dans l'app **et** page web accessible sans l'app. (Une migration `admin_delete_user_cascade` existe mais aucune option côté utilisateur.)
6. **Paiements** : Google exige Google Play Billing pour les abonnements numériques, sauf exceptions. Le Plus payé via FedaPay **dans l'app** risque un rejet. Options : Play Billing dans l'app Android, ou n'offrir l'achat que sur le site web (sans lien d'achat dans l'app), ou vérifier l'éligibilité aux programmes de facturation alternative selon le pays. À trancher avant la soumission.
7. **Fiche Play** : icône 512 px, bannière 1024×500, 4–8 captures en français, courte description orientée bénéfice (« Sachez chaque jour combien vous pouvez dépenser »), catégorie Finance. Les apps de Finance ont des exigences de déclaration supplémentaires (pas de prêt = déclaration simple).
8. **Taille et performances** : cible téléphones Android d'entrée de gamme (2 Go de RAM, 3G) ; auto-héberger les polices, alléger le bundle, tester sur un vrai Tecno/Itel/Infinix.
9. `targetSdk` récent (exigence annuelle de Google), signature par Play App Signing.

---

## 6. Feuille de route proposée

| Phase | Durée indicative | Contenu |
|---|---|---|
| 1. Sécurité & fiabilité | 1–2 semaines | Failles `user_metadata`, CSP polices, modifier/supprimer une opération + choix de la date, indicateur de sauvegarde, calcul « par jour » |
| 2. Rétention de base | 2–3 semaines | Push réelles (Web Push + cron), « Mon argent du jour », série/badges, saisie rapide à icônes, langage simplifié |
| 3. Play Store | 2–3 semaines (+14 j de test fermé) | TWA, assetlinks, politique de confidentialité, suppression de compte, décision sur le paiement, fiche Play |
| 4. Différenciation | continu | Connexion par téléphone, rappels WhatsApp, tontine, qui me doit, calendrier des grosses dépenses, parrainage, saisie vocale, langues locales |
| 5. Fond technique | en parallèle | Migration vers des tables normalisées + hors-ligne, tests, Sentry, découpage des gros fichiers |
