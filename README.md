# CaprinTrack - Gestion d'élevage de caprins

Une application web complète pour gérer votre élevage de caprins : suivi de la santé, production de lait, reproduction, filiation et croissance.

## 🚀 Fonctionnalités

### 📊 Dashboard
- Résumé du troupeau (les animaux sortis ne sont plus comptés)
- Alerte sur les échéances à traiter
- Courbe de production des 12 derniers mois
- Derniers événements

### 📅 Rappels
Échéancier calculé automatiquement, sans saisie supplémentaire :
- **Diagnostic de gestation** — 35 jours après l'accouplement
- **Tarissement** — 90 jours après l'accouplement (~2 mois avant la mise bas)
- **Mise bas prévue** — 150 jours après l'accouplement, signalée en retard au-delà de 170 jours
- **Rappel de vaccination** — 1 an après la dernière injection

Un rappel disparaît de lui-même dès que l'événement correspondant est enregistré. Chaque rappel peut aussi être ignoré manuellement.

### 🐐 Gestion des caprins
- Ajout/modification/suppression, recherche par nom ou ID
- Filtre présents / sortis / tous
- Fiche détaillée : identité, filiation, croissance, santé, production

### 🧬 Filiation
- Les chevreaux saisis lors d'une mise bas deviennent des fiches animal rattachées à leur mère et à leur père
- Le père est proposé automatiquement d'après le dernier accouplement de la femelle
- Navigation entre parents et descendants depuis chaque fiche

### ⚖️ Croissance
- Historique de pesées par animal
- Courbe d'évolution et gain moyen quotidien en g/jour

### 🥛 Production de lait
- **Traite du jour** : saisie de tout le troupeau sur un seul écran, pensée pour le téléphone
- Saisie individuelle avec observations de qualité
- Production par mois et classement des meilleures laitières sur 30 jours

### 🌾 Alimentation
Rations journalières calculées d'après la dernière pesée de chaque animal, reprises du classeur *Calcul alimentation Cabris* :

| Complément | Règle par défaut |
|---|---|
| Aliments Granulé | 20 g par kg (200 g pour 10 kg) |
| Vitamine AD3E | 10 g, doublé à 20 g à partir de 40 kg |
| Chlorure d'Ammonium | 0 g (présent mais non distribué) |
| Bicarbonate de Sodium | 3 g sous 30 kg, 6 g au-dessus |
| Panacur | 0,25 g par kg (2,5 g pour 10 kg) |

Les totaux du troupeau sont affichés pour préparer la distribution en une fois.

**Tous ces calculs sont modifiables** via *Modifier les calculs*. Chaque complément suit l'un de trois modes :
- **Proportionnel au poids** — une quantité par kg de poids vif
- **Par palier de poids** — des seuils avec une quantité par tranche
- **Quantité fixe** — la même dose pour tout le monde

Vous pouvez ajouter vos propres compléments, en supprimer, et revenir à tout moment aux valeurs du tableur d'origine.

> Les seuils de 30 kg et 40 kg sont une interprétation : dans le tableur, la vitamine et le bicarbonate étaient saisis à la main, sans formule. Ils reproduisent les valeurs relevées et restent ajustables.

### 🏥 Santé
- Purges/vermifuges, vaccinations, traitements, observations, visites vétérinaires
- Saisie directe depuis la fiche d'un caprin, animal déjà sélectionné
- Suivi des coûts

### 📷 Photos
Une photo par caprin, prise depuis l'appareil ou choisie dans la galerie. Elle apparaît en vignette dans la liste et en grand sur la fiche.

Les images sont redimensionnées à 640 px et recompressées en JPEG avant enregistrement (≈ 40 à 60 Ko chacune) : une photo de téléphone brute dépasserait la capacité du navigateur. Elles sont stockées à part des fiches, pour que le document synchronisé des animaux reste léger.

### 📤 Sorties du troupeau
Vendu, mort, abattu ou perdu, avec date, motif et prix. L'animal quitte les statistiques et les rappels, mais sa fiche et son historique restent consultables. La sortie est réversible.

## 💾 Données et synchronisation

Le stockage de travail est le **localStorage du navigateur** : l'application reste utilisable sans réseau, et toute saisie faite hors ligne part au retour de la connexion.

Par-dessus, une **synchronisation Firestore** partage les données entre tous les appareils (téléphone, tablette, ordinateur) en temps réel. L'état est affiché dans la barre du haut : `☁️ Synchronisé`, `🔄 Envoi…`, `📴 Local` ou `⚠️ Synchro KO`.

L'accès à l'application est protégé par un **mot de passe unique** (variable `APP_PASSWORD`). Ce verrou est côté navigateur : il masque l'application, il ne protège pas la base — cette protection dépend uniquement des règles Firestore.

### Activer la synchronisation

**1. Fournir la configuration Firebase** — sur Render, *Settings → Environment* → ajouter la variable `FIREBASE_CONFIG` contenant le JSON de configuration du projet, sur une seule ligne :

```json
{"apiKey":"…","authDomain":"…","projectId":"…","storageBucket":"…","messagingSenderId":"…","appId":"…"}
```

> Cette clé **n'est pas dans le dépôt** : le serveur l'injecte à l'exécution via `/firebase-config.js`. Le dépôt étant public, une clé en dur exposerait le projet Firebase.
>
> En développement local, un fichier `firebase-config.local.json` à la racine remplace la variable d'environnement. Il est ignoré par git.

**2. Définir le mot de passe d'accès** — toujours dans *Environment*, ajouter `APP_PASSWORD`. Sans cette variable, l'application est accessible sans mot de passe.

**3. Publier les règles Firestore** — console Firebase → *Firestore Database → Règles* :

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /troupeau/{document=**} {
      allow read, write: if true;
    }
  }
}
```

> ⚠️ Ces règles sont **ouvertes** : toute personne disposant de la clé du projet peut lire et écrire dans la collection `troupeau`. La clé est nécessairement visible dans le navigateur, donc l'accès repose sur la discrétion de l'adresse du site. C'est un choix temporaire, à remplacer par une authentification réelle (`request.auth != null`) dès que possible.

L'application utilise sept documents dans cette collection : `animals`, `health`, `production`, `reproduction`, `weights`, `supplements`, `dismissedReminders`.

Sans ces étapes, l'application affiche `📴 Local` ou `⚠️ Synchro KO` et continue de fonctionner sur l'appareil.

### Sauvegarde manuelle

Depuis la console du navigateur :
```js
JSON.stringify(data.exportData())   // exporter
data.importData(objet)              // réimporter
```

### Troupeau initial

Au premier lancement sur un appareil vierge, les caprins du classeur *Calcul alimentation Cabris* sont créés automatiquement avec leur historique de pesées. L'import est rejouable sans risque de doublon (identifiants stables) et reste accessible depuis la page *Mes Caprins* quand le troupeau est vide.

## 🛠️ Technologies

- HTML5, CSS3, JavaScript vanilla
- Graphiques SVG faits maison, sans librairie externe
- LocalStorage pour la persistance
- Un serveur Node minimal (`server.js`) uniquement pour l'hébergement

## 🧑‍💻 Reprendre le développement

```bash
git clone https://github.com/Maestro974/caprin-app.git
cd caprin-app
npm start
```

Aucune dépendance à installer, aucune étape de build. Sans variable
d'environnement, l'application démarre en local seul : ni synchronisation, ni
mot de passe — c'est le mode recommandé pour développer.

Le fichier [CLAUDE.md](CLAUDE.md) contient le contexte du projet : architecture,
décisions prises, pièges rencontrés et points en attente. Claude Code le lit
automatiquement au démarrage.

## 📋 Utilisation locale

Ouvrez `index.html` dans votre navigateur — aucune installation nécessaire.

Ou via le serveur inclus :
```bash
npm start
```

## ☁️ Déploiement (Render)

Le dépôt contient tout le nécessaire :
- `server.js` — serveur statique qui écoute sur `process.env.PORT`
- `package.json` — commande de démarrage `npm start`
- `render.yaml` — configuration du service

Sur Render, deux options fonctionnent :
- **Web Service** — Build Command vide, Start Command `node server.js`
- **Static Site** — Publish Directory `.`, aucune commande

## 📱 Responsive

Utilisable sur mobile, tablette et ordinateur.

## 📝 Notes

- Aucune connexion internet nécessaire une fois la page chargée
- Les données restent privées sur l'appareil

Créée avec ❤️ pour les éleveurs de caprins.
