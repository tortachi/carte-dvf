// Installe sw.js, qui garde le site sur l'appareil. Seulement sur le site publié : en préparation, chaque fichier doit être relu.
if (new URL(import.meta.url).searchParams.has('v') && 'serviceWorker' in navigator)
  addEventListener('load', async () => {
    try {
      const first = !navigator.serviceWorker.controller;
      await navigator.serviceWorker.register(new URL('../sw.js', import.meta.url), { updateViaCache: 'none' });
      const { active } = await navigator.serviceWorker.ready;
      if (first)
        active.postMessage({
          keep: [location.href.split('#')[0], ...performance.getEntriesByType('resource').map((r) => r.name)],
        });
    } catch (e) {
      console.warn('Hors connexion', e); // navigation privée : le site marche sans
    }
  });
