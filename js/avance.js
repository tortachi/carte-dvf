// Fichiers de la fiche d'une parcelle, demandés tous ensemble : sinon le navigateur les découvre un niveau après l'autre.
/** Même liste que les imports de fiche.js, de proche en proche (vérifié par un test) ; les autres sont déjà dans la page. */
export const sheet = () =>
  Promise.all([
    import('./fiche.js'),
    import('./points.js'),
    import('./logement.js'),
    import('./terrain.js'),
    import('./quotidien.js'),
    import('./proprietaire.js'),
    import('./risques.js'),
    import('./catnat.js'),
    import('./dangers.js'),
    import('./permis.js'),
    import('./immeuble.js'),
    import('./sitadel.js'),
    import('./ecoles.js'),
    import('./voisinage.js'),
    import('./lumiere.js'),
    import('./soleil.js'),
  ]).then(([fiche]) => fiche);
