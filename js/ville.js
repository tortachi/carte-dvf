// Page d'une commune : le bouton « Partager une image », et l'explication de chaque chiffre. Le reste se lit sans JavaScript.
import { imageButton, townImage } from './partager.js';

if (document.getElementById('image')) {
  const actions = document.querySelector('.actions'),
    [button, said] = imageButton(() => townImage(document));
  actions.append(button);
  actions.after(said);
}
// Les explications ne sont lues que si une rubrique s'ouvre, ou l'a été avant l'arrivée de ce script.
const folds = document.querySelector('.folds');
async function explain() {
  const [{ explainAll }, { EXTRA, THEMES }] = await Promise.all([import('./comprendre.js'), import('./indicators.js')]);
  explainAll(folds, [...Object.values(THEMES), ...Object.values(EXTRA)]);
}
if (folds?.querySelector('[open]')) explain();
else folds?.addEventListener('toggle', explain, { capture: true, once: true }); // « toggle » ne remonte pas : il est pris au passage
