// Mémoire de l'appareil : biens enregistrés, recherches, record du jeu. Module sans dépendance, pour rester léger partout.
/** Ce qu'une ligne de chaque liste doit avoir pour servir : une donnée abîmée est écartée, elle bloquerait la page à chaque visite. */
const place = (at) => Array.isArray(at) && at.length === 2 && at.every(Number.isFinite),
  SHAPES = {
    saved: (x) => typeof x.id === 'string' && typeof x.label === 'string' && place(x.at),
    recent: (x) => typeof x.label === 'string' && place(x.center) && Number.isFinite(x.zoom),
    voisines: (x) => typeof x.id === 'string' && Array.isArray(x.known) && Array.isArray(x.fresh) && Number.isFinite(x.n),
    risques: (x) => typeof x.k === 'string' && 'd' in x,
  };
export const store = {
  /** Une liste, vide au besoin ; ou un nombre, pour le record du jeu. */
  get(k) {
    try {
      const v = JSON.parse(localStorage.getItem(k));
      if (Number.isFinite(v)) return v;
      return Array.isArray(v) ? v.filter((x) => x && typeof x === 'object' && (SHAPES[k]?.(x) ?? true)) : [];
    } catch {
      return [];
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
      return true;
    } catch {
      return false;
    }
  },
};
export const isSaved = (id) => store.get('saved').some((x) => x.id === id);
