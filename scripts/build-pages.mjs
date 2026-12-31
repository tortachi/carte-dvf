// Fabrique une page par commune, par département, un sommaire et le plan du site :
//   prix/index.html, prix/{département}/index.html, prix/{département}/{commune}-{code}.html, sitemap.xml
// Usage : node scripts/build-pages.mjs [33 75 …]   (après build-data et build-communes)
//
// Ces pages sont lues par les moteurs de recherche. L'article R112 A-3 du livre des procédures
// fiscales interdit d'y rendre les ventes identifiables ou indexables : on n'y écrit jamais de vente,
// d'adresse ni de parcelle, et aucun chiffre de prix fondé sur moins de MIN ventes.
import { FOLDS } from '../js/atelier.js';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { unpackSales, usable, median, evolution, lastMonth, distance, tileOf } from '../js/core.js';
import { Indicators } from '../js/indicators.js';
import { sources } from './empreintes.mjs';
import { slices } from './tranches.mjs';
import { commutePage, criteria, explorePage, findPage, networkPage, pastPage, sunPage, guessPage, outline, townRows } from './explorer.mjs';
import { cell, esc, networksLink, table } from './html.mjs';
import { departmentBody } from './departement.mjs';
import { pastSection, since68, withColumn } from './histoire.mjs';
import { risksSection } from './risques.mjs';
import { around, UNSOLD, unsoldBody, unsoldDepartment, unsoldPictures, unsoldTowns } from './sans-prix.mjs';
import { byYear, standing } from './situer.mjs';
import { livingSection } from './vivre.mjs';
import { isMainThread, serve, team } from './equipe.mjs';
import { n0, eur, eurm2, m2, pct, plural } from '../js/ui.js';
import { PAGE_MIN, slug, depOf, pagePath } from '../js/pages.js';

export const MIN = 10;
/** Adresse du site, avec sa barre finale ; une copie privée donne la sienne. */
export const SITE = (process.env.SITE_URL || 'https://tortachi.github.io/carte-dvf/').replace(/\/*$/, '/');
export const REPORT = 'https://github.com/tortachi/carte-dvf/issues/new/choose';
/** « à Bordeaux », « au Havre », « aux Sables-d'Olonne ». */
export const at = (name) => (/^Le /.test(name) ? `au ${name.slice(3)}` : /^Les /.test(name) ? `aux ${name.slice(4)}` : `à ${name}`);
const nice = (name) => name.replace(/ Arrondissement$/, ' arrondissement');
const med = (list, f) => (list.length >= MIN ? median(list.map(f)) : null);
const since = (d) => new Date(`${d}T12:00Z`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
/** Prix médian et nombre de ventes de chaque année. */
const yearly = (sales) =>
  [...new Set(sales.map((s) => s.date.slice(0, 4)))].sort().map((y) => {
    const l = sales.filter((s) => s.date.startsWith(y));
    return { y, n: l.length, med: med(l, (s) => s.ppm2) };
  });
const round = (x) => Math.round(x / 1000) * 1000;

/** Statistiques publiables d'une commune ; null si elle a trop peu de ventes. */
export function summarize(code, sales) {
  const own = sales.filter((s) => s.com === code),
    ok = own.filter((s) => usable(s) && (s.kind === 'maison' || s.kind === 'appartement'));
  if (ok.length < PAGE_MIN) return null;
  const last = own.reduce((m, s) => (s.date > m ? s.date : m), ''),
    from = `${+last.slice(0, 4) - 1}${last.slice(4)}`;
  const recent = ok.filter((s) => s.date > from),
    place = ok.filter((s) => s.lon !== null),
    zips = [...new Set(ok.map((s) => s.zip).filter(Boolean))];
  const kinds = [
    ['Maisons', 'maison'],
    ['Appartements', 'appartement'],
    ['Terrains', 'terrain'],
  ]
    .map(([label, k]) => {
      const l = own.filter((s) => usable(s) && s.kind === k);
      return {
        label,
        n: l.length,
        now: med(
          l.filter((s) => s.date > from),
          (s) => s.ppm2,
        ),
        all: med(l, (s) => s.ppm2),
        price: med(l, (s) => s.price),
        area: med(l, (s) => s.area),
      };
    })
    .filter((r) => r.n >= MIN);
  const rooms = [1, 2, 3, 4, 5]
    .map((r) => {
      const l = ok.filter((s) => (r === 5 ? s.rooms >= 5 : s.rooms === r));
      return { r, n: l.length, price: med(l, (s) => s.price), med: med(l, (s) => s.ppm2) };
    })
    .filter((x) => x.n >= MIN);
  return {
    code,
    name: ok[0].city,
    zip: zips.length === 1 ? zips[0] : null,
    n: ok.length,
    all: median(ok.map((s) => s.ppm2)),
    recent: med(recent, (s) => s.ppm2),
    nRecent: recent.length,
    last,
    kinds,
    years: yearly(ok),
    rooms,
    lon: place.length ? median(place.map((s) => s.lon)) : null,
    lat: place.length ? median(place.map((s) => s.lat)) : null,
  };
}

/**
 * Rien ne s'exécute hors des scripts du site : seul celui-ci, écrit dans la page, est admis, par son empreinte.
 * Il pose le mode sombre, et dit qu'un script du site n'a pas pu être chargé ou compris : sans lui, la page resterait blanche.
 */
export const THEME = `try{var t=localStorage.getItem('theme');if(t)document.documentElement.dataset.theme=t}catch(e){};addEventListener('error',function(e){var s=e.target,d=document;if(s===window?!(e.error instanceof SyntaxError):s.type!=='module'||/horsligne/.test(s.src))return;function say(){if(d.getElementById('secours'))return;var p=d.createElement('p'),b=d.createElement('button');p.id='secours';p.setAttribute('role','alert');p.style.cssText='position:fixed;z-index:99;left:12px;right:12px;top:12px;margin:0;padding:14px;border-radius:8px;background:#1b2340;color:#fff;font:16px system-ui';p.textContent='La page n’a pas pu se charger en entier. Vérifiez votre connexion, ou mettez votre navigateur à jour. ';b.textContent='Recharger';b.style.cssText='font:inherit;padding:6px 12px';b.onclick=function(){location.reload()};p.appendChild(b);d.body.appendChild(p)}d.body?say():addEventListener('DOMContentLoaded',say)},true)`;
export const POLICY = `default-src 'self'; script-src 'self' 'sha256-${createHash('sha256').update(THEME).digest('base64')}'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; connect-src 'self' https:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'none'`;
/** Tous les modules d'une page, annoncés d'emblée : sans cela, le navigateur les découvre un niveau après l'autre. */
const SCRIPT = '<script type="module" src="../../js/ville.js"></script>'; // image à partager, explication des chiffres
const modules = (script) =>
  [...sources(new URL(`../js/${script}`, import.meta.url))]
    .map((f) => f.split('/').slice(-2).join('/'))
    .filter((f) => f !== `js/${script}`);
export function shell({
  title,
  description,
  path,
  crumbs,
  body,
  depth = 0,
  script,
  data = [],
  base,
  index = true,
  picture = 'apercu.jpg',
  tail = '',
  styles = [],
}) {
  const up = base ?? '../'.repeat(depth),
    url = SITE + path.replace(/index\.html$/, '');
  const trail = [['Carte', ''], ...crumbs];
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map(([name, p], i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name,
      item: SITE + (p ?? path).replace(/index\.html$/, ''),
    })),
  };
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${script ? `\n<meta http-equiv="Content-Security-Policy" content="${POLICY}">` : ''}
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${index ? `<link rel="canonical" href="${url}">` : '<meta name="robots" content="noindex">'}
<meta property="og:type" content="website"><meta property="og:locale" content="fr_FR"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${url}"><meta property="og:image" content="${SITE}${picture}"><meta name="twitter:card" content="summary_large_image">
<script>${THEME}</script>
<link rel="manifest" href="${up}manifest.webmanifest">
<link rel="apple-touch-icon" href="${up}icons/apple-180.png">
<meta name="apple-mobile-web-app-title" content="Au m²">
${styles.map((f) => `<link rel="stylesheet" href="${up}${f}">\n`).join('')}<link rel="stylesheet" href="${up}pages.css">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>${
    script
      ? `\n<script type="module" src="${up}js/${script}"></script>\n<script type="module" src="${up}js/horsligne.js"></script>${modules(
          script,
        )
          .map((f) => `\n<link rel="modulepreload" href="${up}${f}">`)
          .join('')}`
      : ''
  }${data.map((f) => `\n<link rel="preload" as="fetch" crossorigin href="${up}${f}">`).join('')}
</head><body>
<header><a class="logo" href="${up}">Au m²</a><nav aria-label="Fil d’Ariane">${trail
    .slice(1)
    .map(([name, p]) =>
      p === null ? `<span aria-current="page">${esc(name)}</span>` : `<a href="${up}${p.replace(/index\.html$/, '')}">${esc(name)}</a>`,
    )
    .join('')}</nav></header>
<main>${body}</main>
<footer><p><a href="${up}trouver/">Trouver ma commune</a>, <a href="${up}travail/">Vivre près du travail</a>, <a href="${up}acheter/">Préparer un achat</a>, <a href="${up}comparer/">Comparer des données</a>, <a href="${up}explorer/">Explorer la France</a>, <a href="${up}reseaux/">Carte des réseaux</a>, <a href="${up}autrefois/">Remonter le temps</a>, <a href="${up}soleil/">Où tape le soleil ?</a>, <a href="${up}nouveautes/">Nouveautés</a>, <a href="${REPORT}">Signaler une erreur</a>, <a href="${up}mentions/">Mentions légales et vie privée</a></p><p>Calculs d’après les Demandes de valeurs foncières (DGFiP, Etalab) et les données de l’INSEE, des ministères et des autres producteurs publics cités dans <a href="https://github.com/tortachi/carte-dvf/blob/main/docs/donnees.md">la liste des sources</a>. Les prix médians écartent les ventes groupées et les prix atypiques, et reposent sur au moins ${MIN} ventes. <a href="https://github.com/tortachi/carte-dvf/blob/main/docs/methode.md">Méthode</a>. Site indépendant, sans traceur.</p></footer>${tail}
</body></html>
`;
}

/** Chiffres de l'image d'une commune : écrits dans sa page pour le bouton « Partager une image », et repris pour l'aperçu des liens. */
function townFigures(c, depName, span) {
  const kinds = c.kinds.filter((k) => /^(Maisons|Appartements)$/.test(k.label) && (k.now ?? k.all));
  return {
    title: nice(c.name),
    sub: depName,
    big: eurm2(c.recent ?? c.all),
    under: `prix médian, ${plural(c.recent === null ? c.n : c.nRecent, 'vente')}`,
    ...(c.lon !== null && !c.code.startsWith('97') && { at: [+c.lon.toFixed(3), +c.lat.toFixed(3)] }),
    rows: [
      ...kinds.map((k) => ({ left: k.label, right: eurm2(k.now ?? k.all) })),
      ...(c.evo?.net ? [{ left: 'Évolution en deux ans', right: pct(c.evo.change) }] : []),
    ],
    foot: `Ventes publiées par l’administration fiscale, ${span}`,
  };
}
function communePage(c, { depName, depMed, near, indic, span, picture, prices, risks, past }) {
  const name = nice(c.name),
    main = c.recent ?? c.all,
    path = pagePath(c.code, c.name, depName);
  const map = c.lon === null ? '../../' : `../../#c=${c.lat.toFixed(4)},${c.lon.toFixed(4)},13.5`;
  const lead =
    c.recent !== null
      ? `Prix médian des logements vendus sur un an, jusqu’en ${since(c.last)}, d’après ${plural(c.nRecent, 'vente')}.`
      : `Prix médian des logements vendus ${span}, d’après ${plural(c.n, 'vente')}.`;
  const facts = [
    c.evo?.net && `${pct(c.evo.change)} en deux ans.`,
    depMed &&
      c.name !== depName &&
      (c.recent === null
        ? `Dans le département\u00a0: ${eurm2(depMed)}.`
        : `Sur toute la période, ${span}\u00a0: ${eurm2(c.all)} ici, ${eurm2(depMed)} dans le département.`),
  ].filter(Boolean);
  const place = standing(c.all, prices, { paris: depName === 'Paris', district: / arrondissement$/.test(name) });
  const body = `<h1>Prix au m² ${esc(at(name))}${c.zip ? ` <span>${c.zip}</span>` : ''}</h1>
<p class="hero">${n0(main)}<small> €/m²</small></p>
<p>${lead}${facts.length ? ` ${facts.join(' ')}` : ''}</p>${place && `\n<p class="place">${place} <small>D’après les ventes ${span}, parmi les ${prices.length} ${depName === 'Paris' ? 'arrondissements' : 'communes'} qui en ont assez.</small></p>`}
<p class="actions"><a class="btn main" href="${map}">Voir les ventes sur la carte</a>${c.lon === null ? '' : `<a class="btn" href="${map}&amp;o=estimer">Estimer un bien</a>`}<a class="btn" href="../../acheter/#autour=${c.code}">Préparer un achat</a></p>
${
  c.kinds.length
    ? `<h2>Prix selon le type de bien</h2>${table(
        ['Type', 'Sur un an', span.slice(3).replace(' à ', ' à\u00a0'), 'Prix médian', 'Surface', 'Ventes'],
        c.kinds.map((k) => [
          k.label,
          cell(k.now, eurm2),
          cell(k.all, eurm2),
          cell(k.price && round(k.price), eur),
          cell(k.area, m2),
          n0(k.n),
        ]),
        'kinds',
      )}${c.kinds.some((k) => k.label === 'Terrains') ? '<p class="note">Terrains de toute nature, à bâtir comme agricoles.</p>' : ''}`
    : ''
}
<h2>Évolution des prix</h2>${byYear(c.years, MIN)}
${
  c.rooms.length > 1
    ? `<h2>Prix selon le nombre de pièces</h2>${table(
        ['Pièces', 'Prix médian', 'Au m²', 'Ventes'],
        c.rooms.map((r) => [r.r === 5 ? '5 et plus' : r.r, eur(round(r.price)), eurm2(r.med), n0(r.n)]),
      )}<p class="note">Logements vendus ${span}.</p>`
    : ''
}
${livingSection(indic ? indic.profile(c.code) : { rows: [] }, esc(at(name)), c.code)}
${risksSection(risks, c.code, esc(at(name)), map)}${networksLink(c, esc(at(name)))}
${pastSection(past, c, esc(at(name)))}
${near.length ? `<h2>Dans les communes voisines</h2><ul class="near">${near.map((o) => `<li><a href="${depOf(o.code) === depOf(c.code) ? '' : '../../' + `prix/${slug(o.depName)}/`}${pagePath(o.code, o.name, o.depName).split('/').pop()}">${esc(nice(o.name))}</a><span>${eurm2(o.all)}</span></li>`).join('')}</ul><p class="note">Prix médian des logements vendus ${span}.</p>` : ''}`;
  return [
    path,
    shell({
      title: `Prix au m² ${at(name)} (${c.zip || depName}) : maisons et appartements`,
      description: `${eurm2(main)} : prix médian des logements vendus ${at(name)}. Prix des maisons et des appartements, évolution, loyers, taxe foncière et communes voisines, d’après les ventes réelles.`,
      path,
      depth: 2,
      crumbs: [
        ['Départements', 'prix/index.html'],
        [depName, `prix/${slug(depName)}/index.html`],
        [name, null],
      ],
      picture,
      tail: `\n<script type="application/json" id="image">${JSON.stringify(townFigures(c, depName, span)).replace(/</g, '\\u003c')}</script>${SCRIPT}`,
      body,
    }),
  ];
}

export const buyPage = () =>
  shell({
    title: 'Préparer un achat immobilier : prêt, budget, communes | Au m²',
    description: 'Calculez votre mensualité et le vrai coût par mois, comparez louer et acheter, trouvez les communes à votre portée.',
    path: 'acheter/index.html',
    depth: 1,
    crumbs: [['Préparer un achat', null]],
    script: 'achat.js',
    body: `<h1>Préparer un achat</h1><p>Commencez par le prêt, puis ouvrez l’outil qu’il vous faut.</p><noscript><p>Cette page a besoin de JavaScript.</p></noscript>
<h2>Votre prêt</h2><div id="pret-form" class="form"></div><details id="revenus"></details><div id="pret" role="status"></div><p class="note">Le taux et l’assurance sont des exemples : remplacez-les par ceux de votre banque. Les frais d’acquisition varient selon le département et le prix. Ce calcul est une indication, pas une offre de prêt.</p>
<div class="folds outils"><details id="o-mois"><summary><span><h2>Le vrai coût par mois</h2><small>Avec l’énergie, les charges et la taxe foncière</small></span></summary><div id="logis-form" class="form"></div><div id="mois" role="status"></div></details>
<details id="o-louer"><summary><span><h2>Louer ou acheter ?</h2><small>Quand acheter devient gagnant</small></span></summary><div id="louer-form" class="form"></div><div id="louer" role="status"></div><details id="reglages"></details></details>
<details id="o-revendre"><summary><span><h2>Revendre plus tard</h2><small>Ce qu’il vous resterait après 5, 10 ou 15 ans</small></span></summary><div id="revendre-form" class="form"></div><div id="revendre" role="status"></div></details>
<details id="o-aide"><summary><span><h2>Le prêt à taux zéro</h2><small>Savoir si vous y avez droit, et pour combien</small></span></summary><p>L’État prête sans intérêts une partie de la somme à ceux qui achètent leur premier logement pour y vivre.</p><div id="aide-form" class="form"></div><div id="aide" role="status"></div><p class="note">Règles de 2026, à titre d’indication : une banque ou un <a href="https://www.anil.org/">conseiller de l’Adil</a> confirmera, gratuitement pour ce dernier. Ces réponses ne quittent pas votre appareil et ne sont pas gardées. <a href="https://www.service-public.gouv.fr/particuliers/vosdroits/F10871">Lire la règle officielle</a></p></details>
${FOLDS.map(([id, title, small, form]) => `<details id="o-${id}"><summary><span><h2>${title}</h2><small>${small}</small></span></summary>${form ? `<div id="${id}-form" class="form"></div>` : ''}<div id="${id}" role="status"></div></details>`).join('\n')}
<details id="o-ou"><summary><span><h2>Où acheter à ce prix</h2><small>Les communes où votre budget suffit</small></span></summary><div id="ou-form" class="form"></div><div id="ou"></div></details>
<details id="o-comparer"><summary><span><h2>Comparer des communes</h2><small>Jusqu’à trois, ligne par ligne</small></span></summary><div id="ajout" class="form"></div><div id="comparer"></div></details></div>`,
  });

/** « deps » : [code, nom] des départements qui ont leur fichier, écrits dans la page pour que le formulaire s'affiche aussitôt. */
export const comparePage = (deps, data = []) =>
  shell({
    title: 'Comparer des données | Au m²',
    description: 'Deux données publiques croisées, commune par commune : prix, loyers, revenus, impôts, sécurité, services, climat.',
    path: 'comparer/index.html',
    depth: 1,
    crumbs: [['Comparer', null]],
    script: 'comparer.js',
    data,
    body: `<h1>Comparer des données</h1><p>Choisissez deux données et un lieu. Chaque point est une commune, ou un département pour toute la France.</p><noscript><p>Cette page a besoin de JavaScript.</p></noscript>
<script type="application/json" id="deps">${JSON.stringify(deps).replace(/</g, '\\u003c')}</script>
<div id="choix" class="form"></div><div id="nuage"></div>
<h2>Vos biens enregistrés</h2><div id="biens"></div>
<h2>Des communes côte à côte</h2><p><a href="../acheter/">Préparer un achat</a> compare jusqu’à trois communes, ligne par ligne.</p>`,
  });

const PICTURES = 1000; // communes qui ont leur propre aperçu ; les autres montrent celui du département
const root = fileURLToPath(new URL('../', import.meta.url)),
  brief = (e) => [+(e.change * 100).toFixed(1), e.net ? 1 : 0, e.now + e.before];
let known = null;
/** Lit les ventes d'un département : son évolution, et les chiffres de chaque commune qui aura sa page. */
async function survey([d, depName]) {
  known ??= readFile(`${root}data/stats-com.json`, 'utf8').then(JSON.parse);
  const coms = await known,
    homes = [],
    pages = [];
  for (const f of await readdir(`${root}data/ventes/${d}`)) {
    const code = f.slice(0, 5);
    if (!coms[code] || f !== `${code}.json.gz`) continue; // sans les quartiers, qui répètent les mêmes ventes
    const sales = unpackSales(JSON.parse(gunzipSync(await readFile(`${root}data/ventes/${d}/${f}`))));
    const own = sales
      .filter((s) => s.com === code && usable(s) && (s.kind === 'maison' || s.kind === 'appartement'))
      .map(({ date, kind, ppm2 }) => ({ date, kind, ppm2 }));
    for (const s of own) homes.push(s);
    const c = summarize(code, sales);
    if (c) pages.push([Object.assign(c, { depName, dep: d }), own]);
  }
  // Même période pour tout le département, même si une commune n'a pas eu de vente ces derniers mois.
  const end = lastMonth(homes),
    all = evolution(homes, end);
  const last = homes.reduce((m, s) => (s.date > m ? s.date : m), ''),
    recent = homes.filter((s) => s.date > `${+last.slice(0, 4) - 1}${last.slice(4)}`);
  const whole = { years: yearly(homes), last, recent: med(recent, (s) => s.ppm2), nRecent: recent.length, evo: all };
  return [whole, pages.map(([c, own]) => Object.assign(c, { evo: evolution(own, end) }))];
}

async function main() {
  const json = async (f) => JSON.parse(await readFile(`${root}data/${f}`, 'utf8'));
  const [stats, coms, geo] = await Promise.all([json('stats.json'), json('stats-com.json'), json('departements.json')]);
  const past = Object.fromEntries(
    await Promise.all(
      geo.features.map(async (f) => [f.properties.code_insee, await json(`population/${f.properties.code_insee}.json`).catch(() => null)]),
    ),
  );
  const history = Object.values(past).filter(Boolean);
  const raw = withColumn(await json('communes.json').catch(() => null), 'p68', history[0]?.years.at(-1), since68(history)),
    indic = raw && new Indicators(raw, { ...stats, com: coms });
  const names = Object.fromEntries(geo.features.map((f) => [f.properties.code_insee, f.properties.nom_officiel]));
  const span = `de ${stats.years[0]} à ${stats.years.at(-1)}`;
  const asked = process.argv.slice(2),
    deps = asked.length ? asked.filter((d) => !UNSOLD.includes(d)) : Object.keys(stats.dep),
    list = [];
  const unsold = indic
    ? await unsoldTowns(
        UNSOLD.filter((d) => !asked.length || asked.includes(d)),
        `${root}data/sans-prix.json`,
      )
    : {};
  const evo = { dep: {}, com: {} },
    whole = {}; // chiffres de chaque département
  (
    await team(
      new URL(import.meta.url),
      deps.map((d) => [d, names[d]]),
    )
  ).forEach(([all, pages], i) => {
    whole[deps[i]] = all;
    if (all.evo) evo.dep[deps[i]] = brief(all.evo);
    for (const c of pages) {
      if (c.evo) evo.com[c.code] = brief(c.evo);
      list.push(c);
    }
  });
  await writeFile(`${root}data/evolution.json`, JSON.stringify(evo));
  if (indic) {
    indic.stats.evo = evo;
    await rm(`${root}data/indicateurs`, { recursive: true, force: true });
    await mkdir(`${root}data/indicateurs`);
    const paged = new Set([...list, ...Object.values(unsold).flat()].map((c) => c.code));
    await Promise.all(
      Object.entries(slices(indic, (c) => paged.has(c), await json('aoc.json').catch(() => null))).map(([k, v]) =>
        writeFile(`${root}data/indicateurs/${k}.json`, JSON.stringify(v)),
      ),
    );
  }
  const tiles = new Map();
  for (const c of list)
    if (c.lon !== null) {
      const k = tileOf(c.lon, c.lat);
      if (!tiles.has(k)) tiles.set(k, []);
      tiles.get(k).push(c);
    }
  const near = (c) => {
    if (c.lon === null) return [];
    const [x, y] = tileOf(c.lon, c.lat).split('_').map(Number),
      out = [];
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const o of tiles.get(`${x + i}_${y + j}`) || []) if (o !== c) out.push([distance(c.lon, c.lat, o.lon, o.lat), o]);
    return out
      .sort((a, b) => a[0] - b[0])
      .slice(0, 10)
      .map(([, o]) => o);
  };
  await rm(`${root}prix`, { recursive: true, force: true });
  const urls = [''],
    put = async (path, html) => {
      await writeFile(root + path, html);
      urls.push(path.replace(/index\.html$/, ''));
    };
  await mkdir(`${root}prix`, { recursive: true });
  const priced = deps.filter((d) => list.some((c) => c.dep === d)).sort((a, b) => names[a].localeCompare(names[b], 'fr'));
  const quiet = Object.keys(unsold).sort((a, b) => names[a].localeCompare(names[b], 'fr'));
  await put(
    'prix/index.html',
    shell({
      title: 'Prix au m² par département et par commune | Au m²',
      description: `Prix de vente médian au m² dans chaque département et ${n0(list.length)} communes, d’après les ventes réelles publiées par l’administration.`,
      path: 'prix/index.html',
      depth: 1,
      crumbs: [['Départements', null]],
      script: 'listes.js',
      body: `<h1>Prix au m² par commune</h1><p>Cherchez votre commune, ou choisissez son département. Prix médians des logements vendus ${span}.</p><div class="tools" data-communes="communes.json"></div>${table(
        ['Département', 'Prix médian', 'Ventes'],
        priced.map((d) => [
          `<a href="${slug(names[d])}/">${esc(names[d])}</a> <small>${d}</small>`,
          eurm2(stats.dep[d][0]),
          n0(stats.dep[d][3]),
        ]),
        'list',
      )}${
        quiet.length
          ? `<h2>Départements sans prix publiés</h2><ul class="near">${quiet.map((d) => `<li><a href="${slug(names[d])}/">${esc(names[d])}</a><span>${plural(unsold[d].length, 'commune')}</span></li>`).join('')}</ul>`
          : ''
      }<p class="note">L’État ne publie pas les ventes du Bas-Rhin, du Haut-Rhin, de la Moselle et de Mayotte.</p>`,
    }),
  );
  await writeFile(
    `${root}prix/communes.json`,
    JSON.stringify({
      deps: [...priced, ...quiet].map((d) => names[d]),
      communes: list.map((c) => [c.name, c.code, priced.indexOf(c.dep)]),
      // À part : la page « Comparer » lit aussi ce fichier, et n'a rien à comparer sans prix.
      sans: quiet.flatMap((d, i) => unsold[d].map((c) => [c.name, c.code, priced.length + i])),
    }),
  );
  // Page « Préparer un achat » : pour chaque type, [prix au m², sur un an ou non, ventes], jamais sous MIN ventes.
  const cost = (r) => (r ? [Math.round(r.now ?? r.all), r.now === null ? 0 : 1, r.n] : null),
    kind = (c, label) => cost(c.kinds.find((k) => k.label === label));
  await mkdir(`${root}acheter`, { recursive: true });
  await writeFile(
    `${root}acheter/communes.json`,
    JSON.stringify({
      span,
      deps: priced.map((d) => names[d]),
      communes: list.map((c) => [
        c.name,
        c.code,
        priced.indexOf(c.dep),
        c.lon === null ? null : +c.lon.toFixed(3),
        c.lat === null ? null : +c.lat.toFixed(3),
        cost({ now: c.recent, all: c.all, n: c.n }),
        kind(c, 'Maisons'),
        kind(c, 'Appartements'),
      ]),
    }),
  );
  await put('acheter/index.html', buyPage());
  await mkdir(`${root}comparer`, { recursive: true });
  await put(
    'comparer/index.html',
    comparePage(
      priced.map((d) => [d, names[d]]),
      indic ? ['data/indicateurs/resume.json', 'data/stats.json'] : [],
    ),
  );
  // Un petit fichier par département : la page « Comparer » n'a pas à lire toute la France.
  const buy = JSON.parse(await readFile(`${root}acheter/communes.json`, 'utf8'));
  for (const [i, d] of priced.entries())
    await writeFile(
      `${root}comparer/${d}.json`,
      JSON.stringify({
        deps: [buy.deps[i]],
        communes: buy.communes.filter((c) => c[2] === i).map(([n, c, , ...rest]) => [n, c, 0, ...rest]),
      }),
    );
  await mkdir(`${root}explorer`, { recursive: true });
  await put('explorer/index.html', shell(explorePage(priced.map((d) => [d, names[d]]))));
  await mkdir(`${root}trouver`, { recursive: true });
  await put('trouver/index.html', shell(findPage()));
  await mkdir(`${root}reseaux`, { recursive: true });
  await put('reseaux/index.html', shell(networkPage()));
  await mkdir(`${root}autrefois`, { recursive: true });
  await put('autrefois/index.html', shell(pastPage()));
  await mkdir(`${root}soleil`, { recursive: true });
  await put('soleil/index.html', shell(sunPage()));
  await mkdir(`${root}travail`, { recursive: true });
  await put('travail/index.html', shell(commutePage()));
  await writeFile(
    `${root}trouver/criteres.json`,
    JSON.stringify(
      criteria(
        buy.communes.map((c) => c[1]),
        indic,
      ),
    ),
  );
  await mkdir(`${root}deviner`, { recursive: true });
  await put('deviner/index.html', shell(guessPage(priced.map((d) => [d, names[d]]))));
  await writeFile(`${root}explorer/carte.json`, JSON.stringify(outline(geo)));
  const people = (code) => indic?.value('pop', code) ?? null;
  await writeFile(
    `${root}explorer/communes.json`,
    JSON.stringify({
      span,
      communes: townRows(
        list,
        (d) => priced.indexOf(d),
        people,
        (code) => indic?.value('p68', code) ?? null,
      ),
    }),
  );
  // Aperçus des liens, à dessiner ensuite (scripts/build-partage.mjs) : chaque département, et les communes qui ont le plus de ventes.
  const shown = new Set([...list].sort((a, b) => b.n - a.n).slice(0, PICTURES).map((c) => c.code)); // prettier-ignore
  const pictures = priced.map((d) => [
    d,
    {
      title: names[d],
      sub: 'Prix au m² par commune',
      big: eurm2(whole[d].recent ?? stats.dep[d][0]),
      under: `prix médian, ${plural(whole[d].recent === null ? stats.dep[d][3] : whole[d].nRecent, 'vente')}`,
      on: d,
    },
  ]);
  for (const c of list.filter((x) => shown.has(x.code))) {
    const { title, sub, big, under, at: spot } = townFigures(c, names[c.dep], span),
      more = c.evo?.net ? `${pct(c.evo.change)} en deux ans` : undefined;
    pictures.push([c.code, { title, sub, big, under, more, at: spot }]);
  }
  pictures.push([
    'deviner',
    {
      title: 'Devinez le prix',
      sub: 'Le jeu des villes de France',
      big: '5 communes',
      under: 'À combien s’y vend le mètre carré ?',
      on: null,
    },
  ]);
  const views = unsoldPictures(unsold, names),
    drawn = new Set(views.map(([id]) => id));
  pictures.push(...views);
  await mkdir(`${root}partage`, { recursive: true });
  await writeFile(`${root}partage/cartes.json`, JSON.stringify(pictures));
  let bytes = 0;
  for (const d of priced) {
    const dir = `prix/${slug(names[d])}/`,
      own = list.filter((c) => c.dep === d).sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }));
    await mkdir(root + dir, { recursive: true });
    await put(
      `${dir}index.html`,
      shell({
        title: `Prix au m² par commune : ${names[d]} (${d})`,
        description: `${names[d]} : ${eurm2(whole[d].recent ?? stats.dep[d][0])} de prix médian. Prix de vente au m² dans ${plural(own.length, 'commune')}, d’après les ventes réelles.`,
        path: `${dir}index.html`,
        depth: 2,
        crumbs: [
          ['Départements', 'prix/index.html'],
          [names[d], null],
        ],
        script: 'listes.js',
        picture: `partage/${d}.jpg`,
        body: departmentBody({
          code: d,
          name: names[d],
          ...whole[d],
          all: stats.dep[d][0],
          n: stats.dep[d][3],
          prices: priced.map((x) => stats.dep[x][0]),
          span,
          since,
          own: own.map((c) => ({ ...c, name: nice(c.name), file: pagePath(c.code, c.name, names[d]).split('/').pop() })),
        }),
      }),
    );
    // Adresse exacte de chaque page, pour la recherche de la carte : une commune a pu changer de nom depuis ses ventes.
    const pages = Object.fromEntries(own.map((c) => [c.code, pagePath(c.code, c.name, names[d]).split('/').pop().slice(0, -5)]));
    if (d === '75') pages['75056'] = 'index'; // Paris n'a de pages que pour ses arrondissements
    await writeFile(`${root}prix/pages-${d}.json`, JSON.stringify({ dir: slug(names[d]), pages }));
    const prices = own.map((c) => c.all),
      risks = await json(`risques/${d}.json`).catch(() => null);
    for (const c of own) {
      const [path, html] = communePage(c, {
        depName: names[d],
        depMed: stats.dep[d][0],
        near: near(c),
        indic,
        span,
        prices,
        risks,
        past: past[d],
        picture: `partage/${shown.has(c.code) ? c.code : d}.jpg`,
      });
      bytes += Buffer.byteLength(html);
      await put(path, html);
    }
  }
  const alone = Object.values(unsold).flat();
  for (const d of quiet) {
    const dir = `prix/${slug(names[d])}/`,
      file = (c) => pagePath(c.code, c.name, names[c.dep]),
      own = unsold[d].sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true })),
      risks = await json(`risques/${d}.json`).catch(() => null),
      crumbs = [
        ['Départements', 'prix/index.html'],
        [names[d], `${dir}index.html`],
      ];
    await mkdir(root + dir, { recursive: true });
    await put(
      `${dir}index.html`,
      shell({
        title: `${names[d]} (${d}) : loyers, impôts et vie dans chaque commune`,
        description: `${names[d]} : loyers, taxe foncière, services et risques dans ${plural(own.length, 'commune')}. Les prix de vente n’y sont pas publiés par l’État.`,
        path: `${dir}index.html`,
        depth: 2,
        crumbs: [crumbs[0], [names[d], null]],
        picture: `partage/${d}.jpg`,
        script: 'listes.js',
        body: unsoldDepartment(
          d,
          names[d],
          own.map((c) => ({ ...c, file: file(c).split('/').pop(), rent: indic.value('loyA', c.code) })),
        ),
      }),
    );
    await writeFile(
      `${root}prix/pages-${d}.json`,
      JSON.stringify({
        dir: slug(names[d]),
        sans: true,
        pages: Object.fromEntries(own.map((c) => [c.code, file(c).split('/').pop().slice(0, -5)])),
      }),
    );
    for (const c of own) {
      const near = around(c, alone).map((o) => ({ ...o, href: `../../${file(o)}` })),
        html = shell({
          title: `Vivre ${at(c.name)} (${c.zip || names[d]}) : loyers, impôts, services, risques`,
          description: `Loyers, taxe foncière, services, risques et vie quotidienne ${at(c.name)}, d’après les données publiques. Les prix de vente n’y sont pas publiés par l’État.`,
          path: file(c),
          depth: 2,
          crumbs: [...crumbs, [c.name, null]],
          picture: `partage/${drawn.has(c.code) ? c.code : d}.jpg`,
          tail: SCRIPT,
          body: unsoldBody(c, { title: esc(at(c.name)), profile: indic.profile(c.code), risks, past: past[d], near }),
        });
      bytes += Buffer.byteLength(html);
      await put(file(c), html);
    }
  }
  await writeFile(
    `${root}sitemap.xml`,
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `<url><loc>${SITE}${u}</loc></url>`).join('\n')}\n</urlset>\n`,
  );
  if (urls.length > 50000) throw new Error('Plan du site : plus de 50 000 adresses, à découper');
  console.log(`${list.length} communes, ${priced.length} départements, ${alone.length} communes sans prix, ${(bytes / 1e6).toFixed(0)} Mo`);
}
if (!isMainThread) serve(survey);
else if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
