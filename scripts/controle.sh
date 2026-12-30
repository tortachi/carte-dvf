#!/bin/bash
# Refuse un site incomplet : mieux vaut garder l'ancien que publier des données manquantes.
au_moins() { n=$(find "$2" -type f | wc -l); echo "$2 : $n fichiers"; [ "$n" -ge "$1" ] || { echo "::error::$2 est incomplet"; exit 1; }; }
au_moins 30000 data/ventes
au_moins 1500 data/index
au_moins 1500 data/equip
au_moins 15000 data/copro
au_moins 1500 data/mobile
au_moins 1500 data/accidents
au_moins 1300 data/lieux
au_moins 3000 data/velo
au_moins 120 data/indicateurs
au_moins 300 data/qpv
au_moins 18000 prix
for f in data/stats.json data/stats-com.json data/evolution.json data/communes.json data/qpv.json data/irve.json data/zfe.json data/zfe-cadres.json data/aoc.json data/indicateurs/resume.json data/departements.json sitemap.xml; do
  test -s "$f" || { echo "::error::$f manque"; exit 1; }
done
# Ces deux-là ont un repli : on prévient, sans bloquer.
for f in electricite trains postes centrales eoliennes epuration navigation barrages remontees aeroports; do [ -s "data/reseaux/$f.json" ] || echo "::warning::Carte des réseaux : $f.json absent"; done
[ -s data/risques/33.json ] || echo "::warning::Risques par commune absents : la carte interroge Géorisques en direct"
[ -s data/population/33.json ] || echo "::warning::Population depuis 1876 absente"
[ -s data/proprios/33/33063.json.gz ] || echo "::warning::Propriétaires des parcelles absents"
[ -s data/transports/regions.json ] || echo "::warning::Horaires des transports absents"
[ -s prix/pages-67.json ] || echo "::warning::Pages d'Alsace, de Moselle et de Mayotte absentes"
