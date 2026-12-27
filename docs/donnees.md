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
| Évolution de la population, chômage, propriétaires, résidences secondaires | INSEE, recensement | dernière | automatique |
| Niveau de vie, pauvreté | INSEE, Filosofi | 2021 | automatique sur la même page de l'INSEE ; une nouvelle année ouvre une nouvelle page, **à vérifier** |
| Loyers des appartements et des maisons | Ministère du Logement | dernière | automatique |
| Logements vacants (LOVAC) | Ministère du Logement | dernière du fichier | automatique |
| Zonage ABC | Ministère du Logement | dernière du fichier | automatique |
| Taxe foncière, ordures ménagères, majoration des résidences secondaires | DGFiP | dernière | automatique |
| Dette communale | OFGL | dernière | automatique |
| Cambriolages | Ministère de l'Intérieur | dernière du fichier | automatique |
| Accès aux médecins généralistes (APL) | DREES | dernière | automatique |
| Locaux raccordables à la fibre | Arcep | dernière | automatique |
| Potentiel radon | Ministère de l'Écologie | dernière du fichier | automatique |
| Part de diagnostics F et G | ADEME | en continu | automatique |
| Logements sociaux (part des résidences principales) | INSEE, recensement | dernière | automatique |
| Logements autorisés | Ministère de la Transition écologique, Sitadel | trois dernières années complètes | automatique |
| Eau du robinet conforme | Ministère de la Santé | année en cours à partir de juillet, sinon la précédente | automatique |
| Quartiers prioritaires | Caisse des Dépôts | 2024 | fixés par décret, à revoir au prochain zonage |

« Automatique » : `scripts/editions.mjs` ou l'adresse du producteur mène toujours au dernier fichier. Si le producteur change de format, la publication l'affiche en avertissement.

Quand une source ne répond pas, ou perd un tiers de ses communes, la dernière version publiée est conservée.

## Commerces et services

`scripts/build-equipements.mjs` lit la [Base permanente des équipements](https://www.insee.fr/fr/statistiques/8217525) de l'INSEE et prend la dernière édition de cette page (une nouvelle année peut ouvrir une nouvelle page, **à vérifier**). Les noms des médecins, dentistes et artisans ne sont pas repris, car ce sont souvent ceux de personnes.

## Copropriétés et antennes mobiles

`scripts/build-immeubles.mjs` lit chaque mois :

- le [registre national des copropriétés](https://www.data.gouv.fr/datasets/registre-national-dimmatriculation-des-coproprietes) de l'Anah, actualisé chaque jour. Le nom d'un syndic bénévole ou d'une personne à son compte n'est jamais repris : seuls figurent les syndics professionnels qui gèrent au moins dix copropriétés ;
- les [sites mobiles](https://www.data.gouv.fr/datasets/mon-reseau-mobile) de l'Arcep, chaque trimestre.

## En direct dans le navigateur

| Donnée | Producteur |
|---|---|
| Fonds de carte, cadastre, vues aériennes, altitude, adresses | IGN |
| Plan d'urbanisme, règlements, servitudes | Géoportail de l'urbanisme |
| Diagnostics énergétiques à l'adresse | ADEME |
| Écoles, indice de position sociale, carte scolaire des collèges, résultats au brevet et au bac | Éducation nationale |
| Année, logements, étages et murs du bâtiment | IGN, BD TOPO, d'après les fichiers fonciers de la DGFiP |
| Réseaux de chaleur, trafic routier, fréquentation des gares | Cerema, SNCF, ministère de la Transition écologique, par la Géoplateforme |
| Carreaux de 200 m (revenus, propriétaires, logements sociaux) | INSEE |
| Santé, sport, culture | IGN, BD TOPO |
| Bornes de recharge | transport.data.gouv.fr, IGN (dernière édition retrouvée à la publication) |
| Zones d'inondation potentielles, par hauteur d'eau à la station | Vigicrues, par la Géoplateforme |
| Bruit des aéroports | DGAC |
| Sismicité, débroussaillement, forêts publiques, espaces naturels | IGN, ONF, INPN, Conservatoire du littoral |

## Ce qui manque, et pourquoi

- **Géorisques** (argiles, catastrophes naturelles, plans de prévention) : service en maintenance en décembre 2026. À intégrer dès son retour ; la fiche y renvoie en attendant.
- **Inondations** : les zones de Vigicrues ne couvrent que certains cours d'eau surveillés. Hors zone ne veut pas dire sans risque.
- **Argiles** : hors Géorisques, les chiffres ne sont publiés que par intercommunalité.
- **Alsace, Moselle et Mayotte** : DVF ne couvre pas ces territoires.
- **Qualité de l'air, demandeurs d'emploi, bruit des routes, taux légal de logements sociaux (SRU), taux des frais de notaire** : aucun fichier national officiel directement exploitable n'a été trouvé.
- **Ventes d'avant 2021** : retirées des fichiers publics. Le Cerema (DVF+) les diffuse par un service de partage qui ne permet pas une mise à jour automatique.
- **Base nationale des bâtiments** (CSTB) : 40 Go. L'essentiel vient de la BD TOPO.
- **Îlots de chaleur** (Cerema) : un fichier par agglomération, 93 grands territoires seulement.
- **Couverture mobile** : les cartes de l'Arcep sont trop lourdes ; la distance aux antennes les remplace.
