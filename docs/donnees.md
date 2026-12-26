# Données

Tout vient de producteurs publics. Rien n'est stocké dans le dépôt : les fichiers sont téléchargés à la publication, ou interrogés en direct par le navigateur.

## Ventes

| Donnée | Producteur | Mise à jour |
|---|---|---|
| [Demandes de valeurs foncières géolocalisées](https://www.data.gouv.fr/datasets/demandes-de-valeurs-foncieres-geolocalisees) | DGFiP, Etalab | avril et octobre |

## Indicateurs par commune

Préparés par `scripts/build-communes.mjs`.

| Donnée | Producteur | Année | Lien |
|---|---|---|---|
| Population, densité | INSEE, geo.api.gouv.fr | dernière | automatique |
| Évolution de la population, chômage, propriétaires, résidences secondaires | INSEE, recensement | 2022 | **à actualiser** |
| Niveau de vie, pauvreté | INSEE, Filosofi | 2021 | **à actualiser** |
| Loyers des appartements et des maisons | Ministère du Logement | 2025 | **à actualiser** |
| Logements vacants (LOVAC) | Ministère du Logement | 2025 | **à actualiser** |
| Zonage ABC | Ministère du Logement | 2026 | **à actualiser** |
| Taxe foncière, ordures ménagères, majoration des résidences secondaires | DGFiP | dernière | automatique |
| Dette communale | OFGL | dernière | automatique |
| Cambriolages | Ministère de l'Intérieur | dernière du fichier | à vérifier chaque année |
| Accès aux médecins généralistes (APL) | DREES | dernière | automatique |
| Locaux raccordables à la fibre | Arcep | dernière | automatique |
| Potentiel radon | Ministère de l'Écologie | 2026 | **à actualiser** |
| Part de diagnostics F et G | ADEME | en continu | automatique |
| Quartiers prioritaires | Caisse des Dépôts | 2024 | **à actualiser** |

Quand une source ne répond pas, la dernière version publiée est conservée.

## Commerces et services

`scripts/build-equipements.mjs` lit la [Base permanente des équipements](https://www.insee.fr/fr/statistiques/8217525) 2025 de l'INSEE (lien **à actualiser** chaque année). Les noms des médecins, dentistes et artisans ne sont pas repris, car ce sont souvent ceux de personnes.

## En direct dans le navigateur

| Donnée | Producteur |
|---|---|
| Fonds de carte, cadastre, vues aériennes, altitude, adresses | IGN |
| Plan d'urbanisme, règlements, servitudes | Géoportail de l'urbanisme |
| Diagnostics énergétiques à l'adresse | ADEME |
| Écoles, indice de position sociale | Éducation nationale |
| Carreaux de 200 m (revenus, propriétaires, logements sociaux) | INSEE |
| Santé, sport, culture | IGN, BD TOPO |
| Bornes de recharge | transport.data.gouv.fr, IGN (couche datée, **à actualiser**) |
| Bruit des aéroports | DGAC |
| Sismicité, débroussaillement, forêts publiques, espaces naturels | IGN, ONF, INPN, Conservatoire du littoral |

## Ce qui manque, et pourquoi

- **Géorisques** (inondations, argiles, catastrophes naturelles) : service en maintenance en décembre 2026. À intégrer dès son retour ; la fiche y renvoie en attendant.
- **Argiles** : hors Géorisques, les chiffres ne sont publiés que par intercommunalité.
- **Alsace, Moselle et Mayotte** : DVF ne couvre pas ces territoires.
- **Qualité de l'air, demandeurs d'emploi, permis de construire** : aucun fichier national par commune directement exploitable n'a été trouvé.
