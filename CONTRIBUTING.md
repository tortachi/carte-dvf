# Contribuer

Une erreur ou une idée ? Ouvrez un [signalement](https://github.com/tortachi/carte-dvf/issues/new/choose).

## Lancer le site

Il faut Node 22, Python 3 et la commande `unzip`. Aucun paquet à installer.

```sh
npm run data -- 33          # ventes d'un département (sans argument : toute la France)
npm run data:communes       # indicateurs par commune, environ 200 Mo à télécharger
npm run data:equipements    # commerces et services, environ 140 Mo à télécharger
npm run data:immeubles      # copropriétés et antennes mobiles, environ 440 Mo à télécharger
npm run data:autour         # accidents, pistes cyclables, friches, services, environ 480 Mo à télécharger
npm run data:proprietaires  # communes, sociétés, bailleurs propriétaires des parcelles, environ 420 Mo à télécharger
npm start                   # http://localhost:8000
npm test
npm run lint                # erreurs de code (ESLint, sans rien installer dans le projet)
npm run essai               # ouvre chaque écran dans Chrome, après npm run pages
npm run parcours            # refait les gestes d'un visiteur dans Chrome (il faut la Corse-du-Sud : npm run data -- 2A, npm run pages -- 2A)
```

## Organisation

| Fichier | Rôle |
|---|---|
| `js/core.js` | Calculs purs, testés : ventes, médianes, estimation |
| `js/app.js` | Démarrage |
| `js/etat.js` | État partagé, adresse de la page, mémoire locale |
| `js/donnees.js` | Chargement des ventes et des données nationales |
| `js/carte.js`, `js/couches.js` | Dessin et gestes ; couches publiques et leur menu |
| `js/panneau.js` | Tiroir, onglets, filtres actifs, légende |
| `js/national.js`, `ventes.js`, `commune.js`, `parcelle.js` | Les vues du panneau : accueil, marché et ventes, commune, parcelle |
| `js/estimation.js`, `js/recherche.js`, `js/commandes.js` | Estimation ; recherche d'adresse ; filtres et boutons |
| `js/estimer.js`, `js/visite.js` | Calcul de l'estimation ; avis sur un prix demandé et questions à poser |
| `js/rapport.js` | Rapport d'estimation à imprimer |
| `js/context.js`, `js/direct.js` | Catalogue des couches publiques ; lecture de celles qui sont en direct, une fonction par couche |
| `js/fiche.js` | Environs d'une parcelle, lus à la première fiche ouverte : liste des rubriques, résumé et affichage |
| `js/terrain.js`, `js/logement.js`, `js/quotidien.js`, `js/permis.js` | Les rubriques de la fiche, par thème |
| `js/ecoles.js`, `js/sitadel.js` | Écoles proches et collèges de secteur ; registre des permis de construire. Lus sur place par une copie privée, en direct sinon |
| `js/proprietaire.js`, `scripts/build-proprietaires.mjs` | Rubrique « Propriétaire » ; récolte des parcelles des personnes morales, sans nom de famille |
| `js/points.js` | Règles testées du résumé : points à vérifier et points forts |
| `js/carnet.js` | Biens enregistrés : notes de visite, évolution du prix demandé, sauvegarde et reprise d'un fichier |
| `js/grille.js` | Suivi d'un bien enregistré : visite, grille notée, étapes, documents |
| `js/marche.js`, `js/marche-vue.js` | Reventes, inflation, rues, saisons, garages, terrains à bâtir : calculs testés, puis affichage. `INFLATION` se complète chaque janvier |
| `js/voisines.js` | Nouvelles ventes à moins de 300 m des biens enregistrés, comparées sur l'appareil |
| `js/risques.js`, `js/catnat.js`, `js/dangers.js`, `scripts/risques.mjs`, `js/argile.js`, `js/loyers.js` | Géorisques, risques par commune préparés d'avance, leurs noms simples, leur place dans les pages ; carte des sols argileux ; loyers observés |
| `js/comparer.js`, `js/relation.js`, `js/communes.js` | page « Comparer des données » ; ses calculs ; liste des communes partagée avec « Préparer un achat » |
| `js/explorer.js`, `js/decouvrir.js`, `scripts/explorer.mjs` | page « Explorer la France » ; ses règles testées ; sa carte et sa liste de communes |
| `js/jeu.js`, `js/partie.js` | jeu « Devinez le prix » ; tirage, curseur et points, testés |
| `js/image.js`, `js/partager.js`, `js/ville.js` | images à partager, dessinées sur l'appareil ; leur bouton ; celui des pages de communes |
| `scripts/situer.mjs`, `scripts/departement.mjs`, `scripts/html.mjs` | pages de communes et de départements : courbe des prix, place parmi les autres ; corps d'une page de département ; tableaux |
| `scripts/sans-prix.mjs`, `scripts/vivre.mjs` | pages des communes sans ventes publiées ; tableau des indicateurs commun à toutes les pages |
| `js/couverture.js` | où chaque source s'arrête : « non publié ici » plutôt que « aucun » |
| `js/entrees.js` | les entrées de l'accueil, par intention : un lieu en tête, où vivre, explorer |
| `scripts/build-partage.mjs` | aperçus des liens : départements et 1 000 communes, dessinés dans Chrome à la publication |
| `js/zone.js` | zone dessinée à la main |
| `scripts/reponses.mjs` | réponses fixes des services publics, pour les parcours |
| `js/attente.js` | tient lieu de carte tant que le moteur n'est pas chargé : le texte s'affiche sans l'attendre |
| `js/avance.js` | demande d'un coup tous les fichiers de la fiche d'une parcelle |
| `js/memoire.js` | ce qui reste sur l'appareil, trié à la lecture ; sans dépendance |
| `js/journal.js` | une ligne par panne dans la console du navigateur ; rien n'est envoyé |
| `sw.js`, `js/horsligne.js` | copie du site gardée sur l'appareil ; active seulement sur le site publié |
| `serveur/`, `scripts/serveur.sh` | copie privée du site sur un serveur à soi, voir `docs/serveur.md` |
| `serveur/api.mjs`, `scripts/build-adresses.mjs`, `scripts/build-dpe.mjs` | bases SQLite d'une copie privée et le service qui les lit (`scripts/lire-*.mjs`) |
| `scripts/build-copie.mjs`, `js/copie.js` | sources gardées sur place par une copie privée ; le site public les interroge en direct |
| `js/acces.js` | Accès aux services publics, commun aux couches et à la fiche |
| `js/indicators.js` | Thèmes de la carte et portrait de commune |
| `js/comprendre.js` | L'explication qui s'ouvre sous un chiffre, dans l'onglet Commune et les pages des communes |
| `js/immeuble.js` | Règles testées : bâtiment, copropriété, collège de secteur, antennes |
| `scripts/empreintes.mjs`, `scripts/recolte.sh` | Publication : quelles données refaire, et leur fabrication en parallèle |
| `js/depart.js`, `js/worker.js` | Premier script exécuté : demande les ventes de l’écran d’arrivée avant que la carte soit prête |
| `js/base.js` | Briques communes au navigateur et aux scripts : la modifier refait toutes les données |
| `scripts/tranches.mjs` | Découpe des indicateurs par département et par thème, lue par le navigateur |
| `js/autour.js` | Règles testées : accidents, pistes, pente, zones à faibles émissions, cultures |
| `js/equip.js` | Types de commerces et de services |
| `js/basemap.js`, `js/ui.js`, `js/worker.js` | Fond de carte, affichage, chargement |
| `js/pages.js`, `js/listes.js` | Adresses des pages par commune ; recherche et tri dans leurs listes |
| `js/pret.js`, `js/achat.js` | Page « Préparer un achat » : calculs testés, puis affichage |
| `js/cout.js`, `js/projet.js` | Même page : coût par mois, louer ou acheter, prêt à taux zéro ; calculs testés, puis affichage |
| `js/outils.js`, `js/atelier.js` | Même page : échéancier, deux prêts, notaire, location, achat à deux, relais, renégociation ; calculs testés, puis affichage |
| `js/criteres.js`, `js/trouver.js` | Page « Trouver ma commune » : règles testées, puis affichage |
| `js/reseaux.js`, `js/carte-reseaux.js`, `scripts/build-reseaux.mjs` | Page « Carte des réseaux » : catalogue et lecture testés, affichage, récolte |
| `js/soleil.js` | Position du soleil, relief, ombres et façades : calculs testés, sans page ni réseau |
| `js/lumiere.js`, `js/ombres.js` | Ce qu'on en dit (fiche et page), et la page « Où tape le soleil ? » |
| `js/navette.js`, `js/travail.js` | Page « Vivre près du travail » : règles testées, puis carte et liste |
| `js/horaires.js` | Trajets en transports en commun : lecture des horaires et recherche, calculs testés |
| `scripts/regions-transports.mjs` | Régions et réseaux dont les horaires sont récoltés |
| `js/lieu.js` | Recherche d'un lieu et mots des boutons, communs aux pages avec une grande carte |
| `js/epoques.js`, `js/autrefois.js` | Page « Remonter le temps » : époques, lieux et adresse testés, deux cartes et leur barre |
| `js/passe.js`, `scripts/build-population.mjs`, `scripts/histoire.mjs` | Population depuis 1876 : phrases et courbe communes à la carte et aux pages, récolte, section des pages |
| `js/voisinage.js` | Rubrique « Trains et réseaux » de la fiche |
| `js/plafond.js` | Communes où les loyers sont plafonnés, et phrase sur le recul de la côte |
| `scripts/milieu.mjs` | Récolte par commune : sécurité, air, côte, mer, montagne, écoles |
| `scripts/` | Préparation des données ; `editions.mjs` retrouve la dernière édition des fichiers annuels ; `build-pages.mjs` écrit les pages par commune (`npm run pages`) ; `version.mjs` marque les fichiers publiés pour qu'un navigateur ne mélange pas deux versions du site ; `essai.mjs` ouvre le site dans Chrome ; `parcours.mjs` y refait les gestes d'un visiteur et dit quelle part de chaque fichier ils exécutent ; `veille.mjs` contrôle les services lus en direct |

## Vitesse d'affichage

- `data/index/` dit quelles communes ont des ventes dans chaque carreau de 0,2° : les ventes se chargent sans attendre la carte.
- `data/ventes/` range les ventes en colonnes et partage les adresses entre ventes d'un même lieu. Un changement de format impose de changer `v` dans `packSales`, `unpackSales` et l'adresse donnée par `salesUrl` (`js/core.js`).
- Une commune de plus de 4 000 ventes est aussi publiée par quartiers (`cutSales` dans `scripts/ventes.mjs`), décrits dans `data/index/`. La carte ne lit que ceux de son cadre. Un calcul qui porte sur toute la commune ne peut donc pas s'appuyer sur les ventes chargées : la médiane communale est fournie avec le découpage, et l'estimation demande les quartiers de tout son rayon de recherche.
- Le fichier entier reste publié : il sert aux pages par commune, et de secours si le site est republié pendant une visite.
- Nos couches sont ajoutées au style avant de le donner à MapLibre (`dress` dans `js/carte.js`) : ajoutées une par une, elles faisaient relire tout le style à chaque fois.
- Les fichiers nationaux ne sont demandés que par l'écran qui s'en sert (`national`, `towns`, `indicators` dans `js/donnees.js`).
- Une variable partagée ne se modifie que dans le module qui la déclare ; les autres l'importent.
- Un nouveau module doit être ajouté aux `modulepreload` de `index.html`, sauf s'il n'est lu qu'à la demande, comme `js/fiche.js`.
- Un service public lent n'est interrogé que lorsqu'on déplie sa rubrique (`later` dans `js/fiche.js`).

## Règles

- Pas d'outil de compilation ni de dépendance : le navigateur lit les fichiers tels quels.
- Seulement des données de producteurs publics, avec leur source et leur année affichées.
- Aucun texte externe inséré comme HTML, aucun traceur.
- Les pages par commune sont indexables : jamais de vente, d'adresse ni de parcelle, et au moins dix ventes derrière chaque prix.
- `npm test`, `npm run lint`, `npm run parcours` et `npx prettier@3.10.3 --check .` doivent passer.
- Un nouveau geste ou un nouvel écran vient avec son parcours, dans `scripts/parcours.mjs`.

Un nouveau service interrogé par le navigateur doit être annoncé dans `scripts/build-infos.mjs` (mentions légales).

## Proposer un changement

Chaque évolution passe par une PR. Sa section « Nouveauté », écrite pour les visiteurs, paraît sur la page `nouveautes/` à la publication, sous le titre de la PR ; elle reste vide pour un changement technique.

## Ajouter une donnée

- **Par commune** : une fonction dans `SOURCES` (`scripts/build-communes.mjs`), puis une entrée dans `THEMES` (`js/indicators.js`).
- **Couche de carte** : une entrée dans `LAYERS` (`js/context.js`). Si ses points sont lus en direct (`live`), une fonction aussi dans `READERS` (`js/direct.js`).
- Dans les deux cas, compléter `docs/donnees.md`.

## Entretien

Le site se met à jour seul le 14 et le 24 de chaque mois. Si quelque chose cloche, un signalement « Entretien : à vérifier » s'ouvre, puis se ferme quand tout va bien. Une publication qui échoue laisse l'ancien site en ligne.

| Message | Que faire |
|---|---|
| Source « … » indisponible | Rien la première fois : l'ancienne donnée est gardée. Si cela dure, corriger la source dans `scripts/build-communes.mjs` |
| Horaires des transports non actualisés | Une région n'a pas d'horaires, ou les siens ont plus de 45 jours : lire le journal, puis corriger sa source dans `scripts/regions-transports.mjs` |
| Trop lent, abandonné | Rien : l'ancienne donnée est gardée. Si cela dure, augmenter `LIMIT` (`scripts/editions.mjs`) en restant sous les 45 minutes de la publication |
| Communes au lieu de… | Fichier tronqué ou vraie baisse : ouvrir le fichier du producteur avant de changer le seuil `shrunk` (`scripts/editions.mjs`) |
| Colonnes absentes, années manquantes | Le fichier DVF a changé : comparer avec `COLUMNS` (`js/core.js`), ou attendre la fin de sa mise en ligne |
| Couche introuvable | Son nom a changé : chercher le nouveau dans le service de l'IGN et le corriger dans `js/`, où une recherche de l'ancien nom le retrouve |
| Un écran ne s'affiche pas | Reproduire avec `npm run essai` |

- **Relancer** : onglet Actions, « Publier le site », « Run workflow ».
- **Revenir en arrière** : bouton « Revert » de la PR fautive, puis fusionner la PR créée.
- **Après 60 jours sans activité**, GitHub suspend une mise à jour automatique. Chaque passage la réactive pour l'éviter ; si elle s'arrête quand même : onglet Actions, « Publier le site », « Enable workflow ».
- **Un visiteur signale une panne** : lui demander les lignes « [Au m²] » de la console de son navigateur.
- **MapLibre** : les fichiers de `vendor/` viennent de `dist/` du paquet npm `maplibre-gl`. Les remplacer ensemble, puis `npm run essai`.
- **Fond de carte** : `fond/` est écrit par `node scripts/build-fond.mjs`, jamais à la main.
- **Prévoir un secours** : une deuxième personne de confiance peut relancer, corriger et publier si elle est ajoutée dans Settings, Collaborators. Rien d'autre n'est nécessaire : il n'y a ni mot de passe, ni serveur, ni abonnement.
- **Place** : chaque publication affiche le poids du site et de ses plus gros dossiers. GitHub Pages s'arrête à 1 000 Mo ; une alerte s'affiche à 900.
- **Actions GitHub** : Dependabot propose les mises à jour chaque mois.
