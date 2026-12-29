// Ce que veut dire un chiffre : on touche son nom, l'explication s'ouvre juste dessous.
import { h } from './ui.js';

const line = (r, wide) => h('tr', { class: 'why' }, h('td', { colspan: wide }, `${r.note} Source\u00a0:\u00a0${r.src}.`));

/** Bouton portant le nom d'un chiffre. « r » : { label, note, src } ; « open » : noms déjà ouverts, gardés quand le tableau se redessine. */
export function explained(r, open = new Set()) {
  return h(
    'button',
    {
      type: 'button',
      class: 'ask',
      'aria-expanded': String(open.has(r.label)),
      onclick: (e) => {
        const button = e.currentTarget,
          row = button.closest('tr'),
          shown = row.nextElementSibling?.classList.contains('why');
        if (shown) row.nextElementSibling.remove();
        else row.after(line(r, row.children.length));
        open[shown ? 'delete' : 'add'](r.label);
        button.setAttribute('aria-expanded', String(!shown));
      },
    },
    r.label,
  );
}
/** L'explication d'une ligne déjà ouverte, ou rien. */
export const told = (r, open, wide) => (open.has(r.label) ? line(r, wide) : null);

/** Pages des communes : les noms, écrits d'avance dans la page, deviennent des boutons. */
export function explainAll(root, figures) {
  const by = new Map(figures.map((f) => [f.label, f]));
  for (const th of root.querySelectorAll('tbody th')) {
    const text = th.firstChild,
      figure = by.get(text?.textContent.trim());
    if (figure?.note && text.nodeType === 3) text.replaceWith(explained(figure), ' ');
  }
}
