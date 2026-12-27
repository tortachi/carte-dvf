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

## Estimation

L'estimation retient des ventes comparables proches, puis donne une médiane et une fourchette.

Test sur 883 ventes de 2025 (Bordeaux, Nice, Brest, Soulac-sur-Mer), estimées avec les seules ventes antérieures : l'erreur médiane va de 14 à 22 % selon la ville et le type de bien, et 66 à 82 % des prix réels tombent dans la fourchette.

L'état du bien, l'étage et les travaux ne figurent pas dans DVF : c'est une indication, pas une expertise.

## Indicateurs communaux

- **Moyenne départementale** : moyenne des communes, pondérée par leur population.
- **Colonne France** : valeur de la commune où vit le Français médian.
- **Rendement locatif brut** : loyer annuel des appartements, charges comprises, rapporté au prix médian. Il ignore charges, travaux, impôts et vacance.
- **Passoires énergétiques** : part des F et G parmi les diagnostics réalisés depuis juillet 2021, et non dans tout le parc.
- **Paris, Lyon, Marseille** : un arrondissement reprend la valeur de la ville quand la sienne n'est pas publiée.

## Pages par commune

Une commune a sa page à partir de 20 ventes de logements. Le prix en tête porte sur les douze derniers mois publiés, ou sur toute la période s'il y a moins de dix ventes sur un an.

Ces pages sont lues par les moteurs de recherche. Les conditions de réutilisation de DVF (article R112 A-3 du livre des procédures fiscales) interdisent d'y rendre les ventes indexables ou les personnes identifiables : les pages ne contiennent que des statistiques, chacune fondée sur au moins dix ventes, sans adresse ni parcelle.
