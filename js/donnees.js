// Chargement des ventes et des données nationales.
import {
  boxOf,
  breaks,
  communesIn,
  frameOf,
  LOCAL_ZOOM,
  matches,
  MAX_COMMUNES,
  merged,
  mergeSales,
  partsIn,
  salesUrl,
  tilesIn,
  unpackSales,
  usable,
  SLOW,
} from './core.js';
import { getJson, reader } from './depart.js';
import { $, h } from './ui.js';
import { Indicators } from './indicators.js';
import { addressAt } from './acces.js';
import { unsoldAt } from './couverture.js';
import { depOf } from './pages.js';
import { isLocal, map, state } from './etat.js';
import { drawSales, paintNational } from './carte.js';
import { render } from './panneau.js';
import { controls } from './commandes.js';

const THIS_YEAR = new Date().getFullYear();
export let YEARS = Array.from({ length: 6 }, (_, i) => THIS_YEAR - 5 + i);
export const communes = new Map(); // code → { name, cut, parts, sales, status }
export let stats = null,
  all = [],
  filtered = [],
  scale = null,
  indic = null,
  deps = null;
export const themed = () => (state.theme === 'tend' ? !!stats?.evo : state.theme !== 'prix' && indic?.has(state.theme));

/* ---------- Données ---------- */
reader.onanswer = (data) => {
  const c = communes.get(data.key);
  if (!c?.parts.has(data.part)) return;
  if (data.pack || data.error) {
    try {
      if (data.error) throw new Error(data.error);
      settle(c, data.part, 'ready', data.pack.none ? [] : unpackSales(data.pack));
    } catch (e) {
      settle(c, data.part, 'error');
      console.warn(data.key, e);
    }
  } else {
    c.cut = null;
    c.parts.clear();
    ask(data.key, c, '');
  } // site republié depuis l'arrivée : le fichier entier fait foi
  refreshData();
};
/** Le lecteur s'est arrêté : ce qu'on attendait de lui ne viendra plus, « Réessayer » le relance. */
reader.onlost = () => {
  for (const c of communes.values()) for (const [part, p] of c.parts) if (p.status === 'loading') settle(c, part, 'error');
  refreshData();
};
/** Une commune est lue d'un bloc, ou par quartiers si elle est grande : ses ventes sont celles des morceaux déjà reçus. */
function settle(c, part, status, sales = []) {
  c.parts.set(part, { status, sales });
  const l = [...c.parts.values()];
  c.status = ['loading', 'error'].find((s) => l.some((p) => p.status === s)) ?? 'ready';
  if (status === 'ready') c.sales = l.flatMap((p) => p.sales);
}
function ask(code, c, part) {
  settle(c, part, 'loading');
  reader.ask({ key: code, part, url: salesUrl(code, part, document.baseURI) });
}
function load({ code, name, cut }, box) {
  if (!communes.has(code)) communes.set(code, { name, cut, sales: [], status: 'ready', parts: new Map() });
  const c = communes.get(code);
  c.used = Date.now();
  for (const part of partsIn(code, c.cut, box, state.parcel)) if ((c.parts.get(part)?.status ?? 'error') === 'error') ask(code, c, part);
}
/** Une vente de la parcelle ouverte peut se trouver dans un autre quartier : on le lit aussi. */
export function loadParcel() {
  for (const code of active) load({ code }, [1, 1, 0, 0]);
}
const tiles = new Map();
/** Communes ayant des ventes dans un cadre, d'après l'index du site : inutile d'attendre la carte. */
async function communesAt(box) {
  const parts = await Promise.all(
    tilesIn(box).map((k) => {
      if (!tiles.has(k))
        tiles.set(
          k,
          fetch(`data/index/${k}.json`, { signal: AbortSignal.timeout(SLOW) })
            .then((r) => {
              if (r.status === 404) return {};
              if (!r.ok) throw new Error(`HTTP ${r.status}`);
              return r.json();
            })
            .catch((e) => {
              tiles.delete(k);
              throw e;
            }),
        );
      return tiles.get(k);
    }),
  );
  return communesIn(parts, box);
}
/** Cadre affiché par la carte [ouest, sud, est, nord]. */
export const frame = () => {
  const b = map.getBounds();
  return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
};
/** Cadre qu'aura la carte à une position donnée : on charge les ventes pendant le déplacement. */
function frameAt([lon, lat], zoom) {
  const { clientWidth, clientHeight } = map.getContainer();
  return frameOf([lon, lat], zoom, clientWidth, clientHeight);
}
export function prepare(center, zoom) {
  if (zoom < LOCAL_ZOOM) return;
  const box = frameAt(center, zoom);
  communesAt(box)
    .then((l) => l.slice(0, MAX_COMMUNES).forEach((c) => load(c, box)))
    .catch(() => {});
}
export let unread = false; // la liste des communes affichées n'a pas pu être lue
let outlines = []; // contours des départements
let active = [],
  zoned = [],
  scan = 0,
  more = false;
/** Charge ce que montre la carte. Un cadre plus large (reach) étend la lecture des mêmes communes. */
export async function loadVisible(reach) {
  const run = ++scan;
  if (!isLocal()) {
    active = [];
    scanned = true;
    $('progress').hidden = true;
    if (state.tab !== 'estimer') render();
    return;
  }
  const box = frame(),
    zone = state.zone && boxOf(state.zone);
  let found;
  try {
    // La zone dessinée garde ses ventes même quand la carte s'en éloigne.
    const [here, there] = await Promise.all([communesAt(box), zone ? communesAt(zone) : []]);
    if (run !== scan) return;
    found = here;
    zoned = there.slice(0, MAX_COMMUNES);
  } catch (e) {
    console.warn(e);
    if (run !== scan) return;
    scanned = unread = true;
    // Pendant un tracé, la consigne et son bouton « Terminer » restent : le chargement reprend une fois la zone fermée.
    if (state.drawing || state.picking) return render();
    status('Les ventes n’ont pas pu être chargées. Vérifiez votre connexion.', 'Réessayer', () => {
      status(null);
      loadVisible();
    });
    return render();
  }
  unread = false;
  more = found.length > MAX_COMMUNES;
  const codes = found.slice(0, MAX_COMMUNES),
    before = active.join();
  codes.forEach((c) => load(c, reach ? merged(box, reach) : box));
  zoned.forEach((c) => load(c, zone));
  active = [...new Set([...codes, ...zoned].map((c) => c.code))];
  state.place = found[0] ? { code: found[0].code, name: found[0].name } : null;
  if (communes.size > 40)
    [...communes]
      .filter(([c]) => !active.includes(c))
      .sort((a, b) => a[1].used - b[1].used)
      .slice(0, communes.size - 40)
      .forEach(([c]) => communes.delete(c));
  scanned = true;
  reportLoading();
  // L'échelle de couleurs ne porte que sur les communes affichées, et sur leurs quartiers déjà lus.
  if (active.join() !== before) refreshData();
  else if (state.tab !== 'estimer') render();
  if (!found.length) beyondSales(run);
}
/** Département d'un point où les ventes ne sont pas publiées ; null ailleurs. */
export const unsoldDep = async (at) => {
  await national();
  return unsoldAt(at, outlines);
};
/** Alsace, Moselle, Mayotte, ou petite île sans vente : aucune vente ne nomme la commune affichée, on la demande à l'IGN. */
async function beyondSales(run) {
  const { lng, lat } = map.getCenter(),
    at = [lng, lat],
    dep = await unsoldDep(at);
  if (run !== scan) return;
  if (dep) {
    state.place = { code: dep, name: deps[dep].name, unsold: true };
    render();
  }
  const p = await addressAt(at).catch(() => null);
  if (!p?.citycode?.startsWith(dep ?? '') || run !== scan) return;
  state.place = { code: p.citycode, name: p.city, unsold: !!dep };
  render();
}
/** Une partie au moins des ventes affichées n'a pas pu être lue : « aucune vente » serait faux. */
export const unreadable = () => isLocal() && (unread || visible().some((c) => c.status === 'error'));
export const visible = () => active.map((c) => communes.get(c)).filter(Boolean);
function reportLoading() {
  const list = visible(),
    busy = list.filter((c) => c.status === 'loading'),
    bad = list.filter((c) => c.status === 'error');
  $('progress').hidden = !busy.length;
  if (state.drawing || state.picking) return;
  if (busy.length) status(null);
  else if (bad.length)
    status(
      `Les ventes de ${bad
        .map((c) => c.name)
        .slice(0, 3)
        .join(', ')} n’ont pas pu être chargées.`,
      'Réessayer',
      () => {
        loadVisible();
      },
    );
  else if (more)
    status(`Seules les ${MAX_COMMUNES} communes les plus proches du centre sont affichées.`, 'Zoomer', () =>
      map.easeTo({ zoom: map.getZoom() + 1 }),
    );
  else status(null);
}
export function status(text, action, fn) {
  const el = $('status');
  el.hidden = !text;
  clearTimeout(status.timer);
  if (text && !action)
    status.timer = setTimeout(() => {
      el.hidden = true;
    }, 7000);
  if (text) el.replaceChildren(text, action ? h('button', { onclick: fn }, action) : '');
}

let queued,
  scanned = false;
/** La carte a bougé : les communes affichées sont à revoir. */
export function rescan() {
  scanned = false;
  loadVisible();
}
export const waiting = () => isLocal() && (!scanned || visible().some((c) => c.status === 'loading'));
function refreshData() {
  reportLoading();
  // Une grande ville arrive par morceaux : tant qu'il en manque, on ne recalcule que de temps en temps.
  const partial = waiting();
  if (partial && queued) return;
  clearTimeout(queued);
  queued = setTimeout(
    () => {
      queued = null;
      all = mergeSales(visible().map((c) => c.sales));
      refresh();
      if (!waiting()) national();
    },
    partial ? 600 : 20,
  );
}

/** Recalcule filtre, échelle de couleurs, carte et panneau. */
export function refresh() {
  const base = all.filter((s) => matches(s, state.f));
  state.base = base;
  scale = breaks(base.filter(usable).map((s) => s.ppm2));
  const { ppmMin: lo, ppmMax: hi } = state.f;
  filtered =
    lo == null && hi == null ? base : base.filter((s) => s.ppm2 !== null && (lo == null || s.ppm2 >= lo) && (hi == null || s.ppm2 < hi));
  if (!isLocal()) {
    drawSales();
    paintNational();
    if (!typing()) render();
    return;
  }
  // Les chiffres d'abord : dessiner des milliers de points prend plus longtemps.
  if (!typing()) render();
  const mine = ++drawing,
    draw = () => {
      if (mine === drawing) {
        drawing++;
        drawSales();
        paintNational();
        if (all.length || !waiting()) arrived();
      }
    };
  requestAnimationFrame(() => setTimeout(draw));
  setTimeout(draw, 200); // le second pour un onglet en arrière-plan
}
let drawing = 0,
  arrived;
/** Les premières ventes sont affichées, ou n'arrivent pas assez vite pour faire attendre le fond de carte. */
export const firstSales = new Promise((ok) => {
  arrived = ok;
});
/** Quelqu'un remplit le formulaire d'estimation : le redessiner couperait sa saisie. */
const typing = () => state.tab === 'estimer' && !state.parcel && $('view').contains(document.activeElement);
/* Données nationales : chacune n'est demandée qu'au moment où un écran en a besoin. */
const jobs = [];
const once = (fn) => {
  let p;
  jobs.push(() => {
    p = null;
  });
  return () => (p ??= fn());
};
/** Une donnée manque : on propose de tout redemander. Sur une ville, elle est secondaire et sera redemandée au besoin. */
function failed(text) {
  const again = () => {
    jobs.forEach((reset) => reset());
  };
  if (isLocal() && state.tab !== 'commune') again();
  else
    status(text, 'Réessayer', () => {
      again();
      status(null);
      paintNational();
      render();
    });
}
const repaint = () => {
  paintNational();
  if (typing()) return;
  if (!isLocal() || (state.tab !== 'estimer' && !state.parcel)) render();
};
export const national = once(async () => {
  const [read, dg] = await Promise.all([getJson('data/stats.json'), getJson('data/departements.json')]),
    st = Array.isArray(read?.years) ? read : null; // un fichier abîmé vaut un fichier absent
  stats = st;
  if (!st || !dg) failed('Les prix par département ne répondent pas.');
  if (st) {
    YEARS = st.years;
    controls.grid();
  }
  if (dg) {
    outlines = dg.features;
    deps = Object.fromEntries(
      dg.features.map((f) => {
        const [w, s, e, n] = boxOf(f.geometry.coordinates);
        return [
          f.properties.code_insee,
          {
            name: f.properties.nom_officiel,
            box: [
              [w, s],
              [e, n],
            ],
          },
        ];
      }),
    );
  }
  repaint();
});
export const towns = once(async () => {
  const [com] = await Promise.all([getJson('data/stats-com.json'), national()]);
  if (stats && com) stats.com = com;
  else if (!com) failed('Les prix par commune ne répondent pas.');
  repaint();
});
export const trends = once(async () => {
  const [evo] = await Promise.all([getJson('data/evolution.json'), national()]);
  if (stats && evo) stats.evo = evo;
  else if (state.theme === 'tend') failed('L’évolution des prix ne répond pas.');
  repaint();
});
/** Indicateurs : le résumé national d'abord, puis le département ou le thème affiché, jamais toute la France. */
export const indicators = once(async () => {
  const raw = await getJson('data/indicateurs/resume.json');
  if (raw) indic = new Indicators(raw, null);
  else failed('Les indicateurs communaux ne répondent pas.');
  repaint();
});
const parts = new Map(),
  missing = new Set();
jobs.push(() => {
  parts.clear();
  missing.clear();
});
function part(name, put) {
  if (!parts.has(name))
    parts.set(
      name,
      Promise.all([getJson(`data/indicateurs/${name}.json`), indicators()]).then(([d]) => {
        if (d && indic) put(d);
        else {
          missing.add(name);
          failed('Les indicateurs communaux ne répondent pas.');
        }
        repaint();
      }),
    );
}
const pasts = new Map(); // département → habitants par recensement
/** Population d'un département depuis 1876 : null tant qu'elle se lit, ou si elle manque. Elle n'est qu'un plus : son absence ne se dit pas. */
export function pastOf(code) {
  const d = depOf(code);
  if (!pasts.has(d)) {
    pasts.set(d, null);
    getJson(`data/population/${d}.json`).then((x) => {
      pasts.set(d, x);
      if (x) repaint();
    });
  }
  return pasts.get(d);
}
/** Valeurs d'un thème pour toutes les communes, pour colorier la carte. */
export const column = (key) =>
  part(`t-${key}`, (d) => {
    indic.columns[key] = d;
  });
/** Portrait d'une commune : prêt (true), en route (null) ou indisponible (false). */
export function portrait(code) {
  const d = `d-${depOf(code)}`;
  part(d, (x) => indic.add(d, x));
  return indic?.loaded.has(d) || (missing.has(d) ? false : null);
}
