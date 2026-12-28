// Démarrage.
import {
  addProtocol,
  AttributionControl,
  GeolocateControl,
  Map as GLMap,
  NavigationControl,
  ScaleControl,
} from '../vendor/maplibre-gl.mjs';
import { $, h, untip } from './ui.js';
import { isLocal, readHash, setMap, state, writeHash } from './etat.js';
import { communes, firstSales, loadVisible, national, rescan, status } from './donnees.js';
import { onClick, onMove, paintNational, paintParcels, setBase } from './carte.js';
import { layersPanel, loadLive } from './couches.js';
import { loadFiche } from './parcelle.js';
import { render, setSheet } from './panneau.js';
import { controls } from './commandes.js';

/** Carte des argiles : son lecteur n'est chargé que si la couche est affichée. */
addProtocol('argile', async ({ url }, { signal }) => {
  const [z, x, y] = url.slice(9).split('/').map(Number),
    { clayTile } = await import('./argile.js');
  return { data: (await clayTile(z, x, y, signal)) ?? new ArrayBuffer(0) };
});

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

async function start() {
  const at = readHash();
  let map;
  try {
    if (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches)
      document.documentElement.dataset.theme = 'dark';
  } catch {}
  try {
    map = new GLMap({
      container: 'map',
      style: { version: 8, sources: {}, layers: [] },
      ...(at || {
        bounds: [
          [-5.2, 41.3],
          [9.6, 51.1],
        ],
      }),
      minZoom: 4,
      maxZoom: 19.5,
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
  } catch {
    status('La carte a besoin de WebGL. Activez l’accélération graphique de votre navigateur.');
    return;
  }
  const locate = new GeolocateControl({ positionOptions: { enableHighAccuracy: true }, fitBoundsOptions: { maxZoom: 15 } });
  setMap(map, locate);
  window.__map = map;
  map.touchZoomRotate.disableRotation();
  map.addControl(new NavigationControl({ showCompass: false }), 'top-right');
  map.addControl(locate, 'top-right');
  locate.on('error', () => status('Position introuvable. Autorisez la localisation dans votre navigateur, ou cherchez une adresse.'));
  map.addControl(new ScaleControl(), 'bottom-right');
  map.addControl(new AttributionControl({ compact: true }), 'bottom-right');
  map.on('mousemove', onMove);
  map.on('mouseout', untip);
  map.on('click', onClick);
  map.on('error', (e) => {
    if (!/404|AJAXError/.test(String(e.error?.message))) console.warn(e.error);
  });
  setSheet(state.parcel || state.tab !== 'marche' ? 'half' : 'peek');
  map.on('movestart', (e) => {
    untip();
    if (e.originalEvent) state.origin = null;
  });
  map.on('moveend', () => {
    writeHash();
    loadLive();
    paintParcels();
    paintNational();
    layersPanel();
    rescan();
  });
  map.on('zoom', () => {
    if (!isLocal()) paintNational();
  });
  if (!at && !state.parcel) national();
  controls();
  render();
  loadVisible();
  // Préparer le fond de carte occupe longtemps un téléphone : les prix passent d'abord, s'ils sont déjà là.
  if (isLocal()) {
    const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
    await Promise.race([firstSales, wait(700).then(() => [...communes.values()].some((c) => c.sales.length) && wait(700))]);
  }
  await setBase();
  map.once('idle', () => loadFiche().catch(() => {})); // la première fiche s'ouvrira sans attendre
}
start();
