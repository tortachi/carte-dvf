#!/bin/bash
# Fabrique le site sur un serveur à soi, puis le tient à jour. Voir docs/serveur.md.
# Le dossier public contient « courant », un lien vers la version servie : le site ne s'arrête jamais pendant une mise à jour.
# Usage : scripts/serveur.sh [--une-fois]
set -u
# Chaque cœur employé demande environ 1 Go de mémoire : COEURS limite leur nombre.
if [ -n "${COEURS:-}" ] && [ -z "${LIMITE:-}" ] && taskset -c "0-$((COEURS - 1))" true 2>/dev/null; then LIMITE=1 exec taskset -c "0-$((COEURS - 1))" "$0" "$@"; fi
cd "$(dirname "$0")/.."
PUBLIC=${PUBLIC:-/srv}; JOURS=${JOURS:-30}; export BASES=${BASES:-oui}
mkdir -p "$PUBLIC/etat" .etat

# Récolte faite mais pas encore publiée : on la reprend, même si le conteneur a été recréé.
if [ -d "$PUBLIC/reprise" ] && [ -z "$(ls .etat)" ]; then
  cp -rnp "$PUBLIC/reprise/data/." data/; cp -p "$PUBLIC/reprise/etat/." -r .etat/
fi

# Au premier démarrage, une page d'attente. Ensuite, on repart des données déjà servies.
if [ -e "$PUBLIC/courant/data" ]; then
  cp -rn "$PUBLIC/courant/data/." data/
  cp -rnp "$PUBLIC/etat/." .etat/
  mkdir -p nouveautes; cp -n "$PUBLIC/courant/nouveautes/pr.json" nouveautes/ 2>/dev/null
elif [ ! -e "$PUBLIC/courant" ]; then
  mkdir -p "$PUBLIC/attente"
  echo '<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="refresh" content="60"><title>Au m²</title><p style="font:18px system-ui;margin:40px">Votre carte se prépare. Comptez moins d’une heure la première fois.</p></html>' > "$PUBLIC/attente/index.html"
  ln -sfn attente "$PUBLIC/courant"
fi

fabriquer() {
  local liste='' h f v ancien code sortie=/tmp/recolte.txt
  h=$(node scripts/empreintes.mjs --copies) || return 1
  # Une famille est relue si son script a changé ou si sa copie a vieilli.
  while IFS='=' read -r f v; do
    if [ "$(cat ".etat/$f" 2>/dev/null)" != "$v" ] || [ -n "$(find ".etat/$f" -mtime "+$((JOURS - 1))")" ]; then liste+=" $f"; fi
  done <<< "$h"
  echo "Données à relire :${liste:- aucune}"
  if [ -n "$liste" ]; then
    # L'une après l'autre : toutes ensemble, elles demanderaient plus de 6 Go de mémoire.
    code=0
    for f in $liste; do
      : > "$sortie"
      GITHUB_OUTPUT=$sortie scripts/recolte.sh "$f" || code=1
      if grep -q "^$f=1$" "$sortie"; then grep "^$f=" <<< "$h" | cut -d= -f2 > ".etat/$f"; fi
    done
    rm -rf "$PUBLIC/reprise"; mkdir "$PUBLIC/reprise"
    cp -rp data "$PUBLIC/reprise/data"; cp -rp .etat "$PUBLIC/reprise/etat"
    [ $code -eq 0 ] || return 1
  fi
  rm -rf prix
  npm run -s pages && npm run -s infos && npm run -s nouveautes && bash scripts/controle.sh || return 1
  v=$(date +%Y%m%d%H%M%S)
  rm -rf "$PUBLIC"/version-*.partiel
  bash scripts/assembler.sh "$PUBLIC/version-$v.partiel" "$v" || return 1
  mv "$PUBLIC/version-$v.partiel" "$PUBLIC/version-$v"
  ancien=$(readlink "$PUBLIC/courant")
  ln -sfn "version-$v" "$PUBLIC/suivant" && mv -T "$PUBLIC/suivant" "$PUBLIC/courant" || return 1
  cp -p .etat/* "$PUBLIC/etat/"; rm -rf "$PUBLIC/reprise"
  # Seules la version servie et la précédente restent.
  for f in "$PUBLIC"/version-* "$PUBLIC/attente"; do
    case "${f##*/}" in "version-$v" | "$ancien") ;; *) rm -rf "$f" ;; esac
  done
  echo "Site à jour : version $v"
}

# Bases lues par le service (serveur/api.mjs), faites une fois le site ouvert. En attendant, il interroge les services en direct.
bases() {
  local b f code=0
  [ "$BASES" = oui ] || return 0
  mkdir -p "$PUBLIC/bases"
  for b in adresses dpe; do
    f=$PUBLIC/bases/$b.sqlite
    if [ -e "$f" ] && [ -z "$(find "$f" -mtime "+$((JOURS - 1))")" ]; then continue; fi
    echo "Base « $b » : lecture"
    npm run -s "base:$b" -- "$f" || { echo "Base « $b » non actualisée"; code=1; }
  done
  return $code
}

while :; do
  if fabriquer; then pause=$((JOURS * 86400)); else pause=21600; echo "Mise à jour manquée : le site garde sa version précédente. Nouvel essai dans 6 heures."; fi
  site=$pause
  bases || pause=21600
  [ "${1:-}" != --une-fois ] || exit $((site == 21600))
  # Attendre sans bloquer l'arrêt du conteneur.
  sleep "$pause" & wait $!
done
