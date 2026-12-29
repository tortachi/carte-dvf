# DESIGN.md : Au m²

Système de design relevé dans `style.css` (carte) et `pages.css` (pages par commune).

## Ambiance
Encre et lavis carmin, les couleurs des plans cadastraux aquarellés. Sobre : les chiffres et la carte d'abord.

## Couleurs
Thème sombre via `data-theme=dark`.

| Variable | Clair / sombre | Rôle |
|---|---|---|
| `--ink` | `#1b2340` / `#edf0f8` | Texte, bouton principal |
| `--ink-2` | `#535c78` / `#a9b2cc` | Texte secondaire |
| `--line` | `#d8dce6` / `#333d5c` | Traits |
| `--paper` | `#fff` / `#161d33` | Panneau |
| `--wash` | `#eef1f6` / `#222b47` | Fond, survol |
| `--focus` | `#1d5fd1` / `#8db7ff` | Focus |
| `--bad` | `#a4262c` / `#ff9c9c` | Alerte |

Échelles de données : `--r0` à `--r4` (carmin), `--b0` à `--b4` (bleu-vert), `--e0` à `--e4` (divergente). Les réserver aux cartes et graphiques. `pages.css` a sa propre échelle `--s0` à `--s4`.

## Typographie
Bricolage (locale), 15px / 1.45 sur la carte, 16px / 1.5 sur les pages. Titres étroits (`font-stretch` 75 à 88 %). Prix en très grand (`.hero`).

## Composants
- `.btn` : contour `--ink`, rayon 5px ; `.btn.main` : fond `--ink`, texte `--paper`.
- Types de bien : capsules ; choix actif inversé.
- Onglets : soulignement de 3px `--r2`.
- Champs : bordure `--ink-2`, rayon 5px.

## Mise en page
Panneau de 400px à gauche et carte à droite ; sur mobile, tiroir avec poignée. Pages par commune : colonne de 760px.

## Règles
- Cibles d'environ 44px au doigt (`@media (pointer: coarse)`).
- Conserver le focus visible et `prefers-reduced-motion`.
- Pas de nouvelle dépendance ni de compilation.
- L'impression du rapport reste en clair.
