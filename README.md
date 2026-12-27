# CaprinTrack

Application en français pour suivre un troupeau caprin sur téléphone et ordinateur.

## Utilisation quotidienne

- **Accueil**. Les compteurs ouvrent le troupeau présent, les échéances en retard ou à sept jours, les fiches sans pesée et le journal du lait du jour. Le calendrier affiche aussi les prochaines échéances plus lointaines. Les dernières purges sont repliables.
- **Troupeau**. Chercher par nom ou numéro, sans tenir compte des accents. Depuis une carte, ouvrir la fiche ou saisir une pesée ou un soin. Une modification du numéro conserve les liens de la fiche. Pour retirer un doublon de la liste des présents, utiliser « Sortie ou archivage ». Pour le réintégrer, filtrer sur « Sortis ou archivés ». L’archivage ne fusionne ni n’efface les événements.
- **Pesées**. La date de première pesée proposée est le jour de la saisie. Dans la rubrique Croissance d’une fiche, consulter la courbe, corriger ou retirer une mesure. Les anciennes pesées n’ont pas été redatées.
- **Santé**. Le mode collectif crée un soin par caprin sélectionné, avec un coût par animal. Un rappel de suivi est facultatif. Pour un vaccin, il remplace le rappel annuel automatique de la dernière injection. Utiliser « Saisir le soin » depuis le rappel pour enregistrer son suivi. Une recherche peut porter sur le caprin, la description ou les notes. Le total des frais porte sur la sélection.
- **Production**. Indiquer l’heure et la quantité de chaque traite. La saisie du troupeau ajoute une séance à l’historique. Une case vide ne modifie aucune saisie. Pour corriger une quantité, modifier la ligne dans le journal. Deux entrées d’une même chèvre à la même minute sont refusées. Les volumes historiques sans heure sont inclus dans le total. La moyenne porte sur les jours avec au moins une saisie.
- **Reproduction**. La saillie la plus récente de chaque femelle alimente les rappels. Le diagnostic peut être positif, négatif ou à confirmer. Un résultat négatif clôt le cycle concerné. Sans lien explicite, l’application recherche la dernière saillie compatible avec la date de l’événement. Vérifier la filiation proposée avant d’enregistrer une mise bas. Les dates calculées sont indicatives.
- **Alimentation**. Les estimations utilisent la dernière pesée et les paramètres du tableur, modifiables. Un caprin sans pesée n’entre pas dans les totaux. Le vermifuge du tableur est exclu des rations et de la simulation. Vérifier les paramètres avec un professionnel avant utilisation.

## Mes données

Le bouton d’état en haut ou « Synchronisation et sauvegarde » en bas de l’accueil ouvre le panneau de sauvegarde. Attendre la confirmation des huit catégories si une copie synchronisée est attendue. Télécharger aussi une copie de chaque appareil ayant des envois en attente avant tout changement important.

Le fichier JSON contient les fiches, soins, traites, événements de reproduction, pesées, photos, compléments et rappels ignorés. Il peut aussi contenir les envois en attente, des valeurs locales antérieures différentes du serveur et les versions comparées lors d’un conflit. Conserver cette copie confidentielle hors du dépôt. Le vérificateur contrôle la structure, les identifiants, les dates d’événements et les références aux animaux. Il compare les huit listes à cet appareil, sans les importer. Une restauration complète doit être testée séparément.

Une page déjà chargée permet de poursuivre la saisie hors connexion. La réouverture de la page sans réseau n’est pas garantie. Ne pas effacer les données du navigateur avant confirmation de l’envoi et sauvegarde. Actualiser les anciens onglets avant de reprendre les saisies sur plusieurs appareils.

Les modifications locales sont enregistrées avec une file d’envoi. Les transactions Firestore relisent les lignes modifiées et conservent les autres. Si deux versions d’une même ligne divergent, télécharger une sauvegarde et comparer les versions dans « Mes données ». Les choix concernent la ligne entière. Les collisions de numéros entre fiches distinctes nécessitent une vérification manuelle. Les anciens clients ouverts peuvent encore écrire selon la logique précédente.

## Développement

Node.js 18 ou ultérieur. Sans configuration, le serveur utilise des données locales et un troupeau vide.

```sh
npm test
npm start
```

Ouvrir http://localhost:3000. Pour les essais, ne fournir aucune clé de production, y compris via le fichier local firebase-config.local.json. Les tests Node travaillent avec des données fictives en mémoire.

## Hébergement et confidentialité

Render lance node server.js depuis la branche main. Le serveur limite les ressources servies à l’interface et aux icônes. Les données d’amorçage ne sont plus distribuées. Cela ne supprime pas les copies figurant dans l’historique Git ou les caches existants.

Le serveur lit FIREBASE_API_KEY (ou FIREBASE_CONFIG) et APP_PASSWORD. Le verrou partagé actuel est côté navigateur. Il ne garantit pas la confidentialité du mot de passe ni l’autorisation des accès Firestore. Vérifier les règles effectivement publiées, préparer une authentification individuelle et des règles limitées aux membres autorisés avant d’étendre l’accès. Ne pas publier de règles ouvertes. La limite de taille d’un document Firestore reste applicable à chaque catégorie, notamment aux photos.
