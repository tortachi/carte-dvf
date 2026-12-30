// Recherche d’adresse, de commune ou de parcelle.
import { h } from './ui.js';
import { base, json, parcelPoint } from './acces.js';
import { first } from './copie.js';
import { map, store } from './etat.js';
import { status } from './donnees.js';
import { getJson } from './depart.js';
import { depOf, of } from './pages.js';

const GEOCODE = 'https://data.geopf.fr/geocodage/search';
/* ---------- Recherche ---------- */
export async function geocode(q, index = 'address') {
  const near = map.getZoom() > 9 && { lon: map.getCenter().lng.toFixed(3), lat: map.getCenter().lat.toFixed(3) };
  const live = () => json(`${GEOCODE}?${new URLSearchParams({ q, index, limit: 6, autocomplete: 1, ...near })}`);
  const answer = await first(
    'adresses',
    async () => {
      const r = await base('adresses', 'adresse', { q, ...near });
      return r.features.length ? r : live(); // le service de l'IGN tolère mieux les fautes de frappe
    },
    live,
  );
  return answer.features.map(({ geometry, properties: p }) => ({
    center: geometry.coordinates,
    label: p.label || p.city,
    sub: p.type === 'municipality' ? `Commune, ${p.context}` : p.context || '',
    code: p.type === 'municipality' ? p.citycode : undefined,
    zoom: { municipality: 13, housenumber: 17.5, street: 16, locality: 15 }[p.type] || 14,
  }));
}
const books = new Map(); // adresses des pages, par département
/** Choix « La page de… » pour la première commune trouvée ; rien si elle a trop peu de ventes pour en avoir une. */
async function townPage(hits) {
  const town = hits.find((x) => x.code);
  if (!town) return null;
  const d = depOf(town.code);
  if (!books.has(d)) books.set(d, getJson(`prix/pages-${d}.json`));
  const book = await books.get(d);
  if (!book) books.delete(d);
  const file = book?.pages[town.code];
  return file
    ? {
        label: `La page ${of(town.label)}`,
        sub: book.sans ? 'Loyers, impôts, risques, vie sur place' : 'Prix, évolution, vie sur place',
        page: `prix/${book.dir}/${file}.html`,
      }
    : null;
}
const soon = (work, ms) => Promise.race([work, new Promise((ok) => setTimeout(ok, ms, null))]);
export function suggest(input, list, pick, communesToo = true) {
  let hits = [],
    answered = null, // saisie à laquelle « hits » répond
    sel = -1,
    timer,
    run = 0;
  const close = () => {
    clearTimeout(timer);
    run++; // une recherche en route ne doit pas rouvrir la liste
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    sel = -1;
  };
  const show = (title) => {
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    list.replaceChildren(
      ...(title ? [h('li', { class: 'title', 'aria-hidden': 'true' }, title)] : []),
      ...(hits.length
        ? hits.map((x, i) =>
            h(
              'li',
              {
                role: 'option',
                id: `${list.id}-${i}`,
                'aria-selected': String(i === sel),
                onpointerdown: (e) => {
                  e.preventDefault();
                  close();
                  pick(x);
                },
              },
              x.label,
              h('small', {}, x.sub),
            ),
          )
        : [h('li', { 'aria-disabled': 'true' }, 'Aucune adresse trouvée. Vérifiez l’orthographe ou ajoutez la commune.')]),
    );
    if (sel >= 0) input.setAttribute('aria-activedescendant', `${list.id}-${sel}`);
    else input.removeAttribute('aria-activedescendant');
  };
  const search = async () => {
    const q = input.value.trim(),
      me = ++run;
    hits = []; // la réponse d'avant ne vaut plus : Entrée ne doit pas la reprendre
    answered = q;
    if (!q && communesToo) {
      hits = store.get('recent');
      sel = -1;
      return hits.length ? show('Recherches récentes') : close();
    }
    if (q.length < 3) return close();
    const id = q.replace(/\s/g, '').toUpperCase();
    if (communesToo && /^(\d{2}|2[AB])\d{6}[\dA-Z]{2}\d{4}$/.test(id)) {
      let at;
      try {
        at = await parcelPoint(id);
      } catch {
        if (me !== run) return;
        close();
        return status('La recherche de parcelle ne répond pas. Réessayez dans un instant.');
      }
      if (me !== run) return; // la saisie a changé entre-temps
      hits = at ? [{ center: at, label: `Parcelle ${id}`, sub: 'Référence cadastrale', zoom: 18, parcel: id }] : [];
    } else
      try {
        const res = await geocode(q);
        if (me !== run) return;
        hits = communesToo ? res : res.filter((x) => x.zoom !== 13);
        if (communesToo) {
          // Attendu un court instant, pour figurer sous la commune ; plus tard, en fin de liste : rien ne bouge sous le doigt.
          const work = townPage(res),
            page = await soon(work, 400);
          if (me !== run) return;
          if (page) hits.splice(hits.findIndex((x) => x.code) + 1, 0, page);
          else
            work.then((late) => {
              if (!late || me !== run || list.hidden) return;
              hits.push(late);
              show();
            });
        }
      } catch {
        if (me !== run) return;
        close();
        return status('La recherche d’adresse ne répond pas. Réessayez dans un instant.');
      }
    if (me === run) {
      sel = -1;
      show();
    }
  };
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(search, 220);
  });
  input.addEventListener('blur', close);
  if (communesToo)
    input.addEventListener('focus', () => {
      input.select();
      if (!input.value.trim()) search();
    });
  input.addEventListener('keydown', async (e) => {
    if (e.key === 'Escape') {
      // Le navigateur viderait le champ, et ce changement rouvrirait la liste. Un premier appui la ferme, un second efface.
      if (!list.hidden) e.preventDefault();
      else if (communesToo) {
        e.preventDefault();
        input.value = '';
      }
      return close();
    }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && hits.length && !list.hidden) {
      e.preventDefault();
      sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length;
      show();
    }
    if (e.key === 'Enter' && (communesToo || sel >= 0)) {
      e.preventDefault();
      clearTimeout(timer);
      if (list.hidden || !hits.length || answered !== input.value.trim()) await search();
      const x = hits[Math.max(0, sel)];
      if (x) {
        close();
        pick(x);
      }
    }
  });
  if (document.activeElement === input && input.value.trim()) search(); // tapé avant que la page ait fini de démarrer
}
