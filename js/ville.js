// Page d'une commune : le bouton « Partager une image », seul élément de la page qui ait besoin de JavaScript.
import { imageButton, townImage } from './partager.js';

const actions = document.querySelector('.actions'),
  [button, said] = imageButton(() => townImage(document));
actions.append(button);
actions.after(said);
