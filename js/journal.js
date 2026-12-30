// Journal des pannes : une ligne par échec dans la console du navigateur, toujours de la même forme. Rien n'est envoyé.
/** « where » : ce qui a échoué. D'une adresse, seul le service est gardé : la suite peut contenir une adresse saisie. */
export const trace = (where, e) => console.warn(`[Au m²] ${String(where).split('?')[0]} : ${e?.message ?? e}`);
