// Commun aux pages qui montrent une carte entière : mots des boutons, recherche d'un lieu.
export const LOCALE = {
  'NavigationControl.ZoomIn': 'Zoomer',
  'NavigationControl.ZoomOut': 'Dézoomer',
  'NavigationControl.ResetBearing': 'Remettre le nord en haut',
  'GeolocateControl.FindMyLocation': 'Me localiser',
  'GeolocateControl.LocationNotAvailable': 'Position indisponible',
  'FullscreenControl.Enter': 'Plein écran',
  'FullscreenControl.Exit': 'Quitter le plein écran',
  'AttributionControl.ToggleAttribution': 'Sources de la carte',
  'Popup.Close': 'Fermer',
};
/** Branche le formulaire « Aller à une commune ou une adresse » : « go » reçoit le lieu trouvé, « say » ce qu'il faut dire. */
export function searchBox(go, say) {
  let turn = 0; // une réponse en retard ne remplace pas la recherche suivante
  document.getElementById('aller').addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = document.getElementById('lieu').value.trim();
    if (q.length < 3) return;
    const mine = ++turn;
    try {
      const r = await fetch(`https://data.geopf.fr/geocodage/search?index=address&limit=1&q=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(10000) }); // prettier-ignore
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const place = (await r.json()).features[0];
      if (mine !== turn) return;
      if (!place) return say('Aucun lieu trouvé. Essayez le nom d’une commune.');
      go({ center: place.geometry.coordinates, town: place.properties.type === 'municipality', label: place.properties.label });
    } catch (err) {
      console.warn('Recherche', err);
      if (mine === turn) say('La recherche ne répond pas. Réessayez dans un instant.');
    }
  });
}
