// Bouton « Partager une image ». Module sans dépendance : le dessin (image.js) n'est lu qu'au premier appui.
/** Rend le bouton et la phrase qui lui répond ; « make » rend [carte, nom]. */
export function imageButton(make) {
  const said = document.createElement('p'),
    btn = document.createElement('button');
  said.className = 'note';
  said.setAttribute('role', 'status');
  btn.type = 'button';
  btn.className = 'btn';
  btn.textContent = 'Partager une image';
  btn.onclick = async () => {
    btn.disabled = true;
    try {
      const { share } = await import('./image.js');
      said.textContent = await share(...(await make()));
    } catch (e) {
      console.warn('Image', e);
      said.textContent = 'L’image n’a pas pu être créée. Réessayez.';
    }
    btn.disabled = false;
  };
  return [btn, said];
}
/** Image d'une commune, d'après les chiffres écrits dans sa page (scripts/build-pages.mjs). */
export async function townImage(page) {
  const { at, ...card } = JSON.parse(page.getElementById('image').textContent),
    { address, spot } = await import('./image.js');
  if (at) {
    const r = await fetch(new URL('../explorer/carte.json', import.meta.url), { signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const map = await r.json();
    card.map = { ...map, ...spot(map, ...at) };
  }
  return [{ ...card, link: address('') }, card.title];
}
