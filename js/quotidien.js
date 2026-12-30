// Rubriques de la fiche sur la vie de tous les jours : écoles, services, déplacements.
import { distance, tilesIn } from './core.js';
import { equipment, GEO, json, lanes, SCHOOL, tileLists } from './acces.js';
import { schoolsAround } from './ecoles.js';
import { EQUIP } from './equip.js';
import { crashes, LIEUX, lowEmission, surface, toLine } from './autour.js';
import { far, h, n0, plural } from './ui.js';
import * as points from './points.js';

export const schools = async (at, id, mark) => {
  const { near, mine } = await schoolsAround(at);
  mark(points.school(near));
  if (!near.length) return ['aucune à moins de 5 km', h('p', {}, 'Aucun établissement à moins de 5 km.')];
  const own = near.filter((r) => mine?.includes(r.uai));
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
            h('small', {}, `${far(r.d)}, ${(r.statut || '').toLowerCase()}${r.ips ? `, indice social ${r.ips}` : ''}`),
            r.exam && h('small', {}, r.exam),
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

export const nearby = async (at, id, mark) => {
  const list = await equipment(tilesIn([at[0] - 0.14, at[1] - 0.09, at[0] + 0.14, at[1] + 0.09]));
  const more = (await tileLists('lieux', tilesIn([at[0] - 0.14, at[1] - 0.09, at[0] + 0.14, at[1] + 0.09])).catch(() => []))
    .flat()
    .filter((x) => x[0] !== 'friche');
  // Pas un seul équipement à 10 km à la ronde : la base ne couvre pas ce territoire (Mayotte).
  if (!list.length) return ['non recensés ici', h('p', {}, 'L’INSEE ne situe pas les commerces et services de ce territoire.')];
  const best = {};
  for (const [k, lon, lat, name] of [...list, ...more]) {
    const d = distance(...at, lon, lat);
    if (!best[k] || d < best[k].d) best[k] = { d, name };
  }
  const kinds = [...Object.keys(EQUIP), 'fs', 'dechet'],
    close = kinds.filter((k) => best[k]?.d <= 1000).length;
  mark(points.services(close, kinds.length));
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

let drawnBy = null; // boutons dont la zone est sur la carte : fonction qui les relâche
let heard = false;
/** Une seule écoute pour toutes les fiches : une par fiche les garderait toutes en mémoire. */
function hear() {
  if (heard) return;
  heard = true;
  document.addEventListener('trajet', ({ detail }) => {
    if (detail) return;
    drawnBy?.();
    drawnBy = null;
  });
}
/** Dessine sur la carte la zone accessible en 15 minutes, ou l'efface. */
function reach(at) {
  const out = h('p', { class: 'sub', role: 'status' }),
    modes = [
      ['pedestrian', 'À pied'],
      ['car', 'En voiture'],
    ];
  let on = null,
    run = 0;
  hear();
  const release = () => {
    on = null;
    run++;
    out.textContent = '';
    buttons.forEach((b) => b.setAttribute('aria-pressed', 'false'));
  };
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
          if (drawnBy !== release) drawnBy?.();
          drawnBy = release;
          out.textContent = 'Calcul en cours…';
          try {
            const { geometry } = await json(
              `${GEO}/navigation/isochrone?resource=bdtopo-valhalla&point=${at.join()}&costType=time&costValue=15&timeUnit=minute&profile=${mode}&crs=EPSG:4326&geometryFormat=geojson`,
            );
            if (mine !== run) return;
            if (out.isConnected === false) return release(); // fiche quittée entre-temps : sa zone n'a plus lieu d'être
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

export const moving = async (at, id, mark) => {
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
  mark(points.streets(n, near?.[0]), !!n);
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
