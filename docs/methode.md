# Méthode

## Prix au m²

DVF contient une ligne par local et par nature de culture, avec le prix total répété à chaque ligne. `js/core.js` reconstitue une vente par mutation, compte son prix une seule fois et dédoublonne les surfaces.

Le prix au m² n'existe que pour les ventes d'un seul type de bien. Les médianes écartent :

- les ventes groupées ;
- les natures autres que la vente ;
- les prix inférieurs à 1 000 € ;
- les prix au m² hors bornes.

Ces ventes restent visibles, en gris.

Pour une vente sur plan, la source ne donne souvent ni le type ni la surface du bien : elle est rangée dans « Autres », sans prix au m². Les terrains réunissent toutes les natures, à bâtir comme agricoles.

## Évolution des prix

L'évolution compare les ventes des deux dernières années publiées à celles des deux années précédentes. Une comparaison sur un an serait trompeuse : même parmi les communes assez fournies, neuf variations sur dix y tiennent dans la marge du hasard.

- **À type de bien égal** : les maisons sont comparées aux maisons, les appartements aux appartements, puis les écarts sont pondérés par les ventes.
- **Neutre** : l'écart entre les deux médianes ne dépasse pas ce que le hasard explique (seuil de 95 %).
- **Sans couleur** : moins de dix ventes par période, ou une marge trop grande (erreur type supérieure à 5 %). Environ 2 500 communes ont une évolution, où vivent 63 % des habitants.

Le calcul ne corrige pas les autres différences entre les biens vendus : état, quartier, surface.

## Estimation

1. On retient les ventes du même type, de surface voisine, dans un rayon qui s'élargit quand elles sont rares (4 km au plus).
2. Chacune est ramenée à la surface, au terrain et à la date du bien, d'après ce que montrent les ventes du quartier.
3. Le prix est la valeur centrale. Les ventes les plus proches et les plus ressemblantes comptent davantage, celles du même immeuble plus encore ; les prix très à part comptent peu.
4. La fourchette s'élargit quand les prix voisins sont dispersés ou peu nombreux.

Mesure sur 3 205 ventes de 2025 dans 24 communes, de Paris à la Lozère, estimées avec les seules ventes antérieures. Ces communes n'ont pas servi à régler le calcul.

| | Ventes | Écart médian avec le prix réel | Prix réel dans la fourchette |
|---|---|---|---|
| Toutes | 3 205 | 14,0 % | 80 % |
| Maisons | 1 525 | 17,4 % | 79 % |
| Appartements | 1 680 | 11,9 % | 81 % |
| Fiabilité « bonne » | 124 | 7,4 % | 87 % |
| Fiabilité « moyenne » | 1 705 | 12,6 % | 78 % |
| Fiabilité « faible » | 1 376 | 17,8 % | 82 % |

L'ancien calcul donnait 15,4 % d'écart et 73 % dans la fourchette, qui était un peu plus étroite. `npm run mesure` refait la mesure.

**Classe énergie.** Pour une maison, la classe indiquée déplace l'estimation : + 7 % en A, + 5 % en B, + 4 % en C, rien en D, − 4 % en E, − 8 % en F et G. Ces effets viennent de ventes rapprochées des diagnostics de l'ADEME (même type, à moins de 35 m, surface à 5 % près) dans 16 communes. Dans 25 autres communes, sur 1 449 maisons, l'écart médian passe de 14,2 à 13,3 %. Pour 2 565 appartements, le gain (12,1 à 11,9 %) est trop faible pour être sûr : la classe n'est pas demandée. L'époque de construction et l'étage n'apportent rien de mesurable.

**Résumé d'une parcelle.** « À vérifier » et « points forts » suivent des règles fixes, écrites dans `js/points.js` : par exemple une zone inondable, un risque d'un niveau au moins moyen, 35 % de logements F ou G dans un rayon de 300 m, dix accidents avec blessé ou un accident mortel à moins de 200 m, une école à moins de 800 m. Les niveaux faibles et le radon modéré, très courants, restent dans leur rubrique. Le niveau de vie, les quartiers prioritaires et l'indice social des écoles n'y entrent pas : ils décrivent des habitants, pas un logement. Une source muette est signalée ; un point absent ne prouve rien.

**Explorer.** La surface est le budget divisé par le prix médian au m² du département, sur toute la période, hors frais ; il faut 100 ventes du type choisi. Les classements portent sur les communes d'au moins 100 ventes sur la période ; une hausse ou une baisse n'y figure que si l'écart dépasse le hasard (voir l'évolution des prix). Les traits d'une ville tirée au hasard sont ceux où elle s'écarte le plus des autres communes de son département. La pauvreté, le chômage, les logements sociaux et la sécurité en sont exclus.

**Prix demandé.** Le prix, travaux compris, est comparé à la fourchette et aux ventes semblables ramenées au bien. En deçà de l'écart habituel du calcul, le site dit « dans les prix voisins » : il ne sait pas faire mieux. Il n'enregistre ni n'envoie ce prix.

L'état du bien, l'étage et les travaux ne figurent pas dans DVF : c'est une indication, pas une expertise. Un bien à rénover se vend en général moins cher que ses voisins.

## Indicateurs communaux

- **Moyenne départementale** : moyenne des communes, pondérée par leur population.
- **Colonne France** : valeur de la commune où vit le Français médian.
- **Rendement locatif brut** : loyer annuel des appartements, charges comprises, rapporté au prix médian. Il ignore charges, travaux, impôts et vacance.
- **Passoires énergétiques** : part des F et G parmi les diagnostics réalisés depuis juillet 2021, et non dans tout le parc.
- **Paris, Lyon, Marseille** : un arrondissement reprend la valeur de la ville quand la sienne n'est pas publiée.

## Coût par mois, louer ou acheter, prêt à taux zéro

Calculs : `js/cout.js`, testés.

- **Énergie** : dépense moyenne par m² des diagnostics de l'ADEME de la commune, pour le type et la classe choisis, multipliée par la surface. Rien sous 10 diagnostics.
- **Trains et réseaux** : distance en ligne droite entre l'adresse et la voie ferrée en service, le poste électrique ou la station d'épuration. Les voies de garage, les lignes fermées et les vélos-rails ne comptent pas. Le résumé signale un train à moins de 300 m à l'air libre, un poste à moins de 100 m, une station d'épuration à moins de 500 m. Ces seuils sont des repères, pas des normes. Pour une canalisation, le tracé public est trop imprécis pour donner une distance : la fiche dit seulement si l'adresse est dans sa bande de passage.
- **Louer ou acheter** : le locataire place l'apport et, chaque mois, ce qu'il dépense en moins que l'acheteur ; on compare cette épargne à la valeur du logement moins le prêt restant. Le site donne l'année à partir de laquelle acheter l'emporte, et le reste, pour trois évolutions des prix (− 1 %, 0 et + 2 % par an) : il ne prédit pas. Par défaut : loyers et dépenses + 1 % par an, épargne à 2 %, entretien de 0,5 % du prix par an. Tout se change. Les frais de revente ne sont pas comptés.
- **Revendre plus tard** : prix de vente, moins les frais de vente (5 % par défaut), le capital encore dû, l'indemnité maximale de remboursement anticipé (3 % du capital dû ou six mois d'intérêts) et, hors résidence principale, l'impôt sur la plus-value : 19 % et 17,2 %, abattements par année de détention à partir de la sixième, forfaits de 7,5 % pour les frais d'achat et de 15 % pour les travaux après cinq ans, surtaxe au-delà de 50 000 € (articles 150 VB, 150 VC, 200 B et 1609 nonies G du Code général des impôts, règles de 2026). La réintégration des amortissements en meublé n'est pas calculée. « Prix qui rend l'apport » : prix de vente à partir duquel il reste au moins l'apport.
- **Loyer** : loyer d'annonce moyen de la commune, charges comprises, au m². Un petit logement se loue plus cher au m², un grand moins cher.
- **Prêt à taux zéro** : zones, plafonds de revenus et parts de 2026. Le revenu retenu ne peut pas être inférieur au neuvième du prix, et ce prêt ne dépasse pas la moitié de la somme empruntée. C'est une indication, pas une décision.

## Trouver ma commune

Une commune convient si elle remplit tous les critères ; une valeur non publiée ne remplit jamais un critère. Le budget est comparé au prix médian : une surface possible n'est pas une annonce. La distance à la mer va du centre de la commune à celui de la plus proche commune du littoral : les estuaires en amont (Bordeaux, Rouen) ne comptent pas. Les seuils sont dans `js/criteres.js`. La sécurité, les revenus, le chômage ou les logements sociaux ne servent jamais à trier les communes.

## Pages par commune

Une commune a sa page à partir de 20 ventes de logements. Le prix en tête porte sur les douze derniers mois publiés, ou sur toute la période s'il y a moins de dix ventes sur un an.

Ces pages sont lues par les moteurs de recherche. Les conditions de réutilisation de DVF (article R112 A-3 du livre des procédures fiscales) interdisent d'y rendre les ventes indexables ou les personnes identifiables : les pages ne contiennent que des statistiques, chacune fondée sur au moins dix ventes, sans adresse ni parcelle.

## Population depuis 1876

Les recensements sont ceux de l'INSEE, ramenés aux limites actuelles de chaque commune : une fusion n'y fait pas de marche. La définition a changé avec le temps (population totale jusqu'en 1954, sans doubles comptes jusqu'en 1999, municipale depuis) ; les longues tendances restent comparables, pas les petits écarts. La courbe demande au moins huit recensements et vingt habitants à son plus haut. L'évolution depuis 1968 n'est pas calculée sous 50 habitants à cette date, et le classement de la page « Explorer » ne retient que les communes de plus de 2 000 habitants.

« Remonter le temps » montre, pour chaque époque, la population du recensement le plus proche, à dix ans près.

## Soleil et ombres

La position du soleil est calculée à partir de la date, de l'heure et du lieu, avec une précision d'environ un dixième de degré. Trois choses peuvent le cacher :

- **le relief** : l'altitude de 865 points (IGN, RGE ALTI), dans 36 directions et jusqu'à 29 km, donne la hauteur de l'horizon ;
- **les bâtiments** à moins de 450 m environ : contour et hauteur de la BD TOPO, avec l'altitude du sol. Sans hauteur connue, 4 m ;
- **la façade elle-même** : un mur ne voit que le soleil qui lui fait face.

Une journée est lue toutes les 10 minutes (20 pour la carte des heures de soleil). Une façade est vue du milieu de son plus long mur libre, à 1,5 m au-dessus du plancher de l'étage, avec 3 m par étage. Les arbres, les balcons, les toits en pente et les nuages ne sont pas comptés. Le dessin des ombres suppose un sol plat autour des bâtiments, contrairement au détail d'un endroit. La réfraction de l'air, ignorée, ajoute deux ou trois minutes de soleil au lever et au coucher.

## Vivre près du travail

Les zones viennent du calcul d'itinéraires de l'IGN, vers le lieu de travail, à trois paliers : le tiers, les deux tiers et la totalité du temps demandé. Une commune est à portée quand son centre est dans la zone. Avec deux lieux de travail, elle doit l'être des deux. Les bouchons ne sont pas pris en compte.

En transports en commun, le calcul se fait sur l'appareil, à partir des horaires du matin d'un jour ordinaire. Il part de l'arrivée, entre 8 h 30 et 9 h, et remonte le temps jusqu'à l'heure la plus tardive à laquelle on peut quitter chaque arrêt. Le trajet retenu est le plus court de cette demi-heure. Il compte la marche (4,5 km/h avec les détours, 25 minutes au plus depuis le domicile, 15 jusqu'au travail), trois minutes d'avance avant chaque montée et les correspondances entre arrêts distants de 450 m au plus. Il ne compte ni les retards, ni la foule, ni le retour du soir. Le départ est la mairie de la commune ou le milieu de ses ventes, selon ce qui donne le trajet le plus court. Le jour ordinaire est pris dans les quatre semaines à venir ou, si elles tombent pendant des vacances scolaires ou après la fin du fichier, dans les huit dernières. Les TGV et les passages à réserver ne sont pas proposés. La région est celle du lieu de travail : un trajet qui en sort n'est compté que si les horaires de cette région vont jusque-là.
