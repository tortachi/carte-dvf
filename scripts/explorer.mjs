// Pages « Explorer la France », « Trouver ma commune » et « Devinez le prix » : leur texte, la carte simplifiée des départements et la liste compacte des communes.
import { COLUMNS } from '../js/criteres.js';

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
export const townRows = (list, depIndex, people, growth = () => null) =>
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
      growth(c.code),
    ]);
export const explorePage = (deps) => ({
  title: 'Explorer la France : villes, budget, classements | Au m²',
  description:
    'Une ville au hasard, la surface qu’un budget permet dans chaque département, et les communes où les prix ou la population montent ou baissent le plus.',
  path: 'explorer/index.html',
  depth: 1,
  crumbs: [['Explorer', null]],
  script: 'explorer.js',
  data: ['explorer/carte.json', 'data/stats.json', 'explorer/communes.json'],
  body: `<h1>Explorer la France</h1><p>Pour se promener dans les prix de l’immobilier, sans rien chercher de précis.</p><noscript><p>Cette page a besoin de JavaScript.</p></noscript>
<script type="application/json" id="deps">${JSON.stringify(deps).replace(/</g, '\\u003c')}</script>
<p class="actions"><a class="btn" href="../trouver/">Trouver ma commune</a><a class="btn" href="../deviner/">Jouer à « Devinez le prix »</a></p>
<h2>Une ville au hasard</h2><p>Une commune, son prix, et ce qui la distingue de ses voisines.</p><div id="hasard" class="actions"></div><div id="ville" role="status"></div>
<h2>Que peut-on acheter avec ce budget ?</h2><div id="budget-form" class="form"></div><div id="france"></div>
<h2>Classements</h2><div id="rang-form" class="form"></div><div id="classement"></div>`,
});
/** Critères des communes, colonne par colonne, dans l'ordre de « codes ». Aucun sans indicateurs. */
export function criteria(codes, indic) {
  const has = COLUMNS.filter((k) => indic?.has(k)),
    of = (v) => (typeof v === 'number' ? +v.toFixed(1) : v);
  return {
    // « montagne » n'est écrit que pour les communes classées : les autres ne le sont pas.
    cols: Object.fromEntries(has.map((k) => [k, codes.map((c) => of(indic.value(k, c)) ?? (k === 'mont' ? 0 : null))])),
    france: { pm25: has.includes('pm25') ? indic.france('pm25') : null },
  };
}
export const findPage = () => ({
  title: 'Trouver ma commune : budget, mer, école, médecins | Au m²',
  description: 'Donnez votre budget, cochez ce qui compte pour vous : la liste et la carte des communes de France qui conviennent.',
  path: 'trouver/index.html',
  depth: 1,
  crumbs: [['Trouver ma commune', null]],
  script: 'trouver.js',
  data: ['acheter/communes.json', 'trouver/criteres.json', 'explorer/carte.json'],
  body: `<h1>Trouver ma commune</h1><p>Donnez votre budget, cochez ce qui compte pour vous. <a href="../travail/">Partir plutôt de votre lieu de travail</a></p><noscript><p>Cette page a besoin de JavaScript.</p></noscript>
<div id="criteres" class="form"></div><fieldset id="cases" class="checks"></fieldset><p id="combien" class="verdict" role="status"></p><div id="trouvees"></div>
<p class="note">Prix : ventes réelles. Mer : distance entre le centre de la commune et celui de la plus proche commune du littoral, hors outre-mer. Inondations et sols : valeur de l’intercommunalité. Sources : DGFiP, INSEE, Arcep, DREES, Ineris, ministères de la Transition écologique et de l’Éducation nationale. La sécurité et la situation des habitants ne servent pas de critères : vous les trouverez sur la page de chaque commune.</p>`,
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
/** Page « Carte des réseaux », pour les curieux des trains, de l'électricité et du gaz. */
export const networkPage = () => ({
  title: 'Carte des réseaux de France : trains, électricité, gaz, canaux | Au m²',
  description:
    'Voies ferrées, lignes à haute tension, centrales, éoliennes, voies navigables, barrages, aéroports et canalisations de gaz de toute la France sur une seule carte.',
  path: 'reseaux/index.html',
  depth: 1,
  crumbs: [['Carte des réseaux', null]],
  script: 'carte-reseaux.js',
  styles: ['vendor/maplibre-gl.css'],
  body: `<h1>Carte des réseaux</h1><p>Trains, électricité, gaz, canaux, barrages : ce qui fait tourner le pays. Cochez, zoomez, touchez un objet pour savoir ce que c’est.</p><noscript><p>Cette page a besoin de JavaScript.</p></noscript>
<form id="aller" class="tools"><label>Aller à une commune ou une adresse<input id="lieu" type="search" autocomplete="off" enterkeyhint="search"></label><button class="btn">Aller</button></form>
<div class="reseaux"><div id="carte"></div><fieldset id="choix"><legend>Réseaux affichés</legend><div id="liste"></div></fieldset></div><p id="etat" role="status"></p>
<p class="note">Sources : BD TOPO de l’IGN, et Géorisques pour les canalisations et les centrales nucléaires. Les lignes électriques enterrées n’y sont pas. Le tracé des canalisations est volontairement imprécis : avant de creuser, il faut interroger <a href="https://www.reseaux-et-canalisations.ineris.fr/">le guichet national des réseaux</a>. Les barrages sont ceux qui ont un nom ou mesurent au moins 200 m. Les voies ferrées fermées ou en projet ne sont pas dessinées.</p>`,
});
/** Page « Remonter le temps » : le même endroit à deux époques. */
export const pastPage = () => ({
  title: 'Remonter le temps : votre rue en 1950 et aujourd’hui | Au m²',
  description:
    'Photos aériennes de toute la France depuis 1950, et cartes anciennes : comparez un lieu à deux époques en faisant glisser une barre.',
  path: 'autrefois/index.html',
  depth: 1,
  crumbs: [['Remonter le temps', null]],
  script: 'autrefois.js',
  styles: ['vendor/maplibre-gl.css'],
  body: `<h1>Remonter le temps</h1><p>Le même endroit, à deux époques. Faites glisser la barre, ou cherchez votre rue.</p><noscript><p>Cette page a besoin de JavaScript.</p></noscript>
<form id="aller" class="tools"><label>Aller à une commune ou une adresse<input id="lieu" type="search" autocomplete="off" enterkeyhint="search"></label><button class="btn">Aller</button></form>
<div class="temps"><div class="form"><label>À gauche<select id="e-avant"></select></label><label>À droite<select id="e-apres"></select></label></div>
<div id="vues"><div id="apres"></div><div id="avant"></div><div id="barre" role="slider" tabindex="0" aria-label="Limite entre les deux époques" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50"><span id="n-avant"></span><i></i><span id="n-apres"></span></div></div>
<p id="etat" role="status"></p>
<p class="actions"><button type="button" class="btn" id="defiler">Faire défiler les époques</button><label class="check"><input type="checkbox" id="noms" checked>Noms des lieux et des rues</label></p></div>
<h2>Des endroits méconnaissables</h2><ul id="lieux" class="near"></ul>
<p class="note">Photos aériennes et cartes de l’IGN, carte de Cassini de la BnF. Chaque époque réunit des photos prises sur plusieurs années. Celles de 1965 à 1995 ne couvrent pas toute la France. Les noms sont ceux d’aujourd’hui. Habitants : INSEE, recensement le plus proche, dans les limites actuelles de la commune.</p>`,
});
/** Page « Où tape le soleil ? » : ombres et heures de soleil, d'après les bâtiments et le relief. */
export const sunPage = () => ({
  title: 'Où tape le soleil ? Ombres et ensoleillement d’une adresse | Au m²',
  description:
    'Les ombres des bâtiments heure par heure, partout en France, et les heures de soleil de chaque façade, jardin ou terrasse, été comme hiver.',
  path: 'soleil/index.html',
  depth: 1,
  crumbs: [['Où tape le soleil ?', null]],
  script: 'ombres.js',
  styles: ['vendor/maplibre-gl.css'],
  body: `<h1>Où tape le soleil ?</h1><p>Les ombres heure par heure, et les heures de soleil d’un logement ou d’un jardin.</p><noscript><p>Cette page a besoin de JavaScript.</p></noscript>
<form id="aller" class="tools"><label>Aller à une commune ou une adresse<input id="lieu" type="search" autocomplete="off" enterkeyhint="search"></label><button class="btn">Aller</button></form>
<div class="reseaux soleil"><div><div id="carte"></div><p id="etat" role="status"></p></div>
<div><div class="modes" role="group" aria-label="Ce que montre la carte"><button type="button" id="m-heure" aria-pressed="true">À une heure</button><button type="button" id="m-jour" aria-pressed="false">Sur la journée</button></div>
<label class="champ">Jour<select id="j"></select></label>
<div id="a-heure"><label class="champ" for="t">Heure : <output id="heure" for="t"></output></label><input type="range" id="t" min="300" max="1320" step="10"><button type="button" class="btn" id="jouer">Faire passer la journée</button></div>
<ul id="cle" class="key" aria-label="Heures de soleil par jour" hidden></ul>
<button type="button" class="link" id="pente">Voir à plat</button>
<div id="ici"></div></div></div>
<p class="note">Calcul d’après la position du soleil, la hauteur des bâtiments (IGN, BD TOPO) et le relief jusqu’à 29 km (IGN, RGE ALTI). Les arbres et les nuages ne sont pas comptés. L’IGN mesure les bâtiments à un mètre près environ, et ignore les plus récents. Sur la carte, le sol est supposé plat ; le détail d’un endroit tient compte des différences d’altitude.</p>`,
});
/** Page « Vivre près du travail » : les communes à portée d'un ou deux lieux de travail. */
export const commutePage = () => ({
  title: 'Vivre près du travail : communes à 30 minutes, avec leurs prix | Au m²',
  description: 'Donnez une ou deux adresses de travail et un temps de trajet : la carte des communes à portée et leur prix au m².',
  path: 'travail/index.html',
  depth: 1,
  crumbs: [['Vivre près du travail', null]],
  script: 'travail.js',
  styles: ['vendor/maplibre-gl.css'],
  data: ['acheter/communes.json'],
  body: `<h1>Vivre près du travail</h1><p>Une ou deux adresses, un temps de trajet : les communes à portée et leurs prix.</p><noscript><p>Cette page a besoin de JavaScript.</p></noscript>
<form id="demande"><div id="travaux"></div><button class="btn main">Voir les communes</button></form>
<p id="etat" class="verdict" role="status"></p>
<div class="reseaux travail"><div><div id="carte"></div><p id="cle" class="prix-cle" hidden></p></div><div id="resultat"></div></div>
<p class="note">Trajets calculés par l’IGN sur les routes et chemins de la BD TOPO, sans les bouchons : aux heures de pointe, comptez plus. Transports en commun : les horaires d’un matin ordinaire, dans huit régions pour l’instant, sans les TGV ni les passages à réserver ; le métro et les bus de Lyon manquent. Contient des informations des <a href="https://transport.data.gouv.fr/datasets/reseau-urbain-et-interurbain-dile-de-france-mobilites">réseaux urbains et interurbains d’Île-de-France Mobilités</a>, mises à disposition aux conditions de la <a href="https://data.grandlyon.com/portail/fr/assets/licences/Licence_mobilit%C3%A9s_V_02_2021.pdf">« Licence Mobilités »</a>. Autres horaires : <a href="https://transport.data.gouv.fr/datasets/agregat-oura">Auvergne-Rhône-Alpes</a>, <a href="https://transport.data.gouv.fr/datasets/base-de-donnees-multimodale-transports-publics-en-bretagne-korrigo-gtfs">Bretagne</a>, <a href="https://transport.data.gouv.fr/datasets/arrets-itineraires-et-horaires-theoriques-des-reseaux-de-transport-des-membres-de-jvmalin">Centre-Val de Loire</a>, <a href="https://transport.data.gouv.fr/datasets/agregat-des-reseaux-urbains-et-interurbains-en-region-grand-est">Grand Est</a>, <a href="https://transport.data.gouv.fr/datasets/base-de-donnees-multimodale-des-reseaux-de-transport-public-normands">Normandie</a>, <a href="https://transport.data.gouv.fr/datasets/arrets-horaires-et-parcours-theoriques-des-reseaux-nva-mobilite-agreges-1">Nouvelle-Aquitaine</a>, <a href="https://transport.data.gouv.fr/datasets/arrets-horaires-et-circuits-des-lignes-de-transports-en-commun-en-pays-de-la-loire-gtfs-destineo-reseaux-aom-aleop-1">Pays de la Loire</a> et <a href="https://transport.data.gouv.fr/datasets/horaires-sncf">SNCF</a>, sous <a href="https://opendatacommons.org/licenses/odbl/1-0/">licence ODbL</a> ou <a href="https://www.etalab.gouv.fr/licence-ouverte-open-licence/">Licence Ouverte</a>. L’adresse que vous tapez est envoyée à l’IGN pour la situer, sans autre information ; elle reste ensuite dans l’adresse de cette page, que vous pouvez partager. Prix : DGFiP.</p>`,
});
