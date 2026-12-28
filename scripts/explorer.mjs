// Pages « Explorer la France » et « Devinez le prix » : leur texte, la carte simplifiée des départements et la liste compacte des communes.
/** Contours en tracés SVG, au pixel près d'une carte de 600 de large. Projection simple, suffisante à l'échelle du pays. */
export function outline(geo, w = 600) {
  const flat = Math.cos((46.5 * Math.PI) / 180),
    west = -5.2,
    north = 51.15,
    k = w / ((9.65 - west) * flat),
    at = ([lon, lat]) => [Math.round((lon - west) * flat * k), Math.round((north - lat) * k)];
  const deps = {};
  for (const { properties: p, geometry: g } of geo.features) {
    if (p.code_insee.startsWith('97')) continue;
    const rings = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates)
      .map(([ring]) => ring.map(at).filter(([x, y], i, l) => !i || x !== l[i - 1][0] || y !== l[i - 1][1]))
      .filter((r) => r.length > 3);
    const main = rings.reduce((a, b) => (b.length > a.length ? b : a), []),
      mid = (i) => Math.round((Math.min(...main.map((q) => q[i])) + Math.max(...main.map((q) => q[i]))) / 2);
    // Points en écarts successifs : deux fois plus court.
    const d = rings
      .map(
        (r) =>
          `M${r[0].join(' ')}l${r
            .slice(1, -1)
            .map(([x, y], i) => `${x - r[i][0]} ${y - r[i][1]}`)
            .join(' ')}z`,
      ) // prettier-ignore
      .join('');
    deps[p.code_insee] = [p.nom_officiel, d, mid(0), mid(1)];
  }
  return { w, h: Math.ceil((north - 41.3) * k), from: [west, north], scale: [+(flat * k).toFixed(3), +k.toFixed(3)], deps };
}
/** Une ligne par commune d'au moins 100 ventes ; l'ordre des colonnes est décrit dans js/decouvrir.js. */
export const townRows = (list, depIndex, people) =>
  list
    .filter((c) => c.n >= 100)
    .map((c) => [
      c.name,
      c.code,
      depIndex(c.dep),
      Math.round(c.recent ?? c.all),
      c.recent === null ? c.n : c.nRecent,
      c.evo?.net ? +(c.evo.change * 100).toFixed(1) : null,
      people(c.code),
      c.lon === null ? null : +c.lon.toFixed(3),
      c.lat === null ? null : +c.lat.toFixed(3),
    ]);
export const explorePage = (deps) => ({
  title: 'Explorer la France : villes, budget, classements | Au m²',
  description:
    'Une ville au hasard, la surface qu’un budget permet dans chaque département, et les communes où les prix montent ou baissent le plus.',
  path: 'explorer/index.html',
  depth: 1,
  crumbs: [['Explorer', null]],
  script: 'explorer.js',
  data: ['explorer/carte.json', 'data/stats.json', 'explorer/communes.json'],
  body: `<h1>Explorer la France</h1><p>Pour se promener dans les prix de l’immobilier, sans rien chercher de précis.</p><noscript><p>Cette page a besoin de JavaScript.</p></noscript>
<script type="application/json" id="deps">${JSON.stringify(deps).replace(/</g, '\\u003c')}</script>
<p><a class="btn" href="../deviner/">Jouer à « Devinez le prix »</a></p>
<h2>Une ville au hasard</h2><p>Une commune, son prix, et ce qui la distingue de ses voisines.</p><div id="hasard" class="actions"></div><div id="ville" role="status"></div>
<h2>Que peut-on acheter avec ce budget ?</h2><div id="budget-form" class="form"></div><div id="france"></div>
<h2>Classements</h2><div id="rang-form" class="form"></div><div id="classement"></div>`,
});
export const guessPage = (deps) => ({
  title: 'Devinez le prix au m² : le jeu des villes de France | Au m²',
  description: 'Cinq communes, quelques indices, un prix au m² à deviner d’après les ventes réelles. Sans compte ni publicité.',
  path: 'deviner/index.html',
  depth: 1,
  crumbs: [
    ['Explorer', 'explorer/index.html'],
    ['Devinez le prix', null],
  ],
  script: 'jeu.js',
  picture: 'partage/deviner.jpg',
  data: ['explorer/communes.json', 'explorer/carte.json'],
  body: `<h1>Devinez le prix</h1><p>Cinq communes, quelques indices : à combien s’y vend le mètre carré ?</p><noscript><p>Ce jeu a besoin de JavaScript.</p></noscript>
<script type="application/json" id="deps">${JSON.stringify(deps).replace(/</g, '\\u003c')}</script>
<div id="jeu"></div>`,
});
