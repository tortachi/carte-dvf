# Au m²

[![Publication](https://github.com/tortachi/carte-dvf/actions/workflows/deploy.yml/badge.svg)](https://github.com/tortachi/carte-dvf/actions/workflows/deploy.yml)

Les prix de vente immobiliers en France, de la carte nationale à la parcelle, avec les données publiques qui aident à les comprendre.

**[Ouvrir la carte](https://tortachi.github.io/carte-dvf/)**

[![Carte des prix de vente à Bordeaux](docs/images/marche.webp)](https://tortachi.github.io/carte-dvf/)

## Ce qu'on y trouve

- **Les ventes réelles** : prix médian, tendance et historique de chaque parcelle, pour la zone affichée ou dessinée.
- **Une estimation** à partir des ventes voisines, avec sa fourchette, les ventes utilisées et un rapport à imprimer.
- **Un avis sur un prix demandé** : où il se place parmi ces ventes, travaux compris, et les questions à poser à la visite.
- **Une aide à l'achat** : mensualité du prêt, vrai coût par mois avec l'énergie, louer ou acheter, ce qui resterait en revendant après 5, 10 ou 15 ans, droit au prêt à taux zéro, communes à portée d'un budget, comparaison de trois communes.
- **Une page par commune** : [prix, évolution, loyers et voisinage](https://tortachi.github.io/carte-dvf/prix/) pour plus de 20 000 communes, avec la qualité de l'eau du robinet.
- **31 cartes par commune** : prix, évolution des prix, loyers, rendement, taxe foncière, niveau de vie, logements sociaux, permis de construire, médecins, fibre, dette…
- **50 couches** : diagnostics énergétiques, copropriétés, plan d'urbanisme, pistes cyclables, accidents, champs, cartes anciennes, commerces, écoles, transports, bruit, sismicité, espaces naturels…
- **Une fiche par parcelle** : année du bâtiment, copropriété, type de propriétaire (jamais le nom d'un particulier), collège de secteur et résultats des écoles, règlement d'urbanisme, trajets en 15 minutes, accidents, friches, réseau mobile, commerces, voies ferrées et réseaux proches.
- **Trouver ma commune** : un budget et des critères à cocher (mer, école, médecins, fibre, risques, air, montagne), puis la liste et la carte des communes qui conviennent.
- **Carte des réseaux** : voies ferrées, lignes et postes électriques, centrales, éoliennes, voies navigables, barrages, téléphériques, aéroports, stations d'épuration, canalisations de gaz et de pétrole de toute la France.
- **Remonter le temps** : le même endroit en 1950 et aujourd'hui, ou sur les cartes de Cassini et d'état-major ; la population de chaque commune depuis 1876.
- **Où tape le soleil ?** : les ombres heure par heure en volume, et les heures de soleil d'une façade, d'un étage ou d'un jardin, bâtiments et relief compris.
- **Vivre près du travail** : les communes à portée d'un ou deux lieux de travail, avec leurs prix. En voiture, à pied et, dans seize régions, en transports en commun avec les lignes à prendre.
- **Explorer** : une ville au hasard et ce qui la distingue, la surface qu'un budget permet dans chaque département, les communes où les prix montent ou baissent le plus.
- **Devinez le prix** : un jeu en cinq communes, avec un lien de défi. Le record reste sur l'appareil.
- **Images à partager** : une ville, un classement ou un score, dessinés sur l'appareil. Un lien envoyé par message montre la ville et son prix.
- **Pratique** : filtres, export CSV, lien à partager, biens enregistrés sur l'appareil avec notes de visite, évolution du prix de l'annonce, nouvelles ventes à moins de 300 m et sauvegarde dans un fichier, mode sombre, site installable sur téléphone. Sans compte ni traceur.

| Carte thématique | Commerces et services | Sur mobile |
|---|---|---|
| ![Résidences secondaires par département](docs/images/theme.webp) | ![Commerces autour d'une rue](docs/images/couches.webp) | ![Panneau sur téléphone](docs/images/mobile.webp) |

## Limites

- Le Bas-Rhin, le Haut-Rhin, la Moselle et Mayotte sont absents de DVF.
- Les ventes couvrent cinq ans, avec environ six mois de retard.
- L'estimation ignore l'état du bien, l'étage et les travaux : c'est une indication, pas une expertise.

## En savoir plus

- [Données : sources, années, mises à jour](docs/donnees.md)
- [Méthode : calcul des prix, estimation, indicateurs](docs/methode.md)
- [Votre copie privée, sur votre serveur, derrière Tailscale](docs/serveur.md)
- [Contribuer : lancer le site, organisation du code](CONTRIBUTING.md)

## L'installer chez soi

Pour une copie privée sur un NUC, un NAS ou un serveur, avec Docker :

```bash
git clone https://github.com/tortachi/carte-dvf.git
cd carte-dvf/serveur
docker compose up -d --build
sudo tailscale serve --bg 8080   # visible seulement depuis vos appareils Tailscale
```

Elle garde aussi sur place les adresses, les diagnostics énergétiques, les permis de construire, les sols argileux et les écoles, que le site public demande en direct. Vérifications, réglages et dépannage : [mode d'emploi complet](docs/serveur.md).

## Publication

Chaque envoi sur `main` publie le site, et une mise à jour automatique passe chaque mois. Pour une copie du projet, choisir **Settings > Pages > Source : GitHub Actions**.

## Crédits

Données publiques : DGFiP, Etalab, IGN, INSEE, ADEME, Arcep, DREES, OFGL et [autres producteurs](docs/donnees.md). Carte : [MapLibre GL JS](https://maplibre.org) (BSD-3). Polices : [Bricolage Grotesque](https://github.com/ateliertriay/bricolage) (OFL) et Source Sans Pro sur la carte (OFL).

## Licence

Le code est sous [licence MIT](LICENSE). Les données, la carte et la police gardent les licences de leurs auteurs ; la réutilisation des ventes DVF ne doit permettre ni d'identifier des personnes, ni l'indexation des ventes par les moteurs de recherche.

Site indépendant, sans lien avec l'administration.
