// Là où une source publique s'arrête : « non publié ici » n'est pas « aucun ».
import { inPolygon } from './core.js';

const LIMITS = {
  ventes: [
    /^(57|67|68|976)/,
    'L’État ne publie pas les ventes du Bas-Rhin, du Haut-Rhin, de la Moselle et de Mayotte. Le site ne peut donc pas y donner de prix.',
  ],
  dpe: [/^97/, 'Les diagnostics énergétiques d’outre-mer ne sont pas dans la base nationale.'],
  revenus: [/^97[136]/, 'L’INSEE ne publie pas ce détail par quartier dans ce territoire.'],
};
/** Phrase à montrer quand la source ne couvre pas ce lieu ; null si elle le couvre. « code » : commune, département ou parcelle. */
export const uncovered = (source, code) => (LIMITS[source][0].test(code ?? '') ? LIMITS[source][1] : null);

/** Département qui contient un point, parmi ceux dont les ventes ne sont pas publiées. */
export function unsoldAt([lon, lat], features) {
  const inside = (rings) => inPolygon(lon, lat, rings[0]);
  return (
    features.find(
      ({ properties: p, geometry: g }) =>
        uncovered('ventes', p.code_insee) && (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).some(inside),
    )?.properties.code_insee ?? null
  );
}
