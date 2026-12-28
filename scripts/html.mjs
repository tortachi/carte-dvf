// Écriture des pages fixes : texte sans danger et tableaux.
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const cell = (v, f) => (v === null ? '<span class="none">trop peu de ventes</span>' : f(v));
/** « rows » : [titre de ligne, valeurs…], déjà en HTML. */
export const table = (head, rows, cls = '') =>
  `<div class="scroll"><table${cls && ` class="${cls}"`}><thead><tr>${head.map((x) => `<th scope="col">${x}</th>`).join('')}</tr></thead><tbody>${rows.map(([a, ...r]) => `<tr><th scope="row">${a}</th>${r.map((x) => `<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
