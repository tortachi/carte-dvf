// Mémoire de l'appareil : biens enregistrés, recherches, record du jeu. Module sans dépendance, pour rester léger partout.
export const store = {
  get(k) {
    try {
      return JSON.parse(localStorage.getItem(k)) || [];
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
