#!/bin/bash
# Réunit dans un dossier tout ce qui se publie. Usage : scripts/assembler.sh <dossier à créer> <version>
set -e
mkdir "$1"
cp -r index.html sw.js manifest.webmanifest icons sitemap.xml apercu.jpg style.css pages.css js vendor fonts fond data prix nouveautes mentions acheter comparer explorer trouver reseaux autrefois soleil travail deviner partage 404.html "$1/"
node scripts/version.mjs "$1" "$2"
