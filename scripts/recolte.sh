#!/bin/bash
# Lance en même temps la fabrication des familles de données demandées, puis montre leurs journaux l'un après l'autre.
# Usage : scripts/recolte.sh ventes communes …   Chaque famille complète est notée dans $GITHUB_OUTPUT.
set -u
declare -A TACHE=([ventes]=data [communes]=data:communes [immeubles]=data:immeubles [autour]=data:autour [proprios]=data:proprietaires [equip]=data:equipements [loyers]=data:loyers [risques]=data:risques
  [argile]=data:argile [reseaux]=data:reseaux [population]=data:population [transports]=data:transports [ecoles]=data:ecoles [permis]=data:permis)
declare -A PID
dir=$(mktemp -d); ko=; alertes=; out=${GITHUB_OUTPUT:-/dev/null}
for f in "$@"; do
  { SECONDS=0; npm run -s "${TACHE[$f]}"; c=$?; echo "$f : ${SECONDS} s"; exit $c; } > "$dir/$f.log" 2>&1 &
  PID[$f]=$!
done
for f in "$@"; do
  wait "${PID[$f]}"; c=$?
  cat "$dir/$f.log"
  a=$(grep '^::warning::' "$dir/$f.log" | sed 's/^::warning:://' || true)
  # Les commerces en panne n'arrêtent pas la publication : les carreaux déjà en ligne sont repris.
  if [ $c -ne 0 ]; then
    case "$f" in
      equip) a='Commerces et services non actualisés' ;;
      # La carte interroge alors Géorisques en direct, ou lit la copie du mois précédent.
      risques) a='Risques par commune non actualisés' ;;
      # Sans elle, les pages des communes perdent leur courbe, rien d'autre.
      population) a='Population depuis 1876 non actualisée' ;;
      # « Vivre près du travail » garde la voiture et la marche.
      transports) a='Horaires des transports non actualisés' ;;
      # La rubrique « Propriétaire » le dit, le reste de la fiche ne change pas.
      proprios) a='Propriétaires non actualisés' ;;
      # Copie locale manquée : la précédente reste, ou le site interroge le service en direct.
      argile | ecoles | permis) a="Copie « $f » non actualisée" ;;
      *) a= ;;
    esac
    if [ -n "$a" ]; then echo "::warning::$a"; else echo "::error::$f : fabrication interrompue"; ko=1; fi
  fi
  if [ $c -eq 0 ] && [ -z "$a" ]; then echo "$f=1" >> "$out"; fi
  [ -z "$a" ] || alertes+="$a"$'\n'
done
{ echo 'alertes<<FIN_ALERTES'; printf '%s' "$alertes"; echo FIN_ALERTES; } >> "$out"
rm -r "$dir"
[ -z "$ko" ]
