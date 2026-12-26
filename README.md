# Au m²

Carte des prix de vente immobiliers en France, de la vue nationale à la parcelle, à partir des données publiques DVF.

## Ce que fait le site

- **Carte continue** : prix médian par département, puis par commune, puis chaque vente et chaque parcelle.
- **Chiffres liés à la carte** : médiane, évolution, volumes et prix par nombre de pièces se recalculent pour le cadre affiché ou pour une zone dessinée.
- **Échelle des prix** : la légende est un histogramme dont les poignées filtrent la carte.
- **Fiche de parcelle** : historique des ventes, composition, écart à la médiane communale, revente.
- **Estimation** par ventes comparables, avec fourchette, niveau de fiabilité et liste des ventes utilisées.
- **Dix cartes thématiques** par commune : loyers, rendement locatif, niveau de vie, taxe foncière, cambriolages, passoires énergétiques, logements vacants, densité.
- **Portrait de commune** comparé à la France.
- **Dix-sept couches** superposables : diagnostics énergétiques, plan d'urbanisme, monuments, écoles, transports, quartier INSEE, bruit, débroussaillement, milieux naturels.
- **Environnement de chaque parcelle**, lu en direct : zonage et règlement, servitudes, diagnostics voisins, profil du quartier, écoles, altitude.
- Biens enregistrés et recherches récentes, gardés sur l'appareil.
- Filtres, tri, export CSV, lien partageable, vue aérienne, mode sombre, version mobile.

## Mise en ligne

1. Dans **Settings > Pages**, choisir **Source : GitHub Actions**.
2. Pousser sur `main`, ou lancer **Actions > Publier le site**.

Le workflow télécharge les fichiers officiels, fabrique les données et publie le tout. Il repasse chaque mois ; les données ne sont refaites que si la source a changé. Elles ne sont pas stockées dans le dépôt.

## En local

Node 22 et Python 3 suffisent, sans installation de paquets.

```sh
npm run data:communes   # indicateurs par commune
npm run data -- 33 75   # quelques départements ; sans argument : toute la France
npm start               # http://localhost:8000
npm test
```

## Comment les prix sont calculés

DVF contient une ligne par local et par nature de culture, avec le prix total répété à chaque ligne. `js/core.js` reconstitue une vente par mutation, compte son prix une seule fois et dédoublonne les surfaces.

Le prix au m² n'existe que pour les ventes d'un seul type de bien. Les médianes écartent les ventes groupées, les natures autres que la vente, les prix inférieurs à 1 000 € et les prix au m² hors bornes. Ces ventes restent visibles, en gris.

## Précision de l'estimation

Test sur 883 ventes de 2025 (Bordeaux, Nice, Brest, Soulac-sur-Mer), estimées avec les seules ventes antérieures : l'erreur médiane va de 14 à 22 % selon la ville et le type de bien, et 66 à 82 % des prix réels tombent dans la fourchette.

## Limites

- Le Bas-Rhin, le Haut-Rhin, la Moselle et Mayotte sont absents de DVF.
- La source couvre cinq ans, avec environ six mois de retard.
- L'état du bien, l'étage et les travaux n'y figurent pas : l'estimation est une indication, pas une expertise.

## Sources

| Donnée | Producteur | Mode |
|---|---|---|
| Ventes ([DVF géolocalisées](https://www.data.gouv.fr/datasets/demandes-de-valeurs-foncieres-geolocalisees)) | DGFiP, Etalab | préparé chaque mois |
| Loyers d'annonce, logements vacants (LOVAC), zonage ABC | Ministère du Logement | préparé chaque mois |
| Niveau de vie, pauvreté (Filosofi), population | INSEE | préparé chaque mois |
| Taux de taxe foncière, ordures ménagères, majoration | DGFiP | préparé chaque mois |
| Cambriolages | Ministère de l'Intérieur | préparé chaque mois |
| Diagnostics de performance énergétique | ADEME | préparé et en direct |
| Écoles, indice de position sociale | Éducation nationale | en direct |
| Urbanisme, servitudes, cadastre, altitude, carreaux INSEE, couches | IGN Géoplateforme | en direct |

`scripts/build-communes.mjs` pointe vers des fichiers datés pour les loyers, les revenus, la vacance et le zonage ABC : leurs identifiants sont à actualiser à chaque nouvelle édition annuelle. Si une source est en panne, la dernière version publiée est conservée.

Cartographie [MapLibre GL JS](https://maplibre.org) (BSD-3), police [Bricolage Grotesque](https://github.com/ateliertriay/bricolage) (OFL).

Site indépendant, sans lien avec l'administration.
