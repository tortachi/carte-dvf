// Noms simples des risques recensés par commune (base GASPAR) : la cinquantaine d'intitulés officiels tient en quelques familles.
const FAMILIES = [
  [/submersion/i, 'Submersion par la mer'],
  [/terrains miniers|minier|de mine|Effondrements (généralisés|localisés)|Affaissements progressifs|terrains de dépôts|^Tassements$|Glissements ou|Ecroulements|^Coulées$|^Pollution/, 'Anciennes mines'],
  [/Inondation|crue|ruissellement|nappes|lave torrentielle/i, 'Inondation'],
  [/^Tassements différentiels/, 'Sols argileux (fissures possibles)'],
  [/anthropique|cavités/, 'Cavités souterraines'],
  [/Recul du trait/, 'Recul de la côte'],
  [/^Mouvement de terrain|^Glissement de|^Eboulement|dunaire/, 'Mouvement de terrain'],
  [/^Séisme/, 'Séisme'],
  [/^Radon/, 'Radon (gaz du sous-sol)'],
  [/^Feu de/, 'Feu de forêt'],
  [/^Avalanche/, 'Avalanche'],
  [/^Eruption/, 'Volcan'],
  [/^Cyclone/, 'Cyclone'],
  [/atmosphère|^Tempête|^Neige|^Foudre|^Grêle/, 'Tempête, neige ou grêle'],
  [/^Rupture de barrage/, 'Rupture de barrage'],
  [/^Transport de/, 'Transport de produits dangereux'],
  [/^Risque industriel|^Effet /, 'Usine à risque'],
  [/^Nucléaire/, 'Site nucléaire'],
  [/^Engins de guerre/, 'Munitions des guerres passées'],
  [/^Autre risque/, null],
]; // prettier-ignore
/** Familles de risques d'une commune, sans doublon. */
export const dangers = (names) => [
  ...new Set(
    names
      .map((t) => {
        const f = FAMILIES.find(([re]) => re.test(t));
        return f ? f[1] : t;
      })
      .filter(Boolean),
  ),
];
const PLAIN = {
  'Chocs mécaniques liés à l\'action des vagues': 'Assaut des vagues',
  'Inondations remontée nappe': 'Inondations par remontée de nappe',
  'Effondrement ou affaisement': 'Effondrement ou affaissement',
  'Glissement et eboulement rocheux': 'Glissement et éboulement rocheux',
  'Eboulement ou chute de blocs': 'Éboulement ou chute de blocs',
  'Eruption volcanique': 'Éruption volcanique',
}; // prettier-ignore
/** Type de catastrophe naturelle, tel qu'on le dit. */
export const disasterName = (t) => PLAIN[t] ?? t;
/** Au milieu d'une phrase : sans majuscule. */
export const inSentence = (list) => list.map((t) => t[0].toLowerCase() + t.slice(1)).join(', ');
