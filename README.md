# Schémas Satisfactory

Petit outil pour dessiner nos usines Satisfactory sous forme de schémas : on part d'une ressource
(un puits de pétrole, une foreuse), on enchaîne les machines avec les « + », et le site calcule
tout seul le nombre de machines, l'horloge à régler, les débits sur chaque tapis ou tuyau et
l'électricité. On modifie à deux en même temps.

Site : https://kongy14.github.io/satisfactory-schemas/

## Utilisation

- **Étape** (en haut) : on ne voit que les bâtiments et recettes débloqués jusqu'à cette étape.
- **Recettes débloquées** : cocher les recettes alternatives trouvées (disques durs) et les recherches MAM faites.
  Ces réglages sont communs à toute la partie.
- **+ Ajouter une case** : une ressource, une machine, un générateur, une arrivée (produit venant d'ailleurs) ou une sortie.
- **« + » sur une case** : à droite, choisir où envoyer ce produit ; à gauche, d'où il vient.
- **Ajusté à ce qui arrive** (par défaut) : la case calcule le nombre de machines pour tout consommer.
  **Nombre fixé** : on impose N machines à X %, et le site signale ce qui manque.
- **Flèches** : débit réel et tapis ou tuyau nécessaire (rouge si ça dépasse ce qui est débloqué).
  Cliquer sur une flèche permet de fixer son débit, sinon le produit est partagé selon ce que chaque machine peut consommer.
- **Copier / coller** : Ctrl+C / Ctrl+V (Cmd sur Mac) sur une ou plusieurs cases (Maj+clic ou Maj+glisser pour en sélectionner plusieurs). Les liens entre elles suivent, et on peut coller dans un autre schéma.
- **Je veux produire…** : choisir un ou plusieurs produits et leur débit (ex. placage intelligent, 5/min). Le site calcule toute la chaîne
  jusqu'aux ressources : ce qu'il faut à l'entrée (avec le nombre de foreuses ou d'extracteurs à prévoir), les machines de chaque étape
  avec leur horloge, l'électricité et les sous-produits en trop. Pour chaque étape on peut changer de recette (parmi celles débloquées)
  ou cocher « je l'ai déjà » pour arrêter la chaîne à ce produit ; s'il sort d'un autre schéma, l'arrivée y est reliée directement.
  « Créer un nouveau schéma » ou « Ajouter à ce schéma » pose ensuite toutes les cases et les liens.
- **Relier des schémas** : faire par exemple un schéma Cuivre, Fer et Pétrole séparés, puis prendre dans l'un ce que fabrique l'autre.
  Dans le schéma Cuivre, mettre une **Sortie** au bout de la ligne (et lui donner un nom). Dans le schéma Pétrole, ajouter une **Arrivée**
  et choisir « D'un autre schéma » : schéma, sortie, produit et débit voulu. Le « + » à gauche d'une machine propose aussi directement
  les sorties des autres schémas qui fabriquent ce produit. La Sortie source affiche qui se sert chez elle et ce qui reste ; tout passe
  en rouge si on demande plus que ce qui est produit, et l'Arrivée affiche « lien cassé » si la source est supprimée.
  Chaque schéma reste calculé séparément : le débit voulu est fixé à la main.
- **Vue d'ensemble** (en haut de la liste des schémas) : une case par schéma avec ce qui entre et sort, des flèches pour les produits
  qui passent d'un schéma à l'autre, et le bilan électrique de toute la partie. Les cases se déplacent, la disposition est partagée.
- **Exemple** : dans un schéma vide, « Charger l'exemple » pose une ligne de pétrole complète.
- **Inviter mon ami** copie le lien de la partie. Tout ce qui est fait se synchronise en direct.

Un lien de partie ressemble à `…/#partie=xxxxxxxxxxxx`. Garder ce lien : c'est lui qui donne accès à la partie.

## Développement

```bash
npm install
npm run dev          # site en local
npm test             # vérifie le moteur de calcul sur une ligne de pétrole
npm run data         # régénère src/data/game.json depuis scripts/source/data1.0.json
npm run build
```

Ajouter `?local=1` à l'adresse pour travailler sans Firebase (sauvegarde dans le navigateur).

- `src/model/solver.ts` : le calcul des débits (y compris les boucles, comme les bidons du carburant dilué).
- `src/data/game.json` : recettes, bâtiments et déblocages, généré par `scripts/build_data.py`.
  Les noms français sont dans `scripts/fr.json` (à corriger si un nom diffère du jeu).
- `database.rules.json` : règles de la base Firebase (à coller dans la console Firebase).
- La mise en ligne est automatique à chaque envoi sur `main` (GitHub Actions → GitHub Pages).

## Sources

- Données du jeu (version 1.0) : [SatisfactoryTools](https://github.com/greeny/SatisfactoryTools) de greeny, licence MIT.
  Seul le fichier de données est utilisé.
- Icônes : chargées depuis le [wiki Satisfactory](https://satisfactory.wiki.gg) au moment de l'affichage.
  Satisfactory et ses images appartiennent à Coffee Stain Studios. Projet de fans, sans lien avec eux.
