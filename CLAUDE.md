# CaprinTrack — notes de projet

Application de gestion d'un élevage de caprins à La Réunion, en production sur
**https://caprin-app.onrender.com**.

Interface, libellés et commentaires de code sont **en français**.

## Principes à respecter

- **Aucune étape de build, aucune dépendance externe.** Les graphiques sont du
  SVG écrit à la main (`charts.js`), pas une librairie. L'application doit
  rester utilisable une fois la page chargée, sans réseau. Ne pas introduire
  npm/bundler/framework sans raison forte.
- **Le stockage local est la source de travail.** La synchronisation cloud vient
  par-dessus ; l'application fonctionne intégralement sans compte ni réseau.
- **Usage réel au champ, sur téléphone.** Chaque écran doit tenir sur 375 px et
  rester utilisable d'une main. Vérifier le rendu mobile avant de livrer.

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | Toutes les pages et modales, affichées/masquées par `app.js` |
| `data.js` | Modèle de données, calculs, rappels, rations. Aucune manipulation du DOM |
| `app.js` | Contrôleur : rendu, événements, formulaires |
| `charts.js` | Graphiques SVG maison + `escapeHtml` |
| `sync.js` | Réplication Firestore |
| `lock.js` | Verrou par mot de passe |
| `seed.js` | Troupeau de référence importé du tableur et des rapports PDF |
| `server.js` | Serveur statique + injection de la configuration |

**Toutes les écritures passent par `data.persist()`**, qui écrit dans
localStorage puis notifie `data.onChange`. C'est ce point unique qui permet à
`sync.js` de répliquer sans que le reste du code s'en occupe. Ne pas appeler
`localStorage.setItem` directement pour des données métier.

Les listes sont regénérées en permanence : les actions passent par des
attributs `data-action` / `data-id` et une délégation d'événements unique dans
`app.js` (`handleAction`). Ne pas ajouter de `onclick` inline.

Toute donnée saisie par l'utilisateur doit passer par `escapeHtml` avant d'être
injectée en HTML.

## Lancer en local

```bash
cd caprin-app && npm start        # http://localhost:3000
```

Sans variable d'environnement, l'application démarre en local seul : pas de
synchronisation, pas de mot de passe. C'est le mode recommandé pour développer.

⚠️ **Un fichier `firebase-config.local.json` à la racine fait écrire le serveur
local dans la base de PRODUCTION.** Il est ignoré par git. Ne le créer que pour
diagnostiquer la synchronisation, et le supprimer ensuite : des essais faits en
local ont déjà modifié des données réelles.

## Déploiement

Render redéploie automatiquement à chaque push sur `main`. Compter 2 à 4 min.

Deux variables d'environnement, sur le service Render :

| Variable | Contenu |
|---|---|
| `FIREBASE_API_KEY` | La clé du projet Firebase `caprin-app`, 39 caractères |
| `APP_PASSWORD` | Mot de passe d'accès à l'application |

Les autres identifiants Firebase (`projectId`, `appId`…) sont publics et vivent
dans `server.js`. **Seule la clé reste hors dépôt.**

⚠️ Render affiche les valeurs enregistrées masquées par des puces `•`. Copier
cet affichage et le recoller enregistre littéralement les puces. `server.js`
valide le format de la clé et affiche un message explicite dans l'application en
cas de valeur invalide — regarder l'infobulle du badge en haut à gauche.

## Synchronisation

Firestore, projet `caprin-app`, collection `troupeau`. Un document par type de
données (`animals`, `health`, `production`, `reproduction`, `weights`, `photos`,
`supplements`, `dismissedReminders`), chacun contenant `{ items: [...] }`.

- Au **premier échange** d'un appareil, local et distant sont fusionnés par
  identifiant, pour ne rien perdre de ce qui a été saisi hors ligne.
- **Ensuite le cloud fait foi**, sinon les suppressions ne se propageraient
  jamais.
- En cas d'écriture simultanée, la dernière l'emporte.

Les identifiants des enregistrements doivent donc rester **stables** : c'est ce
qui permet la fusion et l'idempotence de l'import (`seed.js`).

### Règles Firestore actuelles

```
match /troupeau/{document=**} { allow read, write: if true; }
```

**Accès ouvert** : qui dispose de la clé, visible dans le navigateur, peut lire
et écrire. Le mot de passe ne masque que l'interface, il ne protège pas la base.

C'est une dette assumée, décidée pour aller vite. Une authentification par
e-mail avait été implémentée puis retirée — voir le commit
`Remplace la connexion par compte par un mot de passe d'accès unique` pour la
remettre. Elle impose alors des règles `request.auth.uid == userId` et une
connexion au même compte sur chaque appareil.

## Décisions à ne pas défaire sans raison

- **Les purges sont identifiées par la catégorie `purge` uniquement.** Une
  version précédente devinait à partir du libellé du produit et classait à tort
  des soins qui n'étaient pas des antiparasitaires. Ne pas réintroduire de
  détection par mots-clés.
- **Les rations viennent du classeur « Calcul alimentation Cabris »** :
  granulés 20 g/kg, Panacur 0,25 g/kg. Ces deux formules sont exactes. En
  revanche les **seuils de 30 kg et 40 kg** (bicarbonate, vitamine) sont une
  reconstitution : le tableur les saisissait à la main. Ils sont modifiables
  depuis l'application.
- **Les photos sont stockées dans leur propre document**, séparées des fiches,
  et redimensionnées à 640 px avant enregistrement. Un document Firestore est
  limité à 1 Mo : au-delà d'une vingtaine de photos, il faudra passer sur un
  stockage dédié.
- **`seed.js` est versionné par `SEED_VERSION`.** L'augmenter rejoue l'import
  sur les appareils déjà équipés ; l'import est idempotent grâce aux
  identifiants stables.

## Environnement de développement (Windows)

- **Python n'est pas installé** sur le poste d'origine. Les fichiers `.xlsx` et
  `.pdf` ont été lus avec des scripts Node maison (dézippage + XML pour xlsx,
  décompression zlib + opérateurs de texte pour pdf).
- **PowerShell 5.1** : les guillemets d'un message de commit passé en argument
  sont mal transmis aux exécutables natifs. Utiliser
  `git commit -F fichier-message.txt`.
- Les images du logo ont été générées avec `System.Drawing` via PowerShell.

## En attente

- Les deux chevrettes nées en juillet 2026 (`CHEVRE-ROUGE`, `CHEVRE-BAR-NB`)
  n'ont ni mère ni père renseignés. Les saillies connues de la chèvre ne
  correspondent pas à leur date de naissance.
- La chèvre adulte est nommée « Chèvre Bariolé Rouge » d'après le tableur,
  alors que les rapports PDF l'appellent « Chèvre À ». Même animal, à confirmer.
- Aucune sauvegarde automatique : `data.exportData()` et `data.importData()`
  existent mais ne sont pas exposées dans l'interface.
