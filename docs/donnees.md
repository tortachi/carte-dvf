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
| Cambriolages, vols sans violence, violences hors de la famille, dégradations, vols dans les véhicules | Ministère de l'Intérieur (SSMSI) | dernière du fichier | automatique |
| Particules fines (PM2,5) | Ineris, Ecolab | dernière du fichier | automatique ; France métropolitaine |
| Communes qui doivent s'adapter au recul de la côte | Ministère de la Transition écologique | dernier décret du fichier | automatique |
| Littoral, pour la distance à la mer | communes de la loi Littoral, copie publiée sur data.gouv.fr | 2018 | figée ; codes des communes fusionnées remis à jour |
| Communes de montagne | OFGL | dernier exercice | automatique |
| Écoles maternelles et élémentaires | Annuaire de l'Éducation nationale | en continu | automatique |
| Communes où les loyers sont plafonnés | arrêtés préfectoraux, liste réunie par Naistor sur data.gouv.fr | octobre 2026 | à la main, dans `js/plafond.js` : à revoir à chaque nouveau décret |
| Prêt à taux zéro | Code de la construction, art. D31-10-1 et suivants | règles de 2026 | à la main, dans `js/cout.js` : à revoir à chaque nouveau décret |
| Accès aux médecins généralistes (APL) | DREES | dernière | automatique |
| Locaux raccordables à la fibre | Arcep | dernière | automatique |
| Potentiel radon | Ministère de l'Écologie | dernière du fichier | automatique |
| Part de diagnostics F et G | ADEME | en continu | automatique |
| Logements sociaux (part des résidences principales) | INSEE, recensement | dernière | automatique |
| Logements autorisés | Ministère de la Transition écologique, Sitadel | trois dernières années complètes | automatique |
| Eau du robinet : conformité, nitrates, pesticides, PFAS, dureté | Ministère de la Santé | année en cours à partir de juillet, sinon la précédente | automatique |
| Maisons, époque et taille des logements, entreprises | INSEE, dossier complet | dernière | automatique |
| Dentistes, infirmiers, kinésithérapeutes, sages-femmes | DREES | dernière | automatique |
| Électricité par logement, raccordement au gaz | Ministère de la Transition écologique, somme des quartiers INSEE | dernière | automatique |
| Sols argileux, habitants exposés aux crues et à la mer | Ministère de la Transition écologique, par intercommunalité | 2025 | à vérifier : étude ponctuelle |
| Température, chaleur, gel, pluie | Météo-France, dix dernières années complètes à la station la plus comparable en distance et en altitude (100 m comptent comme 10 km) | dernière | automatique |
| Taxe de séjour d'une location non classée | Ministère de l'Économie, Delta | en cours | automatique |
| Petites villes de demain | ANCT | dernière | automatique |
| Appellations d'origine (`data/aoc.json`) | INAO | dernière | automatique |
| Quartiers prioritaires | Caisse des Dépôts | 2024 | fixés par décret, à revoir au prochain zonage |

« Automatique » : `scripts/editions.mjs` ou l'adresse du producteur mène toujours au dernier fichier. Si le producteur change de format, la publication l'affiche en avertissement.

Quand une source ne répond pas, ou perd un tiers de ses communes, la dernière version publiée est conservée.

## Commerces et services

`scripts/build-equipements.mjs` lit la [Base permanente des équipements](https://www.insee.fr/fr/statistiques/8217525) de l'INSEE et prend la dernière édition de cette page (une nouvelle année peut ouvrir une nouvelle page, **à vérifier**). Les noms des médecins, dentistes et artisans ne sont pas repris, car ce sont souvent ceux de personnes.

## Copropriétés et antennes mobiles

`scripts/build-immeubles.mjs` lit chaque mois :

- le [registre national des copropriétés](https://www.data.gouv.fr/datasets/registre-national-dimmatriculation-des-coproprietes) de l'Anah, actualisé chaque jour. Le nom d'un syndic bénévole ou d'une personne à son compte n'est jamais repris : seuls figurent les syndics professionnels qui gèrent au moins dix copropriétés ;
- les [sites mobiles](https://www.data.gouv.fr/datasets/mon-reseau-mobile) de l'Arcep, chaque trimestre.

À la publication, `npm run pages` découpe ces indicateurs dans `data/indicateurs/` : un résumé national, un fichier par département et un par thème. Le navigateur ne lit que ceux de l'écran affiché.

## Propriétaires des parcelles

`scripts/build-proprietaires.mjs` lit chaque mois les [parcelles des personnes morales](https://www.data.gouv.fr/datasets/fichiers-des-locaux-et-des-parcelles-des-personnes-morales) de la DGFiP (Licence Ouverte 2.0, une édition par an, situation au 1er janvier). Les particuliers, les entrepreneurs individuels, les sociétés à une seule personne et presque toutes les copropriétés n'y sont pas.

Des noms de personnes y restent pourtant. Celui d'une société civile (SCI, groupement agricole ou forestier), d'une copropriété, d'une indivision ou d'une succession n'est jamais repris, seulement sa forme. Sans numéro d'entreprise, un nom n'est repris que s'il commence par celui d'un groupement (« Syndicat… », « Association… »).

## Autour d'un logement

`scripts/build-autour.mjs` lit chaque mois :

- les [accidents de la route](https://www.data.gouv.fr/datasets/bases-de-donnees-annuelles-des-accidents-corporels-de-la-circulation-routiere-annees-de-2005-a-2025) avec blessé des cinq dernières années (ministère de l'Intérieur). Seules l'année et la gravité sont reprises ;
- les [aménagements cyclables](https://www.data.gouv.fr/datasets/amenagements-cyclables-france-metropolitaine) de métropole (Geovelo, d'après OpenStreetMap). Seules les pistes, bandes, voies vertes et couloirs de bus sont repris ;
- les [maisons France services](https://www.data.gouv.fr/datasets/liste-des-structures-labellisees-france-services) (ANCT), les [déchèteries](https://data.ademe.fr/datasets/sinoe-(r)-annuaire-des-decheteries-dma) (ADEME) et les [friches](https://www.data.gouv.fr/datasets/sites-references-dans-cartofriches) (Cerema), sans le nom de leur propriétaire ;
- les [zones à faibles émissions](https://www.data.gouv.fr/datasets/base-nationale-consolidee-des-zones-a-faibles-emissions) déclarées par les villes. Celle du Grand Paris n'y figure pas.

## Loyers observés

`scripts/build-loyers.mjs` lit chaque mois les [résultats des observatoires locaux des loyers](https://www.data.gouv.fr/datasets/resultats-des-observatoires-locaux-des-loyers-par-agglomeration) : dernière édition non vide de chaque agglomération, de quatre ans au plus. Un loyer fondé sur moins de 50 relevés n'est pas repris. Une commune partagée entre plusieurs zones, comme Bordeaux, prend le loyer de toute l'agglomération.

## Risques par commune

`scripts/build-risques.mjs` lit chaque mois, par lots de vingt communes, les risques recensés et les arrêtés de catastrophe naturelle de la base GASPAR ([Géorisques](https://www.georisques.gouv.fr/donnees/bases-de-donnees/base-gaspar)). Ils s'affichent donc même quand ce service est en panne. Le rapport à l'adresse, lui, reste demandé en direct. Une commune absente de la base est signalée comme telle, jamais comme sans risque. Une ancienne commune montre les risques de la commune nouvelle et ses propres catastrophes.

## En direct dans le navigateur

| Donnée | Producteur |
|---|---|
| Fonds de carte, cadastre, vues aériennes, altitude, adresses | IGN. Le style du plan, ses pictogrammes et ses polices sont copiés dans `fond/` par `scripts/build-fond.mjs` et rafraîchis à chaque publication ; les tuiles sont lues en direct |
| Plan d'urbanisme, règlements, servitudes | Géoportail de l'urbanisme |
| Permis de construire, d'aménager et de démolir, par section du cadastre | Ministère de la Transition écologique, Sitadel (service DiDo) |
| Diagnostics énergétiques à l'adresse | ADEME |
| Écoles, indice de position sociale, carte scolaire des collèges, résultats au brevet et au bac | Éducation nationale |
| Zone accessible en 15 minutes, altitude et pente, parkings, champs, vignobles d'appellation, sols artificialisés, cartes anciennes | IGN, INAO |
| Année, logements, étages et murs du bâtiment | IGN, BD TOPO, d'après les fichiers fonciers de la DGFiP |
| Réseaux de chaleur, trafic routier, fréquentation des gares | Cerema, SNCF, ministère de la Transition écologique, par la Géoplateforme |
| Carreaux de 200 m (revenus, propriétaires, logements sociaux) | INSEE |
| Santé, sport, culture | IGN, BD TOPO |
| Bornes de recharge | transport.data.gouv.fr, IGN (dernière édition retrouvée à la publication) |
| Zones d'inondation potentielles, par hauteur d'eau à la station | Vigicrues, par la Géoplateforme |
| Risques connus à l'adresse, catastrophes naturelles reconnues depuis 1982 | BRGM et ministère de la Transition écologique, Géorisques |
| Sols argileux par terrain, édition 2026 | BRGM, fichier PMTiles de la DINUM sur data.gouv.fr, lu par petits morceaux (`js/argile.js`) ; adresse **à changer à chaque édition** |
| Lignes à haute tension et pylônes, postes électriques, stations d'épuration, voies ferrées | IGN, BD TOPO |
| Grandes canalisations de gaz, de pétrole et de produits chimiques | Exploitants, par Géorisques ; tracé volontairement imprécis, usage commercial interdit sans leur accord |
| Bruit des aéroports | DGAC |
| Sismicité, débroussaillement, forêts publiques, espaces naturels | IGN, ONF, INPN, Conservatoire du littoral |

## Carte des réseaux

`scripts/build-reseaux.mjs` lit chaque mois la BD TOPO de l'IGN et range dix fichiers dans `data/reseaux/` (2,4 Mo) : lignes électriques aériennes, voies ferrées en service, voies navigables, remontées mécaniques, postes, centrales, éoliennes, stations d'épuration, aéroports, et barrages qui ont un nom ou mesurent au moins 200 m. Les tracés sont simplifiés à une vingtaine de mètres. L'IGN ne dit pas quelles centrales sont nucléaires : celles en service viennent de la liste des installations nucléaires de Géorisques. Les canalisations restent lues en direct. Un réseau qui perd un tiers de ses objets garde sa version en ligne.

## Le passé

| Donnée | Source |
| --- | --- |
| Photos aériennes de 1950 à aujourd'hui, en huit époques | IGN, BD ORTHO et BD ORTHO historique. 1965-1980 est incomplet, 1980-1995 très partiel |
| Carte de 1950, carte d'état-major (1820-1866) | IGN |
| Carte de Cassini (XVIIIᵉ siècle) | BnF et IGN |
| Habitants de chaque commune depuis 1876 | [INSEE, historique des populations communales](https://www.insee.fr/fr/statistiques/3698339), dans les limites actuelles des communes ; Mayotte n'y est pas |

Les images sont lues en direct chez l'IGN : rien n'est copié. `scripts/build-population.mjs` range les recensements dans `data/population/`, un fichier par département (4 Mo) : tous jusqu'en 1999, puis un sur cinq. L'indicateur « Habitants depuis 1968 » en vient aussi.

## Le soleil et les trajets

| Donnée | Source |
| --- | --- |
| Contour, hauteur et altitude des bâtiments | IGN, BD TOPO, lue en direct |
| Relief jusqu'à 29 km | IGN, RGE ALTI, 865 altitudes par endroit |
| Zones de trajet en voiture ou à pied | IGN, service d'itinéraires de la Géoplateforme, sur la BD TOPO ; sans les bouchons |
| Horaires des transports d'Île-de-France | [Île-de-France Mobilités](https://transport.data.gouv.fr/datasets/reseau-urbain-et-interurbain-dile-de-france-mobilites), [licence Mobilités](https://data.grandlyon.com/portail/fr/assets/licences/Licence_mobilit%C3%A9s_V_02_2021.pdf), chaque mois. Le fichier `data/transports/idf.json` suit la même licence |
| Horaires des transports de quinze autres régions | Voir la liste ci-dessous ; TER : [SNCF](https://transport.data.gouv.fr/datasets/horaires-sncf). Licence ODbL ou Licence Ouverte, écrite dans chaque fichier `data/transports/` ; chaque mois |

`scripts/build-transports.mjs` ne garde que les passages de 6 h 55 à 9 h d'un mardi ou d'un jeudi ordinaire, celui des quatre semaines à venir où circulent le plus de trajets, et regroupe les trajets identiques : 2,4 Mo pour l'Île-de-France, moins de 1 Mo pour chaque autre région. Les cars réservés aux élèves, le covoiturage, les TGV et les passages à réserver sont laissés de côté. Les régions et leurs réseaux sont dans `scripts/regions-transports.mjs`. Si une source indispensable tombe en panne, la région garde ses horaires précédents ; un petit réseau qui ne répond pas est laissé de côté, et le journal de la publication le dit.

- [Auvergne-Rhône-Alpes](https://transport.data.gouv.fr/datasets/agregat-oura) : Oùra, Grenoble, Saint-Étienne, Clermont-Ferrand, Valence, Annecy, Voiron, Grésivaudan ; TER
- [Bourgogne-Franche-Comté](https://transport.data.gouv.fr/datasets/reseau-de-transport-interurbain-mobigo-en-bourgogne-franche-comte) : Dijon, Besançon, Mobigo, Belfort, Montbéliard, Mâcon, Chalon-sur-Saône, Nevers, Le Creusot, Vesoul, Sens, Beaune, Lons-le-Saunier, Autun ; TER
- [Bretagne](https://transport.data.gouv.fr/datasets/base-de-donnees-multimodale-transports-publics-en-bretagne-korrigo-gtfs) : Korrigo
- [Centre-Val de Loire](https://transport.data.gouv.fr/datasets/arrets-itineraires-et-horaires-theoriques-des-reseaux-de-transport-des-membres-de-jvmalin) : JVMalin ; TER
- [Grand Est](https://transport.data.gouv.fr/datasets/agregat-des-reseaux-urbains-et-interurbains-en-region-grand-est) : Fluo
- [Hauts-de-France](https://transport.data.gouv.fr/datasets/ilevia-localisation-des-arrets-bus-metro-et-tram-gtfs) : Lille, Lens, Béthune et Douai, Amiens, Valenciennes, Dunkerque, Calais, Boulogne-sur-Mer, Douai, Arras, Cambrai, Saint-Quentin, Soissons, Laon, Saint-Omer, Montreuil, Abbeville, Beauvais, Autour de Beauvais, Compiègne, Autour de Compiègne, Creil, Chantilly, Clermont-de-l’Oise, Crépy-en-Valois, Château-Thierry ; TER
- [Normandie](https://transport.data.gouv.fr/datasets/base-de-donnees-multimodale-des-reseaux-de-transport-public-normands) : Atoumod
- [Nouvelle-Aquitaine](https://transport.data.gouv.fr/datasets/arrets-horaires-et-parcours-theoriques-des-reseaux-nva-mobilite-agreges-1) : Modalis ; TER
- [Occitanie](https://transport.data.gouv.fr/datasets/reseau-lio-occitanie) : liO, Toulouse, Montpellier, Nîmes, Perpignan, Béziers, Narbonne, Carcassonne, Albi, Montauban, Castres, Tarbes et Lourdes, Alès, Rodez, Cahors, Foix, Gaillac, Agde, Millau, Pays de l’Or ; TER
- [Pays de la Loire](https://transport.data.gouv.fr/datasets/arrets-horaires-et-circuits-des-lignes-de-transports-en-commun-en-pays-de-la-loire-gtfs-destineo-reseaux-aom-aleop-1) : Destineo
- [Provence-Alpes-Côte d’Azur](https://transport.data.gouv.fr/datasets/reseaux-de-transports-en-commun-de-la-metropole-daix-marseille-provence-et-des-bouches-du-rhone) : Aix-Marseille, Nice, Toulon, Cars Zou express, Cars Zou, Trains Marseille - Nice, Trains Zou, Avignon, Cannes, Antibes, Menton, Fréjus et Saint-Raphaël, Draguignan, Brignoles, Bandol, Arles, Manosque, Digne, Gap, Briançon, Cavaillon, Carpentras, Orange ; TER
- [Guadeloupe](https://transport.data.gouv.fr/datasets/syndicat-mixte-des-transports-du-petit-cul-de-sac-marin) : Karu'lis, Kar'Îles, Nord Grande-Terre, Kar'Îles, Côte sous le Vent, Trans Sud
- [Martinique](https://transport.data.gouv.fr/datasets/gtfs-urbain-de-la-zone-centre) : Centre, Sud, Nord, Navettes maritimes
- [Guyane](https://transport.data.gouv.fr/datasets/agence-agglobus) : Agglobus, Agglobus, lignes 7 et 8
- [La Réunion](https://transport.data.gouv.fr/datasets/reseau-karouest) : Car Jaune, Citalis, Kar'Ouest, Alternéo, CarSud, Estival, Téléphérique Papang

Au 30 décembre 2026, les serveurs des cars Mobigo et des bus d'Antibes refusent la connexion, et les horaires publiés pour Abbeville et Manosque sont périmés : ces réseaux manquent. Ils reviendront d'eux-mêmes dès que leurs fichiers seront lisibles.

Le Rhône manque : le Grand Lyon ne donne les horaires de ses métros, trams et bus qu'aux titulaires d'un compte. En Corse, les horaires publiés sont périmés ou retirés. Dans les Hauts-de-France, les cars des départements sont publiés sans licence et ne sont pas repris. À Mayotte, des horaires existent, mais pas les prix : l'administration fiscale n'y publie pas les ventes.

## Ce qui manque, et pourquoi

- **Géorisques** : le service revient de maintenance. Le rapport à l'adresse échoue encore par moments ; le site réessaie, puis donne les risques recensés dans la commune.
- **Inondations** : les zones de Vigicrues ne couvrent que certains cours d'eau surveillés. Hors zone ne veut pas dire sans risque.
- **Permis de construire** : le registre ne reprend que les projets créant un logement ou un local, les lotissements et les démolitions. Le nom des demandeurs n'est jamais demandé.
- **Recul du trait de côte** : la liste des communes concernées est officielle, mais les zones menacées sont cartographiées commune par commune, sans fichier national.
- **Qualité de l'air** : une moyenne par commune, loin des routes. L'air au bord d'un axe passant est plus chargé.
- **Plafonnement des loyers** : aucun fichier national officiel. Le site dit seulement où il s'applique et renvoie à la page officielle pour les montants.
- **Alsace, Moselle et Mayotte** : DVF ne couvre pas ces territoires. Leurs 1 622 communes ont une page sans prix (`scripts/sans-prix.mjs`) ; leurs noms et leur position viennent de l'[API Découpage administratif](https://geo.api.gouv.fr).
- **Outre-mer** : pas de diagnostics énergétiques. Pas de niveau de vie par carreau en Guadeloupe, en Guyane et à Mayotte, ni de commerces et services à Mayotte. `js/couverture.js` fait dire « non publié ici » à la fiche, plutôt que « aucun ».
- **Demandeurs d'emploi, bruit des routes, taux légal de logements sociaux (SRU), taux des frais de notaire** : aucun fichier national officiel directement exploitable n'a été trouvé.
- **Ventes d'avant 2021** : retirées des fichiers publics. Le Cerema (DVF+) les diffuse par un service de partage qui ne permet pas une mise à jour automatique.
- **Base nationale des bâtiments** (CSTB) : 40 Go. L'essentiel vient de la BD TOPO.
- **Îlots de chaleur** (Cerema) : un fichier par agglomération, 93 grands territoires seulement.
- **Lignes électriques enterrées, compteurs, conduites de quartier** : pas de fichier national ouvert et homogène. Seules les lignes aériennes et les grandes canalisations sont montrées.
- **Fréquence des bus et des trains** : les horaires nationaux sont trop lourds pour ce site.
- **Couverture mobile** : les cartes de l'Arcep sont trop lourdes ; la distance aux antennes les remplace.
