// Carnet de l'acheteur : biens enregistrés, notes de visite, sauvegarde dans un fichier. Tout reste sur l'appareil.
import { eur } from './ui.js';

export const STAGES = ['À contacter', 'Visite prévue', 'Visité', 'Offre faite', 'Écarté'];
export const VIEWS = ['Coup de cœur', 'Intéressant', 'Hésitant', 'Non'];
export const MAX = 200;
const NOTE = 4000;

/** Garde d'un bien ce qui est valable, et rien d'autre : le fichier peut avoir été modifié ou venir d'ailleurs. */
export function clean(x) {
  if (!x || typeof x !== 'object' || !/^[\dAB]{5}[\dA-Z]{9}$/.test(x.id) || typeof x.label !== 'string') return null;
  const at = Array.isArray(x.at) ? x.at.slice(0, 2).map(Number) : [];
  if (at.length !== 2 || !(Math.abs(at[0]) <= 180 && Math.abs(at[1]) <= 90)) return null;
  const asked = Math.round(+x.asked);
  return {
    id: x.id,
    label: x.label.slice(0, 200),
    at,
    ...(STAGES.includes(x.stage) && { stage: x.stage }),
    ...(VIEWS.includes(x.view) && { view: x.view }),
    ...(asked > 0 && asked < 1e9 && { asked }),
    ...(typeof x.note === 'string' && x.note.trim() && { note: x.note.slice(0, NOTE) }),
    ...(Number.isFinite(x.t) && x.t > 0 && { t: x.t }), // dernière modification
  };
}
export const annotated = (x) => !!(x && (x.stage || x.view || x.asked || x.note));
/** Résumé d'une ligne : « Visité, intéressant, demandé 250 000 € ». */
export const summary = (x) => {
  const s = [x.stage, x.view, x.asked && `demandé ${eur(x.asked)}`].filter(Boolean).join(', ').toLowerCase();
  return s && s[0].toUpperCase() + s.slice(1);
};
/** Réunit deux carnets ; pour un même bien, la fiche modifiée en dernier l'emporte. */
export function merge(mine, other) {
  const by = new Map(mine.map((x) => [x.id, x]));
  let added = 0,
    updated = 0;
  for (const x of other) {
    const old = by.get(x.id);
    if (!old) {
      if (by.size >= MAX) continue;
      added++;
    } else if ((x.t ?? 0) > (old.t ?? 0)) updated++;
    else continue;
    by.set(x.id, x);
  }
  return { list: [...by.values()], added, updated };
}
export const toFile = (list) => JSON.stringify({ format: 'au-m2-carnet', version: 1, biens: list.map(clean).filter(Boolean) }, null, 1);
/** Biens d'un fichier de sauvegarde ; une erreur dit pourquoi il ne convient pas. */
export function fromFile(text) {
  let d;
  try {
    d = JSON.parse(text);
  } catch {
    throw new Error('Ce fichier n’est pas une sauvegarde de vos biens.');
  }
  if (d?.format !== 'au-m2-carnet' || !Array.isArray(d.biens)) throw new Error('Ce fichier n’est pas une sauvegarde de vos biens.');
  const list = d.biens.slice(0, MAX).map(clean).filter(Boolean);
  if (!list.length) throw new Error('Cette sauvegarde ne contient aucun bien.');
  return list;
}
