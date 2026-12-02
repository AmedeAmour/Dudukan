# Dudukan sur Google Play – guide de publication

L'application Android est une **Trusted Web Activity (TWA)** : une coquille Android qui ouvre le site Dudukan en plein écran, sans barre d'adresse. Chaque déploiement Vercel met donc à jour l'application Android sans repasser par Google Play (sauf changement d'icône, de nom ou de version Android).

## 0. Ce qui est déjà prêt dans le projet

| Élément | Où |
|---|---|
| Manifest PWA complet (nom, langue, icônes 192/512, icônes adaptatives, raccourci « Ajouter une dépense ») | `vite.config.js` |
| Service worker + rappels push | généré au build, `public/push-sw.js` |
| Politique de confidentialité | `/confidentialite.html` (**compléter les champs entre crochets**) |
| Page de suppression de compte (exigée par Google) | `/suppression-compte.html` (**compléter les champs entre crochets**) |
| Suppression du compte dans l'app | Réglages → Supprimer mon compte (`api/account/delete.js`) |
| Modèle Digital Asset Links | `android/assetlinks.template.json` |
| Configuration Bubblewrap | `android/twa-manifest.json` |

## 1. Avant tout : la question du paiement Plus

Google Play exige en principe **Google Play Billing** pour vendre un contenu ou un abonnement numérique *dans* une application. L'achat de Dudukan Plus via FedaPay dans l'app Android risque un **refus ou une suspension**.

Options :
1. **Ne pas proposer l'achat dans l'app Android** : l'écran Plus indique seulement « Disponible sur le site dudukan… » sans bouton ni lien de paiement. L'utilisateur achète sur le web, l'accès Plus s'active partout (même compte). Le plus simple et le plus sûr.
2. **Intégrer Google Play Billing** dans l'app Android (Digital Goods API dans la TWA). Commission Google de 15 %, plus de développement.
3. Vérifier si votre pays est éligible au programme de **facturation alternative** de Google (liste de pays limitée et évolutive).

→ Décision à prendre avant la soumission. L'option 1 peut être codée rapidement (détection de l'app Android via `document.referrer` qui commence par `android-app://`).

## 2. Préparer le domaine

1. Utiliser un **domaine définitif** (ex. `dudukan.com` ou `app.dudukan.com`) plutôt que `dudukan.vercel.app` : le domaine est gravé dans l'application.
2. Remplir `/confidentialite.html` et `/suppression-compte.html`, déployer, vérifier qu'elles s'ouvrent sans connexion.
3. Lancer les migrations Supabase en attente (voir la racine du projet) et configurer les variables VAPID / CRON dans Vercel.

## 3. Générer l'application Android

Méthode la plus simple : **PWABuilder** (sans rien installer).
1. Aller sur https://www.pwabuilder.com, saisir l'URL du site en production.
2. « Package for stores » → **Android** → Google Play.
3. Reprendre les valeurs de `android/twa-manifest.json` (package `com.dudukan.app`, nom, couleurs, mode « standalone », notifications activées).
4. Télécharger le paquet : il contient le fichier `.aab` à envoyer sur Play, une **clé de signature** (`signing.keystore` + mots de passe) et un `assetlinks.json`.

**Gardez la clé de signature et ses mots de passe en lieu sûr** (hors du dépôt git). Sans elle, impossible de publier une mise à jour.

Alternative en ligne de commande (nécessite Node, JDK 17, Android SDK — Bubblewrap les propose à l'installation) :

```bash
npx @bubblewrap/cli init --manifest https://VOTRE-DOMAINE/manifest.webmanifest
npx @bubblewrap/cli build
```

## 4. Relier le site et l'application (Digital Asset Links)

Sans cette étape, une barre d'adresse s'affiche en haut de l'application.
1. Dans Play Console → Votre app → **Configuration → Intégrité de l'application → Signature d'application**, copier l'empreinte **SHA-256** de la *clé de signature d'application* (pas seulement celle de la clé d'importation : mettre les deux).
2. Copier `android/assetlinks.template.json` vers `public/.well-known/assetlinks.json`, remplacer les empreintes.
3. Déployer, puis vérifier : `https://VOTRE-DOMAINE/.well-known/assetlinks.json` doit répondre en JSON.

## 5. Play Console

1. Créer un compte développeur (25 $ une fois). Compte **personnel** récent : un **test fermé avec au moins 12 testeurs pendant 14 jours** est obligatoire avant la production. Compte **organisation** (avec numéro D-U-N-S) : pas cette obligation.
2. Créer l'application : nom « Dudukan », langue par défaut français, application gratuite.
3. Renseigner :
   - **Politique de confidentialité** : URL de `/confidentialite.html`.
   - **Suppression de compte** : URL de `/suppression-compte.html`.
   - **Sécurité des données** : données collectées = adresse e-mail, nom, photo (facultatif), informations financières saisies par l'utilisateur (« Autres informations financières »), identifiants d'appareil pour les notifications, interactions avec l'app. Chiffrées en transit : oui. Suppression possible : oui. Pas de partage à des tiers à des fins publicitaires.
   - **Catégorie** : Finance. Déclaration « Applications financières » : l'app ne propose **ni prêt ni crédit**.
   - **Public cible** : 18 ans et plus.
   - **Publicités** : non.
4. Fiche Play Store :
   - Icône 512×512 (`public/icons/icon-512.png`).
   - Image de présentation 1024×500 (à créer).
   - 4 à 8 captures d'écran de téléphone en français (accueil, ajout d'une dépense, budget, épargne).
   - Description courte (80 caractères max) : « Notez vos dépenses et sachez chaque jour combien vous pouvez encore dépenser. »
5. Envoyer le `.aab` en **test interne** d'abord, puis test fermé, puis production.

## 6. Tester sur de vrais téléphones

Tester sur des Android d'entrée de gamme (Tecno, Itel, Infinix, 2 Go de RAM) en 3G : ouverture, connexion, ajout d'une dépense hors-ligne, rappel du soir, suppression de compte.

## 7. Activer « Continuer avec Google » (gratuit)

1. https://console.cloud.google.com → créer un projet « Dudukan ».
2. **API et services → Écran de consentement OAuth** : type « Externe », nom « Dudukan », e-mail d'assistance, logo, liens vers `/confidentialite.html`. Publier l'application.
3. **Identifiants → Créer → ID client OAuth → Application Web**.
   - Origines JavaScript autorisées : `https://VOTRE-DOMAINE`
   - URI de redirection autorisés : `https://<id-projet>.supabase.co/auth/v1/callback` (affiché dans Supabase à l'étape 4).
4. Supabase → **Authentication → Sign In / Providers → Google** : activer, coller l'ID client et le code secret.
5. Supabase → **Authentication → URL Configuration** : *Site URL* = `https://VOTRE-DOMAINE`, et ajouter `https://VOTRE-DOMAINE` dans *Redirect URLs*.
6. Vercel → variable `VITE_GOOGLE_AUTH_ENABLED=true`, puis redéployer. Le bouton apparaît alors sur l'écran de connexion.

Un utilisateur déjà inscrit par e-mail qui choisit Google avec la même adresse retrouve son compte (Supabase relie les deux si l'adresse e-mail est vérifiée).
