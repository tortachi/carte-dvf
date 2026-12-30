// Démarrage.
import { FRANCE, margins, WaitingMap, ZOOMS } from './attente.js';
import { $, h, untip } from './ui.js';
import { isLocal, readHash, setMap, state, writeHash } from './etat.js';
import { communes, firstSales, loadVisible, national, rescan, status } from './donnees.js';
import { onClick, onMove, paintNational, paintParcels, setBase } from './carte.js';
import { layersPanel, loadLive } from './couches.js';
import { loadFiche } from './parcelle.js';
import { render, setSheet } from './panneau.js';
import { controls } from './commandes.js';

/** Site installable : le bouton n'apparaît que si le navigateur le permet ; l'iPhone n'offre qu'un menu, expliqué en une phrase. */
function installHint() {
  const box = $('install'),
    show = (...kids) => {
      box.replaceChildren(...kids);
      box.hidden = false;
    };
  if (navigator.standalone === false) show('Sur votre écran d’accueil : touchez Partager, puis « Sur l’écran d’accueil ».');
  addEventListener('beforeinstallprompt', (e) =>
    show(
      h(
        'button',
        {
          type: 'button',
          class: 'link',
          onclick: () => {
            box.hidden = true;
            e.prompt();
          },
        },
        'Installer sur cet appareil',
      ),
    ),
  );
  addEventListener('appinstalled', () => {
    box.hidden = true;
  });
}
installHint();

/** Après un déplacement, de la carte ou de celle qui l'attend. */
function moved() {
  writeHash();
  loadLive();
  paintParcels();
  paintNational();
  layersPanel();
  rescan();
}
/** Le texte n'a pas besoin de la carte : il s'affiche pendant que son moteur, dix fois plus lourd que le reste, se charge. */
function start() {
  try {
    if (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches)
      document.documentElement.dataset.theme = 'dark';
  } catch {}
  const at = readHash(),
    wait = new WaitingMap($('map'), at, moved);
  let located = false;
  setMap(wait, { trigger: () => (located = true) }); // « Autour de moi » touché trop tôt : fait dès que la carte est là
  setSheet(state.parcel || state.tab !== 'marche' ? 'half' : 'peek');
  if (!at && !state.parcel) national();
  controls();
  render();
  loadVisible();
  drawMap(wait, at, () => located);
}
const noMap = (text) => $('map').replaceChildren(h('p', { class: 'nomap', role: 'status' }, text));
async function drawMap(wait, at, located) {
  let gl, map;
  try {
    gl = await import('../vendor/maplibre-gl.mjs');
  } catch (e) {
    console.warn('Carte', e);
    return noMap('La carte n’a pas pu être chargée. Vérifiez votre connexion, puis rechargez la page.');
  }
  /** Carte des argiles : son lecteur n'est chargé que si la couche est affichée. */
  gl.addProtocol('argile', async ({ url }, { signal }) => {
    const [z, x, y] = url.slice(9).split('/').map(Number),
      { clayTile } = await import('./argile.js');
    return { data: (await clayTile(z, x, y, signal)) ?? new ArrayBuffer(0) };
  });
  try {
    map = new gl.Map({
      container: 'map',
      style: { version: 8, sources: {}, layers: [] },
      ...(at || wait.moved
        ? { center: wait.center, zoom: wait.zoom }
        : { bounds: FRANCE, fitBoundsOptions: { padding: margins($('map').clientWidth) } }),
      ...ZOOMS,
      locale: {
        'NavigationControl.ZoomIn': 'Zoomer',
        'NavigationControl.ZoomOut': 'Dézoomer',
        'GeolocateControl.FindMyLocation': 'Me localiser',
        'GeolocateControl.LocationNotAvailable': 'Position indisponible',
        'AttributionControl.ToggleAttribution': 'Sources de la carte',
        'Map.Title': 'Carte des ventes',
      },
      dragRotate: false,
      pitchWithRotate: false,
      attributionControl: false,
    });
  } catch (e) {
    console.warn('Carte', e);
    return noMap('La carte a besoin de WebGL. Activez l’accélération graphique de votre navigateur.');
  }
  const locate = new gl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, fitBoundsOptions: { maxZoom: 15 } });
  // Le bouton refuse d'agir tant qu'il n'a pas vérifié l'autorisation du navigateur : on insiste pendant cinq secondes.
  const trigger = (left = 50) => locate.trigger() || (left > 0 && setTimeout(trigger, 100, left - 1));
  setMap(map, { trigger: () => trigger() });
  window.__map = map;
  map.touchZoomRotate.disableRotation();
  map.addControl(new gl.NavigationControl({ showCompass: false }), 'top-right');
  map.addControl(locate, 'top-right');
  locate.on('error', () => status('Position introuvable. Autorisez la localisation dans votre navigateur, ou cherchez une adresse.'));
  map.addControl(new gl.ScaleControl(), 'bottom-right');
  map.addControl(new gl.AttributionControl({ compact: true }), 'bottom-right');
  map.on('mousemove', onMove);
  map.on('mouseout', untip);
  map.on('click', onClick);
  map.on('error', (e) => {
    if (!/404|AJAXError/.test(String(e.error?.message))) console.warn(e.error);
  });
  map.on('movestart', (e) => {
    untip();
    if (e.originalEvent) state.origin = null;
  });
  map.on('moveend', moved);
  map.on('zoom', () => {
    if (!isLocal()) paintNational();
  });
  // Un tracé ou un placement a pu commencer avant l'arrivée de la carte.
  map.getCanvas().style.cursor = wait.getCanvas().style.cursor || '';
  if (state.drawing) map.doubleClickZoom.disable();
  if (located()) trigger();
  // Préparer le fond de carte occupe longtemps un téléphone : les prix passent d'abord, s'ils sont déjà là.
  if (isLocal()) {
    const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
    await Promise.race([firstSales, pause(700).then(() => [...communes.values()].some((c) => c.sales.length) && pause(700))]);
  }
  await setBase();
  map.once('idle', () => loadFiche().catch(() => {})); // la première fiche s'ouvrira sans attendre
}
start();
