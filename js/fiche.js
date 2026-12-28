// Fiche d'une parcelle : ce que les services publics disent de ses environs. Module lu à la première fiche ouverte.
import { distance, inPolygon, tilesIn } from './core.js';
import {
  ADEME,
  coproText,
  coproTiles,
  DPE,
  DPE_FIELDS,
  eduUrl,
  equipment,
  GEO,
  json,
  lanes,
  latlon,
  managerText,
  SCHOOL,
  tileLists,
  wfsBox,
} from './acces.js';
import { EQUIP } from './equip.js';
import { antennas, building, coownerships, keyword, sectorOf } from './immeuble.js';
import { around, crashes, crops, LIEUX, lowEmission, slope, slopeText, surface, toLine } from './autour.js';
import { permitsAround } from './permis.js';
import { day, eur, h, m2, n0, plural } from './ui.js';

/* ---------- Environnement d'une parcelle ---------- */
const wfs = async (layer, geom, [lon, lat], count = 30, fields = '') => {
  const q = new URLSearchParams({
    SERVICE: 'WFS',
    VERSION: '2.0.0',
    REQUEST: 'GetFeature',
    OUTPUTFORMAT: 'application/json',
    COUNT: count,
    TYPENAMES: layer,
    CQL_FILTER: `INTERSECTS(${geom},SRID=4326;POINT(${lon} ${lat}))`,
    ...(fields && { PROPERTYNAME: fields }),
  });
  return (await json(`${GEO}/wfs?${q}`)).features.map((f) => f.properties);
};
const ZONES = {
  U: 'Zone urbaine, constructible sous conditions',
  AUc: 'Zone à urbaniser, ouverte à la construction',
  AUs: 'Zone à urbaniser plus tard, fermée pour l’instant',
  A: 'Zone agricole, constructions très limitées',
  N: 'Zone naturelle, constructions très limitées',
  Ah: 'Zone agricole avec habitat',
  Nh: 'Zone naturelle avec habitat',
};
const SUP = {
  ac1: 'Abords d’un monument historique : travaux soumis à l’avis des Bâtiments de France',
  ac2: 'Site naturel classé ou inscrit',
  ac3: 'Réserve naturelle',
  ac4: 'Site patrimonial remarquable : travaux soumis à autorisation',
  as1: 'Protection d’un captage d’eau',
  el7: 'Alignement de voirie',
  el9: 'Passage des piétons le long du littoral',
  i1: 'Canalisation de matières dangereuses',
  i3: 'Canalisation de gaz',
  i4: 'Ligne électrique',
  pm1: 'Plan de prévention des risques naturels',
  pm2: 'Installation classée ou site pollué',
  pm3: 'Plan de prévention des risques technologiques',
  pt1: 'Protection radioélectrique',
  pt2: 'Protection radioélectrique',
  t1: 'Proximité d’une voie ferrée',
  t4: 'Dégagement aérien',
  t5: 'Dégagement aérien',
  t7: 'Dégagement aérien',
  a4: 'Bord de cours d’eau',
  a5: 'Canalisation publique d’eau',
  ar3: 'Zone militaire',
  int1: 'Voisinage d’un cimetière',
};

const urbanism = async (at) => {
  const [zones, sups] = await Promise.all([wfs('wfs_du:zone_urba', 'the_geom', at, 3), wfs('wfs_sup:assiette_sup_s', 'the_geom', at)]);
  const seen = new Map(sups.map((s) => [String(s.suptype).toLowerCase(), s]));
  const labels = [...new Set([...seen.keys()].map((k) => SUP[k] || `Autre servitude (${k.toUpperCase()})`))];
  return [
    zones.length ? `zone ${zones[0].libelle}${labels.length ? `, ${plural(labels.length, 'servitude')}` : ''}` : 'pas de plan numérisé',
    zones.length
      ? zones.map((z) =>
          h(
            'p',
            {},
            h('b', {}, `Zone ${z.libelle}`),
            `. ${ZONES[z.typezone] || z.libelong || ''}. `,
            /^[\w.\- ]+\.pdf$/i.test(z.nomfic || '') && /^\w+$/.test(z.gpu_doc_id)
              ? h(
                  'a',
                  {
                    href: `${GEO}/annexes/gpu/documents/${encodeURIComponent(z.partition)}/${z.gpu_doc_id}/${encodeURIComponent(z.nomfic)}`,
                    target: '_blank',
                    rel: 'noopener noreferrer',
                  },
                  'Lire le règlement (PDF)',
                )
              : '',
          ),
        )
      : h('p', {}, 'Aucun zonage numérisé ici. Renseignez-vous en mairie.'),
    labels.length
      ? h(
          'ul',
          {},
          labels.map((l) => h('li', {}, l)),
        )
      : h('p', { class: 'sub' }, 'Aucune servitude numérisée sur cette parcelle.'),
  ];
};

const estate = async (at, id) => {
  const [x, y] = at,
    box = (d) => [x - d * 1.4, y - d, x + d * 1.4, y + d];
  const [b, co] = await Promise.all([
    wfsBox(
      'BDTOPO_V3:batiment',
      box(0.0002),
      '',
      'geometrie',
      undefined,
      'geometrie,date_d_apparition,nombre_de_logements,nombre_d_etages,materiaux_des_murs,hauteur',
    ).then((f) => building(f, at)),
    coproTiles(box(0.0002))
      .then((l) => coownerships(l, id, at))
      .catch(() => null),
  ]);
  const rows =
    b &&
    [
      ['Année de construction', b.year],
      ['Logements', b.homes && n0(b.homes)],
      ['Étages, rez-de-chaussée compris', b.floors],
      ['Hauteur', b.height && `${n0(b.height)} m`],
      ['Murs', b.walls.join(' et ')],
    ].filter(([, v]) => v);
  return [
    [b?.year && `vers ${b.year}`, co?.list.length > 0 && 'copropriété'].filter(Boolean).join(', ') ||
      (rows?.length ? 'logements' : 'non décrit'),
    rows?.length
      ? h(
          'table',
          {},
          h(
            'tbody',
            {},
            rows.map(([k, v]) => h('tr', {}, h('td', {}, k), h('td', {}, String(v)))),
          ),
        )
      : h('p', {}, 'Aucun logement décrit sur ce terrain.'),
    b && b.d > 0 && h('p', { class: 'note' }, 'Bâtiment le plus proche du point.'),
    co === null
      ? h('p', {}, 'Le registre des copropriétés ne répond pas.')
      : co.list.length
        ? h(
            'ul',
            { class: 'mini' },
            co.list
              .slice(0, 5)
              .map((c) =>
                h(
                  'li',
                  {},
                  h('i', { class: 'letter', style: 'background:#6b4a1f;color:#fff' }, 'C'),
                  h('span', {}, `Copropriété, ${c[2] || 'adresse non précisée'}`, h('small', {}, `${coproText(c)}. ${managerText(c)}`)),
                ),
              ),
          )
        : h('p', {}, 'Aucune copropriété immatriculée trouvée ici.'),
    co?.list.length > 0 && !co.exact && h('p', { class: 'note' }, 'Rapprochée par la distance : le registre n’indique pas la parcelle.'),
    h('p', { class: 'note' }, 'L’année vient des fichiers fonciers ; elle est approximative pour les immeubles anciens.'),
  ].filter(Boolean);
};

const phones = async (at) => {
  const list = antennas((await tileLists('mobile', tilesIn([at[0] - 0.2, at[1] - 0.14, at[0] + 0.2, at[1] + 0.14]))).flat(), at);
  if (!list.length) return ['aucune antenne proche', h('p', {}, 'Aucune antenne à moins de 15 km.')];
  const g5 = Math.min(...list.map((a) => a[2]));
  return [
    g5 < Infinity ? `5G à ${far(g5)}` : `4G à ${far(list[0][1])}`,
    h(
      'table',
      {},
      h(
        'tbody',
        {},
        list.map(([op, g4, g5]) =>
          h(
            'tr',
            {},
            h('td', {}, op),
            h('td', {}, g5 === g4 ? `5G à ${far(g5)}` : `4G à ${far(g4)}${g5 < Infinity ? `, 5G à ${far(g5)}` : ''}`),
          ),
        ),
      ),
    ),
    h(
      'p',
      { class: 'note' },
      'Antenne la plus proche de chaque opérateur, à vol d’oiseau. Le relief et les murs comptent aussi : la qualité réelle peut différer.',
    ),
  ];
};

const energy = async (at) => {
  const { results, total } = await json(
    `${ADEME}?size=500&geo_distance=${at[0]},${at[1]},300&select=${DPE_FIELDS}&sort=-date_etablissement_dpe`,
  );
  const all = results.filter((r) => DPE[r.etiquette_dpe] && r._geopoint).map((r) => ({ ...r, d: distance(...at, ...latlon(r._geopoint)) }));
  if (!all.length) return ['aucun diagnostic voisin', h('p', {}, 'Aucun diagnostic publié à moins de 300 m.')];
  const count = Object.keys(DPE).map((k) => [k, all.filter((r) => r.etiquette_dpe === k).length]);
  const fg = (count[5][1] + count[6][1]) / all.length;
  return [
    `${Math.round(fg * 100)} % de F ou G alentour`,
    h(
      'p',
      {},
      `${total > all.length ? `Les ${n0(all.length)} plus récents` : plural(all.length, 'diagnostic')} à moins de 300 m, dont ${Math.round(fg * 100)} % classés F ou G.`,
    ),
    h(
      'div',
      { class: 'dpebar', role: 'img', 'aria-label': count.map(([k, n]) => `${k} : ${n}`).join(', ') },
      count
        .filter(([, n]) => n)
        .map(([k, n]) =>
          h(
            'i',
            { style: `flex:${n};background:${DPE[k]};color:${'ABFG'.includes(k) ? '#fff' : '#1b2340'}`, title: `${k} : ${n}` },
            n / all.length > 0.06 ? k : '',
          ),
        ),
    ),
    h(
      'ul',
      { class: 'mini' },
      [
        ...new Map(
          all
            .slice()
            .reverse()
            .map((r) => [`${r.adresse_ban}|${r.surface_habitable_logement}`, r]),
        ).values(),
      ]
        .sort((a, b) => a.d - b.d)
        .slice(0, 4)
        .map((r) =>
          h(
            'li',
            {},
            h(
              'i',
              {
                class: 'letter',
                style: `background:${DPE[r.etiquette_dpe]};color:${'ABFG'.includes(r.etiquette_dpe) ? '#fff' : '#1b2340'}`,
              },
              r.etiquette_dpe,
            ),
            h(
              'span',
              {},
              `${r.adresse_ban || 'Adresse non précisée'}, ${[r.type_batiment, r.surface_habitable_logement ? m2(r.surface_habitable_logement) : ''].filter(Boolean).join(' de ')}`,
              h(
                'small',
                {},
                `${n0(r.d)} m, ${day(r.date_etablissement_dpe)}${r.cout_total_5_usages ? `, environ ${eur(r.cout_total_5_usages)} par an` : ''}`,
              ),
            ),
          ),
        ),
    ),
  ];
};

async function priority(at) {
  const [zones] = await tileLists('qpv', tilesIn([...at, ...at]));
  const inside = (rings) => inPolygon(at[0], at[1], rings[0]) && !rings.slice(1).some((r) => inPolygon(at[0], at[1], r));
  return zones.find(({ geometry: g }) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).some(inside))?.properties.nom ?? null;
}
const area = async (at) => {
  const [[c], q] = await Promise.all([wfs('INSEE.FILOSOFI.INDICATORS:carreaux_200m', 'geom', at, 1), priority(at).catch(() => null)]);
  const qpv = q && h('p', {}, h('b', {}, `Quartier prioritaire : ${q}.`), ' Des aides et une TVA réduite peuvent s’y appliquer.');
  if (!c) return [q ? 'quartier prioritaire' : 'inhabité', qpv || '', h('p', {}, 'Aucun habitant recensé dans ce carreau de 200 m.')];
  const rows = [
    ['Niveau de vie moyen', `${eur(c.ind_snv_div_ind)} par an`],
    ['Ménages propriétaires', c.men_prop_div_men],
    ['Logements sociaux', c.part_log_soc_div_men],
    ['Ménages pauvres', c.men_pauv_div_men],
    ['65 ans et plus', c.part_ind_65p_div_ind],
    ['Logements d’avant 1945', c.part_log_av45_div_men],
  ];
  return [
    q ? 'quartier prioritaire' : `${eur(c.ind_snv_div_ind)} par an et par personne`,
    qpv || '',
    h(
      'table',
      {},
      h(
        'tbody',
        {},
        rows.map(([a, b]) => h('tr', {}, h('td', {}, a), h('td', {}, typeof b === 'number' ? `${Math.round(b)} %` : b))),
      ),
    ),
    h(
      'p',
      { class: 'note' },
      `Carreau de 200 m, environ ${plural(Math.round(c.ind), 'habitant')}.${+c.i_car_est ? ' Trop peu peuplé : valeurs estimées par l’INSEE.' : ''}`,
    ),
  ];
};

/** Dessine sur la carte la zone accessible en 15 minutes, ou l'efface. */
function reach(at) {
  const out = h('p', { class: 'sub', role: 'status' }),
    modes = [
      ['pedestrian', 'À pied'],
      ['car', 'En voiture'],
    ];
  let on = null,
    run = 0;
  document.addEventListener('trajet', ({ detail }) => {
    if (!detail && on) {
      on = null;
      run++;
      out.textContent = '';
      buttons.forEach((b) => b.setAttribute('aria-pressed', 'false'));
    }
  });
  const buttons = modes.map(([mode, label]) =>
    h(
      'button',
      {
        type: 'button',
        class: 'btn',
        'aria-pressed': 'false',
        onclick: async () => {
          const mine = ++run;
          on = on === mode ? null : mode;
          buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(modes[i][0] === on)));
          if (!on) {
            out.textContent = '';
            document.dispatchEvent(new CustomEvent('trajet', { detail: null }));
            return;
          }
          out.textContent = 'Calcul en cours…';
          try {
            const { geometry } = await json(
              `${GEO}/navigation/isochrone?resource=bdtopo-valhalla&point=${at.join()}&costType=time&costValue=15&timeUnit=minute&profile=${mode}&crs=EPSG:4326&geometryFormat=geojson`,
            );
            if (mine !== run) return;
            const km = surface(geometry);
            out.textContent = `Zone dessinée sur la carte : ${km < 10 ? km.toFixed(1).replace('.', ',') : n0(km)} km².`;
            document.dispatchEvent(new CustomEvent('trajet', { detail: geometry }));
          } catch (e) {
            if (mine === run) {
              console.warn('trajet', e);
              on = null;
              buttons.forEach((b) => b.setAttribute('aria-pressed', 'false'));
              out.textContent = 'Le calcul d’itinéraire de l’IGN ne répond pas.';
            }
          }
        },
      },
      label,
    ),
  );
  return [h('p', {}, h('b', {}, 'Où aller en 15 minutes ?')), h('div', { class: 'actions' }, buttons), out];
}
let zfe = null;
const zfeAll = () =>
  (zfe ??= json('data/zfe.json')
    .then((d) => d.features)
    .catch((e) => {
      zfe = null;
      throw e;
    }));
/** Le tracé des zones est lourd : il n'est lu que si le point tombe dans le cadre de l'une d'elles. */
const zfeList = async ([x, y]) =>
  (await json('data/zfe-cadres.json')).some(([w, s, e, n]) => x >= w && x <= e && y >= s && y <= n) ? zfeAll() : [];
const CRITAIR = (v) =>
  v > 5
    ? 'les voitures sans vignette Crit’Air n’y sont pas admises'
    : v
      ? `les voitures Crit’Air ${v} et plus anciennes n’y sont pas admises`
      : 'aucune règle déclarée pour les voitures';
const moving = async (at, id) => {
  const [x, y] = at,
    box = (d) => [x - d * 1.4, y - d, x + d * 1.4, y + d],
    ko = () => null;
  const [hits, paths, zones] = await Promise.all([
    tileLists('accidents', tilesIn(box(0.002)))
      .then((l) => l.flat())
      .catch(ko),
    lanes(box(0.05)).catch(ko),
    zfeList(at).catch(ko),
  ]);
  const today = new Date().toISOString().slice(0, 10),
    years = hits?.length ? [Math.min(...hits.map((r) => r[2])), Math.max(...hits.map((r) => r[2]))] : null,
    n = hits && crashes(hits, at),
    all = n && n[0] + n[1] + n[2];
  const near = paths && [1, 2].map((k) => Math.min(...paths.filter((p) => p[0] === k).map((p) => toLine(at, p.slice(1))), Infinity)),
    rule = zones && lowEmission(zones, at, today);
  return [
    rule?.length
      ? 'zone à faibles émissions'
      : all === null
        ? 'trajets en 15 minutes'
        : all
          ? `${plural(all, 'accident')} à 200 m`
          : 'aucun accident à 200 m',
    ...reach(at),
    all === null
      ? h('p', {}, 'Les accidents ne sont pas disponibles.')
      : h(
          'p',
          {},
          h('b', {}, all ? `${plural(all, 'accident')} avec blessé à moins de 200 m` : 'Aucun accident avec blessé à moins de 200 m'),
          years ? `, de ${years[0]} à ${years[1]}` : '',
          all && (n[1] || n[2])
            ? `, dont ${[n[1] && `${n0(n[1])} avec un blessé hospitalisé`, n[2] && `${n0(n[2])} ${n[2] > 1 ? 'mortels' : 'mortel'}`].filter(Boolean).join(' et ')}`
            : '',
          '.',
        ),
    near &&
      h(
        'p',
        {},
        id.startsWith('97')
          ? 'Les pistes cyclables ne sont recensées qu’en métropole.'
          : near[0] < 3000
            ? `Piste cyclable ou voie verte la plus proche : ${far(near[0])}.`
            : 'Aucune piste cyclable à moins de 3 km.',
        near[1] < near[0] && near[1] < 3000 ? ` Bande cyclable ou couloir de bus : ${far(near[1])}.` : '',
      ),
    rule?.length > 0 &&
      h(
        'p',
        {},
        h('b', {}, 'Zone à faibles émissions. '),
        `${CRITAIR(Math.min(...rule.map((f) => f.properties.vp || 9)) % 9)
          .replace(/^l/, 'L')
          .replace(/^a/, 'A')}. Règle déclarée par la ville, avec parfois des dérogations. À vérifier auprès d’elle.`,
      ),
    rule &&
      !rule.length &&
      /^(75|92|93|94)/.test(id) &&
      h('p', {}, 'La zone à faibles émissions du Grand Paris n’est pas dans la base nationale : renseignez-vous auprès de votre mairie.'),
  ].filter(Boolean);
};

const land = async (at) => {
  const [x, y] = at,
    box = (d) => [x - d * 1.4, y - d, x + d * 1.4, y + d],
    ko = () => null;
  const [fields, wine, sites] = await Promise.all([
    wfsBox('RPG.LATEST:parcelles_graphiques', box(0.0014), '', 'geom', undefined, 'geom,code_group,surf_parc').catch(ko),
    wfs('AOC-VITICOLES:aire_parcellaire', 'geom', at).catch(ko),
    tileLists('lieux', tilesIn(box(0.01)))
      .then((l) => l.flat())
      .catch(ko),
  ]);
  const list = fields && crops(fields.map((f) => f.properties)),
    wasted = sites
      ?.filter((s) => s[0] === 'friche')
      .map((s) => [...s, distance(...at, s[1], s[2])])
      .filter((s) => s[5] <= 1000)
      .sort((a, b) => a[5] - b[5]);
  if (!list && !wasted) throw new Error('aucune réponse');
  const names = [...new Set((wine || []).map((p) => p.denom).filter(Boolean))];
  return [
    list?.length ? 'champs à moins de 150 m' : wasted?.length ? plural(wasted.length, 'friche') : 'aucun champ voisin',
    list &&
      h(
        'p',
        {},
        list.length
          ? h('b', {}, `Cultures à moins de 150 m environ : ${list.join(', ')}.`)
          : 'Aucun champ déclaré à moins de 150 m environ.',
        list.length ? ' Des traitements peuvent y être pratiqués.' : '',
      ),
    names.length > 0 &&
      h(
        'p',
        {},
        h('b', {}, 'Terrain classé en vignoble d’appellation : '),
        `${names.slice(0, 4).join(', ')}${names.length > 4 ? '…' : ''}.`,
      ),
    wasted &&
      (wasted.length
        ? h(
            'div',
            {},
            h('p', {}, `${plural(wasted.length, 'friche')} à moins de 1 km, où un projet peut voir le jour :`),
            h(
              'ul',
              { class: 'mini' },
              wasted
                .slice(0, 4)
                .map((s) =>
                  h(
                    'li',
                    {},
                    h('i', { class: 'letter', style: `background:${LIEUX.friche.color};color:#fff` }, 'F'),
                    h('span', {}, s[3], h('small', {}, `${far(s[5])}, ${s[4]}`)),
                  ),
                ),
            ),
          )
        : h('p', {}, 'Aucune friche recensée à moins de 1 km.')),
    h('p', { class: 'note' }, 'L’inventaire des friches est complété par les collectivités : il n’est pas complet partout.'),
  ].filter(Boolean);
};

const far = (d) => (d < 1000 ? `${n0(Math.round(d / 10) * 10)}\u00a0m` : `${(d / 1000).toFixed(1).replace('.', ',')}\u00a0km`);
const nearby = async (at) => {
  const list = await equipment(tilesIn([at[0] - 0.14, at[1] - 0.09, at[0] + 0.14, at[1] + 0.09]));
  const more = (await tileLists('lieux', tilesIn([at[0] - 0.14, at[1] - 0.09, at[0] + 0.14, at[1] + 0.09])).catch(() => []))
    .flat()
    .filter((x) => x[0] !== 'friche');
  const best = {};
  for (const [k, lon, lat, name] of [...list, ...more]) {
    const d = distance(...at, lon, lat);
    if (!best[k] || d < best[k].d) best[k] = { d, name };
  }
  const kinds = [...Object.keys(EQUIP), 'fs', 'dechet'],
    close = kinds.filter((k) => best[k]?.d <= 1000).length;
  return [
    close ? `${close} sur ${kinds.length} à moins de 1 km` : 'aucun à moins de 1 km',
    h(
      'ul',
      { class: 'mini' },
      [...Object.entries(EQUIP), ['fs', LIEUX.fs], ['dechet', LIEUX.dechet]].map(([k, e]) =>
        h(
          'li',
          {},
          h('i', { class: 'letter', style: `background:${e.color};color:#fff` }, e.text),
          h(
            'span',
            {},
            e.label,
            h(
              'small',
              {},
              best[k] && best[k].d < 9000 ? `${far(best[k].d)}${best[k].name ? `, ${best[k].name}` : ''}` : 'Aucun à moins de 9 km',
            ),
          ),
        ),
      ),
    ),
    h('p', { class: 'note' }, 'Le plus proche de chaque type, à vol d’oiseau.'),
  ];
};

/** Collèges publics de secteur : la rue vient de l'IGN, le découpage de la carte scolaire. */
async function sector([lon, lat]) {
  const p = (await json(`${GEO}/geocodage/reverse?index=address&limit=1&lon=${lon}&lat=${lat}`)).features[0]?.properties;
  if (!p?.citycode || p.distance > 200) return [];
  const road = p.street || p.name || '',
    q = `code_insee="${p.citycode}"`,
    word = keyword(road).replace(/\W/g, '');
  const { results } = await json(
    eduUrl(
      'fr-en-carte-scolaire-colleges-publics',
      `${q} and (secteur_unique="O"${word ? ` or search(type_et_libelle,"${word}")` : ''})`,
      'type_et_libelle,n_de_voie_debut,n_de_voie_fin,parite,code_rne,secteur_unique',
    ),
  );
  return sectorOf(results, road, p.housenumber);
}
const versus = (v) =>
  typeof v !== 'number'
    ? ''
    : Math.abs(v) < 1
      ? ', comme attendu'
      : `, ${plural(Math.abs(v), 'point')} ${v > 0 ? 'au-dessus' : 'au-dessous'} de l’attendu`;
/** Réussite au brevet et au bac, session la plus récente : Map(établissement → texte). */
async function exams(ids) {
  const out = new Map(),
    get = async (set, year, exam, n, rate, gap) => {
      const r = await json(
        eduUrl(set, `uai in (${ids})`, `uai,${year} as an,${n} as n,${rate} as taux,${gap} as va`) +
          `&order_by=${encodeURIComponent(`${year} desc`)}`,
      ).catch(() => ({ results: [] }));
      for (const x of r.results)
        if (!out.has(x.uai) && x.taux !== null && x.n >= 10)
          out.set(x.uai, `${exam} ${String(x.an).slice(0, 4)} : ${Math.round(x.taux)} % de réussite${versus(x.va)}`);
    };
  await Promise.all([
    get(
      'fr-en-indicateurs-valeur-ajoutee-colleges',
      'session',
      'brevet',
      'nb_candidats_g',
      'taux_de_reussite_g',
      'va_du_taux_de_reussite_g',
    ),
    get('fr-en-indicateurs-de-resultat-des-lycees-gt_v2', 'annee', 'bac', 'presents_total', 'taux_reu_total', 'va_reu_total'),
  ]);
  return out;
}
const schools = async (at) => {
  const zone = sector(at).catch(() => null);
  const { results } = await json(
    eduUrl(
      'fr-en-annuaire-education',
      `within_distance(position,geom'POINT(${at[0]} ${at[1]})',5km) and etat="OUVERT" and type_etablissement in ("Ecole","Collège","Lycée")`,
      'identifiant_de_l_etablissement as uai,nom_etablissement as nom,type_etablissement as type,statut_public_prive as statut,position',
    ) + `&order_by=${encodeURIComponent(`distance(position,geom'POINT(${at[0]} ${at[1]})')`)}`,
  );
  const list = results
    .filter((r) => r.position)
    .map((r) => ({ ...r, d: distance(...at, r.position.lon, r.position.lat) }))
    .sort((a, b) => a.d - b.d);
  const mine = await zone,
    near = [
      ['Ecole', 3],
      ['Collège', 2],
      ['Lycée', 2],
    ].flatMap(([t, n]) => list.filter((r) => r.type === t).slice(0, n));
  const far5 = (mine || []).filter((u) => !near.some((r) => r.uai === u));
  if (far5.length)
    near.push(
      ...(
        await json(
          eduUrl(
            'fr-en-annuaire-education',
            `identifiant_de_l_etablissement in (${far5.map((u) => `"${u}"`).join(',')})`,
            'identifiant_de_l_etablissement as uai,nom_etablissement as nom,type_etablissement as type,statut_public_prive as statut,position',
          ),
        ).catch(() => ({ results: [] }))
      ).results
        .filter((r) => r.position && r.type === 'Collège')
        .map((r) => ({ ...r, d: distance(...at, r.position.lon, r.position.lat) })),
    );
  if (!near.length) return ['aucune à moins de 5 km', h('p', {}, 'Aucun établissement à moins de 5 km.')];
  const ips = new Map(),
    ids = near.map((r) => `"${r.uai}"`).join(',');
  const marks = exams(ids);
  await Promise.all(
    ['fr-en-ips-ecoles-ap2022', 'fr-en-ips-colleges-ap2023'].map(async (set) => {
      // L'indice social est un complément : son absence n'empêche pas d'afficher la liste.
      const r = await json(eduUrl(set, `uai in (${ids})`, 'uai,ips,rentree_scolaire')).catch(() => ({ results: [] }));
      for (const x of r.results) {
        const o = ips.get(x.uai);
        if (!o || x.rentree_scolaire > o.y) ips.set(x.uai, { y: x.rentree_scolaire, v: Math.round(+x.ips) });
      }
    }),
  );
  const exam = await marks,
    own = near.filter((r) => mine?.includes(r.uai));
  return [
    `${{ Ecole: 'école', Collège: 'collège', Lycée: 'lycée' }[near[0].type]} à ${far(near[0].d)}`,
    own.length
      ? h(
          'p',
          {},
          h('b', {}, `Collège public de secteur : ${own.map((r) => r.nom).join(' ou ')}.`),
          own.length > 1 ? ' Le découpage officiel laisse le choix entre eux, ou dépend du numéro.' : '',
        )
      : h('p', {}, 'Collège de secteur non trouvé : demandez-le au département.'),
    h(
      'ul',
      { class: 'mini' },
      near.map((r) =>
        h(
          'li',
          {},
          h('i', { class: 'letter', style: `background:${SCHOOL[r.type]};color:#fff` }, r.type === 'Ecole' ? 'É' : r.type[0]),
          h(
            'span',
            {},
            r.nom,
            h(
              'small',
              {},
              `${far(r.d)}, ${(r.statut || '').toLowerCase()}${ips.get(r.uai)?.v ? `, indice social ${ips.get(r.uai).v}` : ''}`,
            ),
            exam.has(r.uai) && h('small', {}, exam.get(r.uai)),
          ),
        ),
      ),
    ),
    h(
      'p',
      { class: 'note' },
      'Distances à vol d’oiseau. L’indice de position sociale décrit le milieu des élèves, en moyenne autour de 105, et non la qualité de l’établissement. « L’attendu » est le résultat moyen d’établissements aux élèves comparables. Secteur donné d’après la carte scolaire publiée, à confirmer auprès du département.',
    ),
  ];
};

/** Zones d'inondation potentielles de Vigicrues : par station, la hauteur d'eau qui atteint le terrain. */
export function floodLevels(zones) {
  const low = new Map();
  for (const z of zones)
    if (z.hauteurstation > 0) {
      const k = z.lbstationhydro || 'la plus proche',
        v = z.hauteurstation / 1000;
      if (!low.has(k) || v < low.get(k)) low.set(k, v);
    }
  return [...low];
}
const risks = async (at) => {
  const four = around(at),
    rgealti = (l) =>
      json(
        `${GEO}/altimetrie/1.0/calcul/alti/rest/elevation.json?lon=${l.map((p) => p[0].toFixed(6)).join('|')}&lat=${l.map((p) => p[1].toFixed(6)).join('|')}&resource=ign_rge_alti_wld&zonly=true`,
      ).catch(() => null);
  const [flood, alt, sup] = await Promise.all([
    wfs('VIGINOND-DIFFUSION:zip', 'the_geom', at, 50, 'lbstationhydro,hauteurstation')
      .then(floodLevels)
      .catch(() => null),
    rgealti([at, ...four]),
    wfs('wfs_sup:assiette_sup_s', 'the_geom', at),
  ]);
  const z = alt?.elevations?.[0],
    tilt = alt?.elevations?.length === 5 ? slope(alt.elevations.slice(1)) : null,
    pm = new Set(sup.map((s) => String(s.suptype).toLowerCase()).filter((s) => /^pm[13]$/.test(s)));
  return [
    flood?.length
      ? 'zone inondable'
      : pm.size
        ? 'plan de prévention'
        : flood
          ? 'rien de cartographié ici'
          : 'cartes en partie indisponibles',
    z > -1000 &&
      h(
        'p',
        {},
        `Altitude du terrain : ${z.toFixed(0)} m.`,
        tilt !== null && ` ${slopeText(tilt)}, environ ${Math.round(tilt)}\u00a0% au milieu de la parcelle.`,
      ),
    flood === null
      ? h('p', {}, 'Les cartes d’inondation ne répondent pas.')
      : flood.length
        ? h(
            'p',
            {},
            h('b', {}, 'Zone inondable. '),
            `Selon les cartes de l’État, l’eau peut atteindre ce terrain ${flood.map(([st, v]) => `à partir de ${v.toFixed(1).replace('.', ',')}\u00a0m à la station ${st}`).join(', ou ')}.`,
          )
        : h('p', {}, 'Hors des zones d’inondation cartographiées par Vigicrues, qui ne couvrent qu’une partie des cours d’eau.'),
    h(
      'p',
      {},
      pm.size
        ? `Terrain couvert par un ${[...pm].map((s) => SUP[s].toLowerCase()).join(' et un ')}.`
        : 'Aucun plan de prévention des risques numérisé sur ce terrain. Cela ne prouve pas l’absence de risque.',
    ),
    h(
      'p',
      {},
      h(
        'a',
        { href: 'https://www.georisques.gouv.fr/', target: '_blank', rel: 'noopener noreferrer' },
        'Obtenir le rapport complet sur Géorisques',
      ),
    ),
  ].filter(Boolean);
};

/**
 * Rubriques de la fiche, de la plus utile à un acheteur à la plus rare. Toutes sont repliées : l'essentiel se lit sur leur titre.
 * Chaque fonction rend d'abord ce résumé, puis le détail. « later » : service lent, interrogé seulement quand on déplie.
 */
const SECTIONS = [
  { title: 'Risques et terrain', src: 'Vigicrues, IGN, Géoportail de l’urbanisme', fn: risks },
  { title: 'Urbanisme', src: 'Géoportail de l’urbanisme', fn: urbanism },
  { title: 'Énergie', src: 'ADEME', fn: energy },
  { title: 'Bâtiment', src: 'IGN et DGFiP, Anah', fn: estate },
  { title: 'Écoles', src: 'Éducation nationale', fn: schools },
  { title: 'Services', src: 'INSEE, ANCT, ADEME', fn: nearby },
  { title: 'Déplacements', src: 'IGN, ministère de l’Intérieur, Geovelo et OpenStreetMap, transport.data.gouv.fr', fn: moving },
  { title: 'Niveau de vie', src: 'INSEE', fn: area },
  { title: 'Réseau mobile', src: 'Arcep', fn: phones },
  { title: 'Champs et friches', src: 'IGN, INAO, Cerema (Cartofriches)', fn: land },
  { title: 'Permis de construire', src: 'Sitadel, ministère de la Transition écologique', fn: permitsAround, later: true },
];
const cache = new Map();
export const parcelContext = (id, at) => context(id, at, 'Autour de cette parcelle', SECTIONS);
/** Ce qu'un acheteur doit vérifier à une adresse, sans connaître la parcelle. */
export const placeContext = (at) => context(`@${at}`, at, null, SECTIONS.slice(0, 2));
/** Blocs repliables ; chacun se charge à part, une panne n'affecte pas les autres. */
function context(id, at, heading, sections) {
  if (cache.has(id)) return cache.get(id);
  const el = h('section', { class: 'context' }, heading && h('h3', {}, heading));
  for (const { title, src, fn, later } of sections) {
    const body = h('div', { class: 'body' }),
      fact = h('small', {}, later ? 'à ouvrir' : '…');
    const run = async () => {
      body.replaceChildren(
        h('p', { class: 'sub', role: 'status' }, later ? 'Chargement… Ce registre met quelques secondes à répondre.' : 'Chargement…'),
      );
      try {
        const [main, ...rest] = await fn(at, id);
        fact.textContent = main;
        body.replaceChildren(...rest.flat().filter(Boolean), h('p', { class: 'src' }, `Source : ${src}`));
      } catch (e) {
        console.warn(title, e);
        fact.textContent = 'ne répond pas';
        body.replaceChildren(
          h('p', { class: 'sub' }, 'Ce service public ne répond pas. '),
          h('button', { class: 'link', onclick: run }, 'Réessayer'),
        );
      }
    };
    const box = h('details', {}, h('summary', {}, h('span', {}, title), fact), body);
    if (later) box.addEventListener('toggle', run, { once: true });
    else run();
    el.append(box);
  }
  if (cache.size > 30) cache.delete(cache.keys().next().value);
  cache.set(id, el);
  return el;
}
