// Nouvelles ventes près des biens enregistrés : ce que la dernière publication de l'État a ajouté. Tout est comparé sur l'appareil.
import { distance, KIND_LABEL, readPacked, salesUrl, unpackSales } from './core.js';
import { store } from './memoire.js';
import { day, eur, eurm2, far, h, m2, plural } from './ui.js';

export const NEAR = 300;
const KEPT = 400, // ventes retenues par bien, les plus récentes : assez pour un quartier dense, sans remplir la mémoire
  SHOWN = 20,
  TOWNS = 30; // communes lues par visite

/** Empreinte courte d'un texte. */
export function mark(text) {
  let n = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) n = Math.imul(n ^ text.charCodeAt(i), 0x01000193);
  return (n >>> 0).toString(36);
}
/** Les numéros de vente changent à chaque publication : une vente se reconnaît à sa date, son prix et sa parcelle. */
const markOf = (s) => mark(`${s.date}|${s.price}|${[...s.parcels].sort()[0]}`);

/**
 * Suivi d'un bien après lecture des ventes de sa commune. La première fois, tout est tenu pour connu ;
 * ensuite, une vente jamais vue est nouvelle, même ancienne : l'administration en publie certaines avec un an de retard.
 */
export function survey({ id, at }, sales, old, edition) {
  const near = [...new Map(sales.filter((s) => s.lon !== null && distance(...at, s.lon, s.lat) <= NEAR).map((s) => [markOf(s), s]))]
      .sort(([, a], [, b]) => (a.date < b.date ? 1 : -1))
      .slice(0, KEPT),
    start = () => ({ id, e: edition, cut: near.length === KEPT ? near.at(-1)[1].date : '', known: near.map(([m]) => m), fresh: [], n: 0 });
  if (!old) return start();
  const known = new Set(old.known),
    fresh = near.filter(([m, s]) => s.date > old.cut && !known.has(m));
  // Presque tout est nouveau : ce sont les parcelles qui ont changé de numéro, pas le quartier qui s'est vendu.
  if (fresh.length > Math.max(10, known.size * 0.6)) return start();
  return {
    ...old,
    e: edition,
    n: fresh.length,
    marks: fresh.map(([m]) => m),
    fresh: fresh.slice(0, SHOWN).map(([, s]) => ({ date: s.date, price: s.price, kind: s.kind, area: s.area, ppm2: s.note ? null : s.ppm2, parcel: s.parcel, at: [s.lon, s.lat], far: Math.round(distance(...at, s.lon, s.lat)) })), // prettier-ignore
  };
}
/** Une fois vues, ces ventes sont connues. */
export const seen = ({ marks = [], ...x }) => ({ ...x, known: [...x.known, ...marks], fresh: [], n: 0 });

async function salesOf(code) {
  const r = await fetch(salesUrl(code, '', document.baseURI), { signal: AbortSignal.timeout(30000) });
  if (r.status === 404) return [];
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return unpackSales(await readPacked(r));
}
const put = (x) => store.set('voisines', [...store.get('voisines').filter((o) => o.id !== x.id), x]);
let running = null;
/** Lit les communes des biens que la dernière publication n'a pas encore comparés. « changed » est appelé s'il y a du nouveau. */
export function follow(changed, load = salesOf) {
  running ??= (async () => {
    const saved = store.get('saved');
    // Un bien retiré n'est plus suivi.
    const all = store.get('voisines'),
      mine = all.filter((o) => saved.some((x) => x.id === o.id));
    if (mine.length < all.length) store.set('voisines', mine);
    if (!saved.length) return;
    const r = await fetch('data/stats.json', { signal: AbortSignal.timeout(30000) }),
      edition = mark(JSON.stringify(await r.json())), // les chiffres par département changent à chaque publication
      late = saved.filter((x) => mine.find((o) => o.id === x.id)?.e !== edition);
    for (const code of [...new Set(late.map((x) => x.id.slice(0, 5)))].slice(0, TOWNS)) {
      try {
        const sales = await load(code);
        for (const x of late.filter((o) => o.id.startsWith(code))) {
          // Relu à chaque fois : le bien a pu être retiré, ou ses ventes vues, pendant la lecture.
          if (!store.get('saved').some((o) => o.id === x.id)) continue;
          const next = survey(x, sales, store.get('voisines').find((o) => o.id === x.id), edition); // prettier-ignore
          if (put(next) && next.n) changed();
        }
      } catch (e) {
        console.warn('Ventes voisines', code, e); // réessayé à la prochaine visite
      }
    }
  })()
    .catch((e) => console.warn('Ventes voisines', e))
    .finally(() => (running = null));
  return running;
}
/** Sous un bien de la liste : ses nouvelles ventes voisines, ou rien. */
export function freshSales(id, open, changed) {
  const x = store.get('voisines').find((o) => o.id === id);
  if (!x?.n) return null;
  return h(
    'details',
    { class: 'fresh' },
    h('summary', {}, `${plural(x.n, 'nouvelle vente', 'nouvelles ventes')} à moins de ${NEAR} m`),
    h(
      'ul',
      {},
      x.fresh.map((s) =>
        h(
          'li',
          {},
          h(
            'button',
            { class: 'link', onclick: () => open(s) },
            [KIND_LABEL[s.kind], s.area && m2(s.area), eur(s.price)].filter(Boolean).join(', '),
          ),
          h('small', {}, [day(s.date), s.ppm2 && eurm2(s.ppm2), `à ${far(s.far)}`].filter(Boolean).join(', ')),
        ),
      ),
    ),
    x.n > x.fresh.length && h('small', {}, `Les ${x.fresh.length} plus récentes.`),
    h(
      'button',
      {
        class: 'link',
        onclick: () => {
          put(seen(x));
          changed();
        },
      },
      'J’ai vu ces ventes',
    ),
  );
}
