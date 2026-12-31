// Refait dans Chrome les gestes d'un visiteur et vérifie que chacun fait ce qu'il promet.
// Usage : node scripts/parcours.mjs [dossier] [nom d'un parcours] ; il faut le site préparé avec la Corse-du-Sud (npm run data -- 2A, npm run pages -- 2A).
// Les services publics sont remplacés par des réponses fixes : leurs pannes sont l'affaire de scripts/veille.mjs, pas de ce contrôle.
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { openBrowser, serve } from './navigateur.mjs';
import { SAMPLES, services, TILES } from './reponses.mjs';

const [dir = '.', only] = process.argv.slice(2);
const TOWN = '#c=41.92,8.735,14',
  LOWEST = 50; // part minimale des fonctions de chaque fichier que les parcours doivent exécuter, en %, s'il n'a pas de test à lui
const number = (text) => +text.replace(/\D/g, '');
/** Attend les prix de la ville : panneau complet, plus de calcul en attente. */
const town = (p) => p.until('prix de la ville', () => !document.querySelector('#view.stale') && !!document.querySelector('#view .hero'));
const sales = (p) => p.see(/Prix médian de [\d\s]+ ventes?/).then((t) => number(t.match(/Prix médian de ([\d\s]+) vente/)[1]));
/** Demande à la carte de se déplacer, comme le ferait une main ; la suite attend l'affichage. */
const move = (p, center, zoom) => p.eval((c, z) => void window.__map.jumpTo({ center: c, zoom: z }), center, zoom);

/** Chaque parcours reçoit un onglet neuf et un serveur à lui, dont il peut couper ou retenir des fichiers. */
const TRIPS = {
  async 'carte de France'({ p }) {
    await p.goto('');
    const all = await p.see(/par département/);
    assert.match(all, /Corse-du-Sud/);
    await p.click('texte=Corse-du-Sud');
    await p.until('zoom sur le département', () => window.__map.getZoom() > 8);
    await p.see(/par commune/, '#legend');
    await p.choose('#theme-select', 'loyA');
    await p.see(/Loyer des appartements par département/);
    assert.equal(await p.param('t'), 'loyA');
    await p.click('#home');
    await p.until('retour à la France', () => window.__map.getZoom() < 7);
  },
  async 'recherche au clavier'({ p }) {
    await p.goto('');
    await p.see(/par département/);
    await p.fill('#q', 'ajaccio');
    await p.see(/Cours Napoléon/, '#hits');
    await p.key('Enter');
    await town(p);
    await p.fill('#q', 'xxxx');
    await p.see(/Aucune adresse trouvée/, '#hits');
    await p.key('Escape');
    await new Promise((ok) => setTimeout(ok, 500)); // la liste ne se rouvre pas toute seule
    assert.ok(await p.eval(() => document.querySelector('#hits').hidden));
    await p.fill('#q', ' ');
    await p.see(/Recherches récentes Ajaccio/, '#hits');
  },
  async 'recherche : Entrée ne reprend jamais une réponse ancienne'({ p }) {
    await p.goto('');
    await p.see(/par département/);
    await p.fill('#q', 'ajaccio');
    await p.see(/Cours Napoléon/, '#hits');
    // Entrée touchée aussitôt après une nouvelle saisie : c'est elle qui compte.
    await p.eval(() => {
      const real = window.fetch,
        found = { geometry: { coordinates: [9.45, 42.7] }, properties: { label: 'Bastia', type: 'municipality', citycode: '2B033' } };
      window.fetch = (url, o) => {
        if (/q=bastia/.test(url)) return Promise.resolve(new Response(JSON.stringify({ features: [found] })));
        return /q=panne/.test(url) ? Promise.resolve(new Response('', { status: 429 })) : real(url, o);
      };
      const q = document.querySelector('#q');
      q.value = 'bastia';
      q.dispatchEvent(new Event('input'));
      q.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key: 'Enter' }));
    });
    await p.until('nouvelle ville', () => Math.abs(window.__map.getCenter().lat - 42.7) < 0.01);
    await move(p, [2.5, 46.5], 5);
    // Recherche en panne : la réponse d'avant ne doit pas servir à sa place.
    await p.fill('#q', 'panne');
    await p.see(/ne répond pas/, '#status');
    await p.key('Enter');
    await new Promise((ok) => setTimeout(ok, 600));
    assert.ok((await p.eval(() => window.__map.getZoom())) < 6, 'la carte ne doit pas partir vers la recherche précédente');
  },
  async 'fiches à la suite : rien ne s’accumule'({ p }) {
    await p.goto(TOWN);
    await town(p);
    await p.eval(() => {
      const add = document.addEventListener;
      window.__ecoutes = 0;
      document.addEventListener = function (type, ...more) {
        if (type === 'trajet') window.__ecoutes++;
        return add.call(this, type, ...more);
      };
    });
    await p.click('texte=Ventes');
    for (const i of [0, 1, 2]) {
      await p.until('liste', () => document.querySelectorAll('.sales button').length > 5);
      await p.eval(
        (n) => [...new Map([...document.querySelectorAll('.sales button')].map((b) => [b.dataset.parcel, b])).values()][n].click(),
        i,
      );
      await p.until('fiche', () =>
        [...document.querySelectorAll('.context details')].some((d) => /Où aller en 15 minutes/.test(d.textContent)),
      );
      if (i < 2) await p.click('.back');
    }
    assert.ok((await p.eval(() => window.__ecoutes)) <= 1, 'une seule écoute pour toutes les fiches');
    // Trajet demandé, puis fiche quittée avant la réponse : la zone ne doit pas apparaître sur la carte.
    await p.eval(() => {
      const real = window.fetch;
      window.__trajets = 0;
      window.fetch = async (url, o) => {
        if (/isochrone/.test(url)) await new Promise((ok) => setTimeout(ok, 500));
        return real(url, o);
      };
      document.addEventListener('trajet', (e) => e.detail && window.__trajets++);
      [...document.querySelectorAll('.context button')].find((b) => b.textContent === 'À pied').click();
      document.querySelector('.back').click();
    });
    await new Promise((ok) => setTimeout(ok, 1200));
    assert.equal(await p.eval(() => window.__trajets), 0);
  },
  async 'filtres et types de biens'({ p }) {
    await p.goto(TOWN);
    await town(p);
    const before = await sales(p);
    await p.click('texte=Appartements');
    await p.until('type dans l’adresse', () => location.hash.includes('type=appartement'));
    const flats = await sales(p);
    assert.ok(flats < before, `${flats} appartements sur ${before} logements`);
    await p.key('ArrowRight');
    await p.until('flèche du clavier', () => location.hash.includes('type=terrain'));
    await p.click('texte=Appartements');
    await p.click('texte=Filtres');
    await p.fill('#fgrid input', '200000');
    await p.eval(() => document.activeElement.blur());
    await p.see(/Dès 200/, '#chips');
    assert.ok((await sales(p)) < flats);
    await p.click('#chips button');
    await p.until('filtre retiré', () => !document.querySelector('#chips button'));
    assert.equal(await sales(p), flats);
    await p.eval(() => {
      const [low] = document.querySelectorAll('.brush input');
      low.value = 10;
      for (const type of ['input', 'change']) low.dispatchEvent(new Event(type));
    });
    await p.until('échelle des prix', () => location.hash.includes('ppmMin='));
    await p.click('texte=Tout afficher');
    await p.until('échelle remise', () => !location.hash.includes('ppmMin='));
  },
  async 'liste des ventes, puis fiche et retour'({ p }) {
    await p.goto(TOWN);
    await town(p);
    await p.click('texte=Ventes');
    await p.choose('#view select', 'bas');
    const prices = await p.eval(() =>
      [...document.querySelectorAll('.sales b:nth-child(2)')].map((e) => +e.textContent.replace(/\D/g, '')),
    );
    assert.ok(prices.length >= 20);
    assert.deepEqual(
      prices,
      [...prices].sort((a, b) => a - b),
      'ventes du moins cher au plus cher',
    );
    const more = await p.eval(() => document.querySelectorAll('.sales li').length);
    await p.click('texte=Afficher plus de ventes');
    assert.ok((await p.eval(() => document.querySelectorAll('.sales li').length)) > more);
    const file = await p.eval(async () => {
      const { createObjectURL } = URL;
      const got = new Promise((ok) => {
        URL.createObjectURL = (b) => (ok(b.text()), createObjectURL.call(URL, b));
      });
      [...document.querySelectorAll('button')].find((b) => b.textContent === 'Télécharger la liste').click();
      return (await got).slice(0, 200);
    });
    assert.match(file, /date/i);
    const parcel = await p.eval(() => document.querySelector('.sales button').dataset.parcel);
    await p.click('.sales button');
    await p.see(/Référence/);
    assert.equal(await p.param('p'), parcel);
    await p.click('texte=Résultats');
    await p.until('retour à la liste', () => !location.hash.includes('p=') && document.querySelectorAll('.sales li').length > 0);
    assert.equal(await p.param('o'), 'ventes');
  },
  async 'fiche d’une parcelle'({ p }) {
    await p.goto(TOWN);
    await town(p);
    await p.click('texte=Ventes');
    await p.click('.sales button');
    const facts = await p.until('résumés de la fiche', () => {
      const l = [...document.querySelectorAll('.context summary')].map((s) => [...s.children].map((x) => x.textContent));
      return l.length === 15 && !l.some(([, f]) => f === '…') && Object.fromEntries(l);
    });
    assert.equal(facts.Urbanisme, 'zone UB, 1 contrainte');
    assert.equal(facts['Risques connus'], '1 risque connu');
    assert.equal(facts['Inondation et pente'], 'rien de cartographié ici');
    assert.equal(facts['Énergie'], '25 % de passoires alentour');
    assert.equal(facts['Champs et friches'].length > 0, true);
    assert.match(facts['Écoles'], /^école à /);
    assert.equal(facts['Bâtiment'], 'vers 1965');
    assert.equal(facts['Propriétaire'], 'particulier ou copropriété');
    await p.click('texte=Écoles');
    await p.see(/Collège public de secteur : Collège Fesch\..*brevet 2025 : 88 % de réussite, 2 points au-dessus/, '.context');
    assert.match(facts['Trains et réseaux'], /^voie ferrée à \d+/);
    await p.click('texte=Trains et réseaux');
    await p.see(/Aucun poste électrique à moins de 500 m.*canalisation de gaz naturel passe à proximité.*Exploitant d’essai/, '.context');
    await p.click('texte=Permis de construire');
    await p.see(/Ce service public ne répond pas/, '.context'); // non prévu ici : une panne est annoncée sans gêner le reste
    await p.click('texte=Urbanisme');
    await p.see(/Zone urbaine, constructible sous conditions/, '.context');
    await p.click('texte=Déplacements');
    await p.click('texte=À pied');
    await p.see(/Zone dessinée sur la carte : [\d,]+ km²/, '.context');
    await p.click('texte=Soleil');
    await p.see(/Voir les ombres heure par heure/, '.context');
    await p.see(/façade|21 décembre/, '.context');
    await p.click('texte=Enregistrer');
    await p.see(/Enregistré/);
    await p.reload();
    await p.see(/Enregistré/);
    await p.click('texte=Estimer ici');
    await p.see(/Surface habitable/);
    await p.click('.sales button, #tabs button');
    await p.click('texte=Ventes');
    await p.click('.sales button');
    await p.key('Escape');
    await p.until('fiche refermée', () => !document.querySelector('.ficheTop'));
    await p.click('#home');
    await p.see(/Vos biens enregistrés/);
    await p.click('texte=Retirer');
    await p.until('bien retiré', () => !/Vos biens enregistrés/.test(document.querySelector('#view').innerText));
  },
  async 'résumé, carnet de visites et sauvegarde'({ p }) {
    await p.goto(TOWN);
    await town(p);
    await p.click('texte=Ventes');
    await p.click('.sales button');
    await p.see(/point.*À vérifier.*D’après les données publiques seulement/, '.brief');
    await p.click('.brief li button');
    await p.until('rubrique ouverte par le résumé', () => document.querySelector('.context > details[open]'));
    await p.click('texte=Enregistrer');
    await p.fill('.notes textarea', 'Toit refait, cave humide');
    await p.fill('.notes input', '250000');
    await p.eval(() => {
      const s = document.querySelector('.notes select');
      s.value = 'Visité';
      s.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await p.see(/Noté\. Ce prix|Ce prix est-il juste \?.*Noté\./, '.notes');
    await p.reload();
    assert.equal(await p.until('note relue', () => document.querySelector('.notes textarea')?.value), 'Toit refait, cave humide');
    await p.click('texte=Ce prix est-il juste ?');
    await p.until('prix demandé repris', () => [...document.querySelectorAll('.est input')].some((i) => i.value === '250000'));
    await p.click('#home');
    await p.see(/Visité, demandé 250 000 €/);
    // La sauvegarde est lue telle qu'elle part au téléchargement, puis reprise sur un appareil vide.
    await p.eval(() => {
      const make = URL.createObjectURL;
      URL.createObjectURL = (b) => ((window.saved = b), make(b));
    });
    await p.click('texte=Sauvegarder mes biens');
    await p.eval(async () => (window.saved = await window.saved.text()));
    const give = (text) =>
      p.eval((t) => {
        const input = document.querySelector('#view input[type=file]'),
          d = new DataTransfer();
        d.items.add(new File([t ?? window.saved], 'biens.json'));
        input.files = d.files;
        input.dispatchEvent(new Event('change'));
      }, text);
    await p.eval(() => (window.confirm = () => true));
    await p.click('texte=Retirer');
    await p.see(/Un bien enregistré s’affiche ici/);
    await give('{}');
    await p.see(/n’est pas une sauvegarde/, '#status');
    // Le navigateur ne signale pas deux fois le même fichier : le champ doit être vidé pour qu'on puisse le reprendre.
    assert.equal(await p.eval(() => document.querySelector('#view input[type=file]').value), '');
    await give(null);
    await p.see(/1 bien ajouté/, '#status');
    await p.see(/Visité, demandé 250 000 €/);
  },
  async 'prix de l’annonce et nouvelles ventes voisines'({ p }) {
    await p.goto(TOWN);
    await town(p);
    await p.click('texte=Ventes');
    await p.click('.sales button');
    await p.click('texte=Enregistrer');
    await p.fill('.notes input[type=url]', 'https://exemple.fr/annonce');
    await p.see(/Revoir l’annonce/, '.notes');
    // Un prix noté en janvier, corrigé aujourd'hui.
    await p.eval(() => {
      const [x] = JSON.parse(localStorage.saved);
      localStorage.saved = JSON.stringify([{ ...x, asked: 250000, prices: [['2026-01-10', 250000]] }]);
    });
    await p.reload();
    await p.fill('.notes input', '240000');
    await p.see(/Prix de l’annonce : −4 % depuis le 10 janvier 2026/, '.notes');
    // Le repère de la première lecture, auquel on retire une vente : c'est ce que fait une nouvelle publication.
    await p.until('ventes voisines lues', () => JSON.parse(localStorage.voisines ?? '[]')[0]?.known.length > 1);
    await p.eval(() => {
      const [x] = JSON.parse(localStorage.voisines);
      localStorage.voisines = JSON.stringify([{ ...x, e: 'avant', known: x.known.slice(1) }]);
    });
    await p.goto('');
    await p.see(/Demandé 240 000 €, −4 % depuis le 10 janvier 2026.*1 nouvelle vente à moins de 300 m/, '.saved');
    await p.click('.fresh summary');
    await p.click('texte=J’ai vu ces ventes');
    await p.until('ventes vues', () => !document.querySelector('.fresh'));
  },
  async 'zone dessinée'({ p }) {
    await p.goto(TOWN);
    await town(p);
    const all = await sales(p);
    await p.click('#t-draw');
    for (const [x, y] of [[600, 250], [1000, 250], [1000, 600], [600, 600], [600, 250]]) await p.mouse(x, y); // prettier-ignore
    await p.see(/Zone dessinée/);
    const n = await sales(p);
    assert.ok(n > 0 && n < all);
    assert.ok(await p.param('z'));
    await move(p, [9.16, 41.59], 14); // Porto-Vecchio
    await p.see(/Revenir à la zone/);
    await town(p);
    assert.equal(await sales(p), n, 'la zone garde ses chiffres au loin');
    await p.reload();
    await p.see(/Revenir à la zone/);
    await town(p);
    assert.equal(await sales(p), n, 'le lien partagé rend la même zone');
    await p.click('texte=Revenir à la zone');
    await p.until('zone de nouveau visible', () => !/Revenir/.test(document.querySelector('#view').innerText));
    await p.click('texte=Effacer la zone');
    await p.until('zone effacée', () => !location.hash.includes('z='));
    await p.click('#t-draw');
    await p.key('Escape');
    await p.until('dessin abandonné', () => document.querySelector('#t-draw').getAttribute('aria-pressed') === 'false');
  },
  async 'portrait de commune'({ p }) {
    await p.goto(TOWN);
    await town(p);
    await p.click('texte=Commune');
    const text = await p.see(/L’essentiel pour un achat/);
    assert.match(text, /Ajaccio/);
    assert.equal(await p.eval(() => document.querySelector('.profile tbody').rows.length), 6);
    await p.click('.folds details:nth-of-type(2) summary'); // Habitants
    await p.see(/Taux de pauvreté/);
    await p.click('texte=Taux de pauvreté');
    await p.see(/inférieur à 60 % de celui du Français médian[^]*Source\s:\sINSEE, Filosofi/, '.profile .why');
    await p.click('texte=Taux de pauvreté');
    await p.until('explication refermée', () => !document.querySelector('.profile .why'));
    await p.reload();
    await p.see(/L’essentiel pour un achat/);
  },
  async 'estimation et rapport'({ p }) {
    await p.goto(TOWN);
    await town(p);
    await p.click('texte=Estimer');
    await p.fill('.est input[type=search]', 'cours napoleon');
    await p.see(/Cours Napoléon/, '#est-hits');
    await p.key('ArrowDown');
    await p.key('Enter');
    await p.fill('.est input[required]', '60');
    await p.click('texte=Estimer le prix');
    const text = await p.see(/l’écart habituel avec le prix réel/);
    const [low, high] = await p.eval(() => [...document.querySelectorAll('.ends span')].map((e) => +e.textContent.replace(/\D/g, '')));
    const mid = number(await p.text('#est-out .hero'));
    assert.ok(low < mid && mid < high && mid > 60000 && mid < 1000000, `${low} < ${mid} < ${high}`);
    assert.match(text, /Fiabilité (bonne|moyenne|faible)/);
    await p.fill('.est fieldset input', String(high * 2));
    await p.see(/Prix demandé : très élevé.*Presque aucune/s, '#verdict');
    await p.fill('.est fieldset input', String(mid));
    await p.see(/Prix demandé : dans les prix voisins/, '#verdict');
    await p.fill('.est fieldset label + label input', '500000');
    await p.see(/avec 500\s000\s€ de travaux/, '#verdict');
    assert.equal(number(await p.text('#est-out .hero')), mid, 'le prix demandé ne change pas l’estimation');
    await p.click('texte=Questions à poser à la visite');
    await p.see(/trois dernières assemblées générales/, '#est-out');
    await p.click('texte=Risques et règles à cet endroit');
    await p.see(/Risques connus.*Urbanisme/s, '#est-out .context');
    await p.click('texte=Combien le louer ?');
    await p.see(/Autour de 600\s€ par mois.*Rendement avant charges/s, '#est-out');
    await p.eval(() => (window.print = () => {}));
    await p.click('texte=Imprimer');
    assert.match(
      await p.eval(() => document.querySelector('#report').textContent),
      /Prix demandé : très élevé.*Les 12 ventes les plus comparables.*À demander avant de signer/s,
    );
    await p.fill('.est input[required]', '80');
    await p.until('ancien résultat retiré', () => !document.querySelector('#est-out .range'));
    await p.click('texte=Placer le bien sur la carte');
    await p.key('Escape');
    await p.until('placement abandonné', () => document.querySelector('#status').hidden);
    await p.click('texte=Placer le bien sur la carte');
    await p.mouse(800, 400);
    await p.see(/Fiabilité/);
    await p.choose('.est select', 'maison');
    await p.see(/Terrain \(m²\)/);
    await p.choose('.est label:nth-of-type(2) ~ label select', 'F');
    await p.click('texte=Estimer le prix');
    await p.see(/Classée F, cette maison vaut environ 8\s% de moins/, '#est-out');
    await p.click('texte=Ce que change la classe énergie');
    await p.see(/F, cette maison/, '#est-out table');
    assert.match(await p.eval(() => document.querySelector('#est-loan').href), /logis=maison&taille=80&dpe=F/);
  },
  async 'saisie gardée pendant le chargement'({ p, hold }) {
    const release = hold(/^\/data\/ventes\//);
    await p.goto(TOWN);
    await p.click('texte=Estimer');
    await p.fill('.est input[required]', '8');
    release();
    await p.until('ventes arrivées', () => document.querySelector('#progress').hidden);
    await new Promise((ok) => setTimeout(ok, 500));
    await p.type('0');
    assert.equal(await p.eval(() => document.querySelector('.est input[required]').value), '80');
  },
  async 'couches de la carte'({ p }) {
    await p.goto(TOWN.replace(',14', ',16'));
    await town(p);
    await p.click('#t-layers');
    await p.see(/Les plus utiles.*Toutes les autres/, '#layers');
    await p.fill('#ly-find', 'zzz');
    await p.see(/Rien à ce nom/, '#layers');
    await p.fill('#ly-find', 'diagnostic');
    await p.click('texte=Diagnostics énergétiques');
    await p.until('points sur la carte', () => window.__map.isStyleLoaded() && location.hash.includes('l=dpe'));
    await p.fill('#ly-find', ' ');
    await p.click('texte=Vue aérienne');
    assert.equal(await p.param('v'), 'aerienne');
    await p.click('texte=Mode sombre');
    assert.equal(await p.eval(() => document.documentElement.dataset.theme), 'dark');
    await p.click('texte=Tout retirer');
    assert.equal(await p.param('l'), null);
    await p.key('Escape');
    assert.ok(await p.eval(() => document.querySelector('#layers').hidden));
    await p.reload();
    await town(p);
    assert.equal(await p.eval(() => document.documentElement.dataset.theme), 'dark', 'mode sombre gardé');
  },
  async 'points des couches publiques'({ p }) {
    const ids = 'dpe.ecoles.commerces.copro.velo.accidents.mobile.services.friches.parkings.sante.irve.haute.pylones';
    await p.goto(`${TOWN.replace(',14', ',17')}&l=${ids}`);
    for (const title of ['Classe', 'École du Port', 'Ligne à haute tension', 'Pylône électrique', 'Boulangerie', '2 cours Napoléon', 'Piste cyclable', 'Accident avec blessé hospitalisé', 'Antenne mobile', 'France services', 'Ancienne usine', 'Lieu d’essai'])
      await p.until(`point « ${title} »`, (t) => {
          const m = window.__map;
          return Object.keys(m.getStyle().sources).some((s) => m.getSource(s).type === 'geojson' && m.querySourceFeatures(s).some((f) => String(f.properties.title || '').startsWith(t)));
        }, title); // prettier-ignore
  },
  async 'survol et clic sur la carte'({ p }) {
    await p.goto(TOWN.replace(',14', ',16'));
    await town(p);
    const [x, y] = await p.until('une vente au milieu de la carte', () => {
      const m = window.__map;
      if (!m.getLayer('sales')) return null;
      const f = m.queryRenderedFeatures([[500, 150], [1150, 700]], { layers: ['sales'] })[0]; // prettier-ignore
      const q = f && m.project(f.geometry.coordinates);
      return q && [q.x, q.y];
    });
    await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + 1, y });
    await p.see(/€|ventes/, '#tip');
    await p.mouse(x, y);
    await p.see(/Référence/);
  },
  async 'texte avant la carte'({ p, hold }) {
    const release = hold(/^\/vendor\/maplibre-gl\.mjs$/);
    await p.goto('');
    await p.see(/par département/);
    await p.click('texte=Corse-du-Sud');
    await p.see(/par commune/, '#legend');
    await p.fill('#q', 'ajaccio');
    await p.see(/Cours Napoléon/, '#hits');
    await p.key('Enter');
    await town(p);
    await p.click('texte=Ventes');
    await p.click('.sales button');
    await p.until('fiche complète sans la carte', () => document.querySelectorAll('.context details').length > 5);
    assert.equal(await p.eval(() => typeof window.__map), 'undefined');
    await p.click('.back');
    await p.see(/ventes dans le cadre/);
    const at = await p.param('c');
    await p.click('#t-draw');
    await p.see(/placer les coins/, '#status');
    release();
    // La vraie carte reprend la position et le tracé en cours.
    await p.until('carte prête', () => window.__map?.isStyleLoaded() && !!window.__map.getLayer('sales'));
    const [lat, lon, zoom] = at.split(',').map(Number),
      real = await p.eval(() => ({
        ...window.__map.getCenter(),
        zoom: window.__map.getZoom(),
        cursor: window.__map.getCanvas().style.cursor,
      }));
    assert.ok(
      Math.abs(real.lat - lat) < 1e-4 && Math.abs(real.lng - lon) < 1e-4 && Math.abs(real.zoom - zoom) < 0.01,
      JSON.stringify([at, real]),
    );
    assert.equal(real.cursor, 'crosshair');
  },
  async 'risques de la commune avant ceux de l’adresse'({ p }) {
    await p.goto(TOWN);
    await town(p);
    await p.eval(() => {
      const real = window.fetch,
        gate = new Promise((ok) => (window.__rapport = ok)),
        file = { lu: '2026-12-28', noms: ['Inondation', 'Sécheresse'], com: { '2A004': [[0], [[1, 3, 2022]]] } };
      window.fetch = (url, o) =>
        /data\/risques\//.test(url)
          ? Promise.resolve(new Response(JSON.stringify(file)))
          : /resultats_rapport_risque/.test(url)
            ? gate.then(() => real(url, o))
            : real(url, o);
    });
    await p.click('texte=Ventes');
    await p.click('.sales button');
    await p.see(/1 risque dans la commune/, '.context');
    await p.click('texte=Risques connus');
    await p.see(/Le détail à cette adresse est demandé…[^]*3 catastrophes naturelles/, '.context');
    await p.eval(() => window.__rapport());
    await p.see(/À cette adresse Feu de forêt/, '.context');
    await p.see(/1 risque connu/, '.context');
  },
  async 'service public en panne passagère'({ p }) {
    await p.goto(TOWN);
    await town(p);
    await p.eval(() => {
      const real = window.fetch;
      window.__pannes = 0;
      window.fetch = (url, o) =>
        /zone_urba|elevation/.test(url) && window.__pannes++ < 2 ? Promise.resolve(new Response('', { status: 400 })) : real(url, o);
    });
    await p.click('texte=Ventes');
    await p.click('.sales button');
    await p.until('urbanisme lu au second essai', () => /zone UB/.test(document.querySelector('.context')?.innerText));
    await p.until('altitude lue au second essai', () => /Altitude du terrain/.test(document.querySelector('.context').textContent));
    assert.equal(await p.eval(() => window.__pannes), 4);
  },
  async 'zone tracée avant le fond de carte'({ p, hold }) {
    const release = hold(/^\/vendor\/maplibre-gl\.mjs$/);
    await p.goto(TOWN);
    await town(p);
    const all = await sales(p);
    await p.eval(() => {
      const real = window.fetch,
        gate = new Promise((ok) => (window.__fond = ok));
      window.fetch = (url, o) => (/fond\/plan\.json/.test(url) ? gate.then(() => real(url, o)) : real(url, o));
    });
    await p.click('#t-draw');
    release();
    await p.until('moteur prêt', () => !!window.__map && !!document.querySelector('.maplibregl-canvas'));
    for (const [x, y] of [[600, 250], [1000, 250], [1000, 600], [600, 600], [600, 250]]) await p.mouse(x, y); // prettier-ignore
    await p.see(/Zone dessinée/);
    assert.ok(!(await p.eval(() => !!window.__map.getLayer('target'))), 'le fond de carte ne devait pas encore être là');
    assert.ok((await sales(p)) < all);
    await p.eval(() => window.__fond());
    await p.until('zone sur la carte', () => !!window.__map.getLayer('zone-fill') && window.__map.querySourceFeatures('zone').length > 0);
  },
  async 'sans moteur de carte'({ p, cut }) {
    cut(/^\/vendor\/maplibre-gl\.mjs$/);
    await p.goto(TOWN);
    await town(p);
    await p.see(/La carte n’a pas pu être chargée/, '#map');
  },
  async 'panne, puis nouvel essai'({ p, cut }) {
    const repair = cut(/^\/data\/stats\.json$/);
    await p.goto('');
    await p.see(/ne répondent pas/, '#status');
    repair();
    await p.click('texte=Réessayer');
    await p.see(/Corse-du-Sud/);
  },
  async 'ventes indisponibles'({ p, cut }) {
    const repair = cut(/^\/data\/ventes\//, 503);
    await p.goto(TOWN);
    await p.see(/n’ont pas pu être chargées/, '#status');
    await p.see(/Ventes non chargées/); // et non « Aucune vente ici »
    repair();
    await p.click('texte=Réessayer');
    await town(p);
  },
  async 'lecteur des ventes en panne'({ p, cut }) {
    const repair = cut(/^\/js\/worker\.js$/);
    await p.goto(TOWN);
    await p.see(/n’ont pas pu être chargées/, '#status');
    assert.ok(await p.eval(() => document.querySelector('#progress').hidden), 'le chargement doit s’arrêter');
    repair();
    await p.click('texte=Réessayer');
    await town(p);
  },
  async 'script manquant : la page le dit'({ p, cut }) {
    const repair = cut(/^\/js\/zone\.js$/);
    await p.goto('');
    await p.see(/n’a pas pu se charger en entier/, '#secours');
    repair();
    await p.click('#secours button');
    await p.see(/par département/);
    assert.ok(await p.eval(() => !document.querySelector('#secours')));
  },
  async 'mémoire de l’appareil abîmée'({ p }) {
    await p.goto('');
    await p.see(/par département/);
    await p.eval(() => {
      const good = { id: '2A0040000A0001', label: 'Bien gardé', at: [8.735, 41.92] };
      localStorage.setItem('saved', JSON.stringify([null, 3, { id: 'x' }, good]));
      localStorage.setItem('recent', '{"a":1}');
    });
    await p.reload();
    await p.see(/Bien gardé/);
    await p.see(/par département/);
  },
  async 'parcelle cherchée pendant une panne'({ p }) {
    await p.goto('');
    await p.see(/par département/);
    await p.eval(() => {
      const real = window.fetch;
      window.fetch = (u, o) => (String(u).includes('index=parcel') ? Promise.reject(new TypeError('coupé')) : real(u, o));
    });
    await p.fill('#q', '2A0040000A0001');
    await p.see(/recherche de parcelle ne répond pas/, '#status');
  },
  async 'réseau qui cale en route'({ p, hold }) {
    await p.goto('');
    await p.see(/par département/);
    await p.eval(() => {
      const real = AbortSignal.timeout.bind(AbortSignal);
      AbortSignal.timeout = (ms) => real(ms / 30); // une seconde au lieu de trente
    });
    const release = hold(/^\/data\/index\//);
    await move(p, [8.735, 41.92], 14);
    await p.see(/n’ont pas pu être chargées/, '#status');
    release();
    await p.click('texte=Réessayer');
    await town(p);
  },
  async 'là où les ventes ne sont pas publiées'({ p }) {
    await p.goto('#c=48.5818,7.751,16');
    await p.see(/ne publie pas les ventes/, '#view');
    await p.click('texte=Ventes');
    await p.see(/ne publie pas les ventes/, '#view');
    assert.ok(!/élargissez les filtres/.test(await p.text('#view')));
  },
  async 'sur téléphone'({ p }) {
    await p.goto(TOWN);
    await p.see(/€\/m²/, '#summary');
    await p.click('#grip');
    await town(p);
    for (const tab of ['Ventes', 'Commune', 'Estimer', 'Marché']) {
      await p.click(`texte=${tab}`);
      const extra = await p.eval(() => {
        const box = document.querySelector('#panel');
        return Math.max(box.scrollWidth - box.clientWidth, box.getBoundingClientRect().right - innerWidth);
      });
      assert.ok(extra <= 0, `${tab} déborde de ${extra} px`);
    }
    await p.click('texte=Ventes');
    await p.click('.sales button');
    await p.see(/Référence/);
    assert.equal(await p.eval(() => document.querySelector('#view h2').getAttribute('aria-level')), '1');
  },
  phone: ['sur téléphone'],
  async 'préparer un achat'({ p }) {
    await p.goto('acheter/#autour=2A004');
    const pay = number(await p.see(/€ par mois/, '#pret .hero'));
    await p.fill('#f-prix', '300000');
    await p.until('mensualité plus élevée', (n) => +document.querySelector('#pret .hero').textContent.replace(/\D/g, '') > n, pay);
    await p.until('prix dans l’adresse', () => location.hash.includes('prix=300000'));
    await p.see(/communes où 300/, '#ou');
    await p.choose('#f-tri', 'surface');
    await p.until('tri dans l’adresse', () => location.hash.includes('tri=surface'));
    // La première de ce tri n'a pas d'indicateurs dans les exemples : la comparaison doit quand même s'afficher.
    await p.until('grandes surfaces d’abord', () => {
      const l = [...document.querySelectorAll('#ou tbody tr')].map((r) => +r.cells[2].textContent.replace(/\D/g, ''));
      return l.length > 1 && l.every((v, i) => !i || v <= l[i - 1]);
    });
    await p.click('texte=Comparer');
    await p.see(/Prix des maisons/, '#comparer');
    assert.ok(await p.eval(() => document.querySelector('#o-comparer').open), 'outil déplié');
    assert.ok(!(await p.eval(() => document.querySelector('#o-aide').open)), 'outil non demandé replié');
    await p.fill('#f-ajout', 'ajaccio');
    await p.key('Enter');
    await p.see(/Ajaccio Retirer/, '#comparer');
    await p.click('texte=Partir plutôt de vos revenus');
    await p.fill('#revenus input', '4000');
    await p.see(/Prix maximal/, '#max');
    assert.ok(!(await p.eval(() => location.href)).includes('4000'), 'les revenus ne sont jamais dans l’adresse');
    await p.click('texte=Utiliser ce prix');
    await p.click('texte=Retirer');
  },
  async 'louer ou acheter, coût par mois, taux zéro'({ p }) {
    await p.goto('acheter/#dpe=F&taille=100');
    await p.see(/Énergie : indiquez la commune/, '#mois');
    await p.click('texte=Louer ou acheter');
    await p.see(/Indiquez la commune du logement/, '#louer');
    await p.click('#louer button');
    assert.equal(await p.eval(() => document.activeElement.id), 'f-lieu');
    await p.click('texte=Le prêt à taux zéro');
    await p.fill('#f-lieu', 'ajaccio');
    await p.key('Enter');
    await p.see(/environ 300\s€.*moyenne de 40 diagnostics/s, '#mois');
    assert.ok(await p.eval(() => location.hash.includes('lieu=2A004')));
    await p.see(/loyer moyen des annonces à Ajaccio/, '#louer');
    const before = number(await p.text('#mois .hero'));
    await p.fill('#f-fonciere', '1200');
    await p.until(
      'taxe foncière comptée',
      (n) => +document.querySelector('#mois .hero').textContent.replace(/\D/g, '') === n,
      before + 100,
    );
    await p.fill('#f-loyer', '100');
    await p.see(/Louer reste plus avantageux/, '#louer');
    await p.click('texte=Changer les hypothèses');
    await p.fill('#f-entretien', '1');
    await p.see(/revenu fiscal de référence/, '#aide');
    await p.fill('#f-rfr', '21234');
    await p.see(/Dans l’ancien, ce prêt n’existe que/, '#aide');
    await p.choose('#f-bien', 'neuf');
    await p.see(/Oui, à première vue/, '#aide');
    await p.choose('#aide-form select', '2');
    assert.ok(!(await p.eval(() => location.href)).includes('21234'), 'les revenus ne sont jamais dans l’adresse');
  },
  async 'outils de financement'({ p }) {
    await p.goto('acheter/');
    await p.click('texte=Le prêt année par année');
    await p.see(/Et si le taux changeait/, '#annees');
    assert.equal(await p.eval(() => document.querySelectorAll('#annees table')[0].tBodies[0].rows.length), 20);
    await p.click('texte=Comparer deux prêts');
    await p.fill('#f-taux2', '1');
    await p.see(/Le second coûte/, '#prets');
    await p.click('texte=Acheter pour louer');
    await p.fill('#f-loue', '900');
    await p.see(/Rendement net/, '#bailleur');
    await p.until('loyer dans l’adresse', () => location.hash.includes('loue=900'));
    await p.click('texte=Renégocier un prêt en cours');
    await p.fill('#f-du', '150000');
    await p.see(/Vous gagneriez/, '#renego');
    await p.click('texte=Acheter avant d’avoir vendu');
    await p.fill('#f-valeur', '250000');
    await p.see(/pourrait avancer/, '#relais');
    await p.click('texte=Les frais de notaire en détail');
    await p.see(/Rémunération du notaire/, '#notaire');
  },
  async 'trouver ma commune'({ p }) {
    await p.goto('trouver/');
    const all = number(await p.see(/communes? vous convien/, '#combien'));
    await p.choose('#t-mer', '0');
    await p.until(
      'moins de communes au bord de la mer',
      (n) => +document.querySelector('#combien').textContent.replace(/\D/g, '') < n,
      all,
    );
    await p.click('texte=Une école dans la commune');
    await p.until('case dans l’adresse', () => location.hash.includes('avec=ecole'));
    await p.fill('#t-budget', '10000');
    await p.see(/Aucune commune/, '#combien');
    await p.see(/critère qui écarte le plus/, '#trouvees');
    await p.fill('#t-budget', '400000');
    await p.fill('#t-autour', 'ajaccio');
    await p.key('Enter');
    await p.until('tri par distance', () => document.querySelector('#trouvees tbody th')?.textContent.startsWith('Ajaccio'));
    assert.ok(await p.eval(() => document.querySelector('.found-map .dots').getAttribute('d').startsWith('M')));
    await p.fill('#t-autour', '');
    await p.until('toute la France', () => !location.hash.includes('autour'));
  },
  async 'carte des réseaux'({ p, cut }) {
    cut(/reseaux\/epuration\.json/);
    await p.goto('reseaux/#c=41.9267,8.7369,11&r=centrales.trains');
    await p.until('réseaux dessinés', () => ['centrales', 'trains'].every((id) => window.__map?.getLayer(id)));
    await p.see(/Centrale nucléaire/, '#choix');
    const [x, y] = await p.until('centrale affichée', () => {
      const m = window.__map,
        r = m.getContainer().getBoundingClientRect(),
        c = m.project([8.7369, 41.9267]);
      return m.queryRenderedFeatures(c, { layers: ['centrales'] }).length > 0 && [r.left + c.x, r.top + c.y];
    });
    await p.mouse(x, y);
    await p.see(/Centrale nucléaire\s+Centrale d’essai\s+Prix et ventes à cet endroit/, '.maplibregl-popup');
    await p.click('#choix input[name=eoliennes]');
    await p.until('choix dans l’adresse', () => /r=centrales\.trains\.eoliennes/.test(location.hash));
    await p.until('éoliennes dessinées', () => !!window.__map.getLayer('eoliennes'));
    for (const id of ['navigation', 'remontees', 'aeroports', 'barrages']) {
      await p.click(`#choix input[name=${id}]`);
      await p.until(`${id} dessinés`, (x) => !!window.__map.getLayer(x), id);
    }
    await p.click('#choix input[name=trains]');
    await p.until('trains retirés', () => !window.__map.getLayer('trains'));
    await p.click('#choix input[name=epuration]'); // fichier coupé : la page le dit et propose de réessayer
    await p.see(/Stations d’épuration » n’a pas pu être lu.*Réessayer/, '#etat');
    await p.fill('#lieu', 'ajaccio');
    await p.click('#aller button');
    await p.see(/Carte centrée sur Ajaccio/, '#etat');
  },
  async 'remonter le temps'({ p }) {
    await p.goto('autrefois/#c=41.9267,8.7369,14');
    await p.see(/Ajaccio : 28 109 habitants en 1954, 76 706 en 2025\. Prix et ventes ici/, '#etat');
    await p.until('époque absente écartée', () => document.querySelector('#e-avant option[value="1980"]').disabled);
    await p.choose('#e-avant', 'etatmajor');
    await p.until('époque dans l’adresse', () => /a=etatmajor&b=auj/.test(location.hash));
    await p.see(/1820-1866/, '#n-avant');
    await p.eval(() => document.querySelector('#barre').focus());
    await p.key('ArrowRight');
    await p.until('barre au clavier', () => document.querySelector('#barre').getAttribute('aria-valuenow') === '55');
    await p.eval(() => void window.__map.jumpTo({ center: [8.74, 41.93], zoom: 13 }));
    await p.until('cartes liées', () => Math.abs(window.__avant.getCenter().lng - 8.74) < 1e-6);
    await p.click('#noms');
    await p.click('texte=Faire défiler les époques');
    await p.see(/Arrêter/, '#defiler');
    await p.until('époque suivante', () => /a=1965/.test(location.hash));
    await p.click('#defiler');
    await p.see(/Faire défiler/, '#defiler');
    await p.click('texte=La Grande-Motte');
    await p.until('lieu montré', () => Math.abs(window.__map.getCenter().lat - 43.561) < 0.01 && /a=1950/.test(location.hash));
    await p.fill('#lieu', 'xxx');
    await p.click('#aller button');
    await p.see(/Aucun lieu trouvé/, '#etat');
    await p.fill('#lieu', 'ajaccio');
    await p.click('#aller button');
    await p.until('ville cherchée', () => Math.abs(window.__map.getCenter().lat - 41.9267) < 0.01);
  },
  async 'recherche d’un lieu : la dernière demande l’emporte'({ p }) {
    await p.goto('autrefois/#c=48.85,2.35,14');
    await p.until('carte', () => !!window.__map);
    await p.eval(() => {
      const real = window.fetch,
        at = (lat) => ({ features: [{ geometry: { coordinates: [3, lat] }, properties: { type: 'street', label: 'x' } }] });
      window.fetch = (url, o) => {
        const q = /[?&]q=(lent|vite)/.exec(url)?.[1];
        if (!q) return real(url, o);
        return new Promise((ok) => setTimeout(() => ok(new Response(JSON.stringify(at(q === 'lent' ? 44 : 47)))), q === 'lent' ? 500 : 0));
      };
      for (const q of ['lent', 'vite']) {
        document.querySelector('#lieu').value = q;
        document.querySelector('#aller').requestSubmit();
      }
    });
    await new Promise((ok) => setTimeout(ok, 900));
    assert.equal(await p.eval(() => Math.round(window.__map.getCenter().lat)), 47);
  },
  async 'remonter le temps : une panne se redemande'({ p, cut }) {
    const repair = cut(/^\/data\/population\/2A\.json$/, 503);
    await p.goto('autrefois/#c=41.9267,8.7369,14&a=1950&b=auj');
    await p.see(/Ajaccio/, '#etat');
    repair();
    await p.eval(() => void window.__map.jumpTo({ center: [8.74, 41.93], zoom: 13 }));
    await p.see(/Ajaccio : .*habitants/, '#etat');
  },
  async 'où tape le soleil'({ p }) {
    await p.goto('soleil/#c=41.92008,8.735,17&j=12-21&t=720&p=41.92008,8.73500');
    await p.see(/Le 21 décembre à 12.h, le soleil est à 2\d° au-dessus de l’horizon/, '#etat');
    await p.see(/Ce bâtiment.*Façade.*Nord.*aucun.*Le 21 décembre, heure par heure/s, '#ici');
    const north = await p.eval(() => document.querySelector('#ici tbody tr').textContent);
    assert.match(north, /^Nordaucun/); // en hiver, une façade nord ne voit jamais le soleil
    await p.choose('#ici select', '2');
    await p.until('étage gardé', () => document.querySelector('#ici select').value === '2');
    await p.click('texte=Sur la journée');
    await p.see(/Heures de soleil au sol le 21 décembre/, '#etat');
    await p.until('légende', () => !document.querySelector('#cle').hidden && /v=journee/.test(location.hash));
    await p.choose('#j', '06-21');
    await p.see(/Heures de soleil au sol le 21 juin/, '#etat');
    await p.click('texte=À une heure');
    await p.click('texte=Faire passer la journée');
    await p.see(/Arrêter/, '#jouer');
    await p.click('#jouer');
    await p.see(/Faire passer la journée/, '#jouer');
    await p.fill('#lieu', 'xxx');
    await p.click('#aller button');
    await p.see(/Aucun lieu trouvé/, '#etat');
    await p.fill('#lieu', 'ajaccio');
    await p.click('#aller button');
    await p.until('ville cherchée', () => Math.abs(window.__map.getCenter().lat - 41.9267) < 0.001);
  },
  async 'vivre près du travail'({ p }) {
    await p.goto('travail/');
    await p.see(/Par exemple : à 45 minutes de Bordeaux/, '#etat');
    await p.click('#demande button');
    await p.see(/Donnez d’abord l’adresse/, '#etat');
    await p.fill('#w0', 'xxx');
    await p.click('#demande button');
    await p.see(/« xxx » n’a pas été trouvé/, '#etat');
    await p.fill('#w0', 'ajaccio');
    await p.fill('#budget', '200000');
    await p.click('#demande button');
    await p.see(/1 commune à portée/, '#etat');
    await p.see(/Ajaccio.*moins de 10 min.*m²/s, '#resultat');
    await p.until('recherche dans l’adresse', () => /a=41\.9267,8\.7369,30,voiture.*budget=200000/.test(location.hash));
    await p.until('communes sur la carte', () => !!window.__map?.getLayer('towns'));
    await p.reload();
    await p.see(/1 commune à portée/, '#etat');
    await p.choose('#tri', 'trajet');
    await p.until('tri gardé', () => /tri=trajet/.test(location.hash));
    await p.choose('#mode0', 'transports');
    await p.click('#demande button');
    await p.see(/Ajaccio.*\d+ min : (à pied|Bus 1)/s, '#resultat');
    await p.see(/horaires du 12 janvier 2027/, '#resultat');
    await p.goto('travail/#a=48.85,2.35,30,transports&na=Paris');
    await p.see(/horaires des transports manquent pour cet endroit/, '#etat');
  },
  async 'comparer des données'({ p }) {
    await p.goto('comparer/');
    await p.see(/Choisissez un autre lieu|sur \d+ départements/, '#nuage'); // un seul département préparé : le site le dit
    assert.ok((await p.eval(() => document.querySelector('#f-c').offsetWidth)) > 150, 'champ de la commune écrasé');
    await p.choose('#f-ou', '2A');
    await p.see(/communes\./, '#nuage .verdict');
    await p.eval(() => document.querySelector('#f-x').focus());
    await p.choose('#f-x', 'loyA');
    await p.until('choix dans l’adresse', () => location.hash === '#x=loyA&ou=2A');
    assert.equal(await p.eval(() => document.activeElement.id), 'f-x');
    await p.fill('#f-c', 'ajaccio');
    await p.key('Enter');
    await p.see(/Ajaccio : loyer des appartements.*Ouvrir sa page/, '#nuage .about');
    await p.click('texte=Voir tous les chiffres');
    await p.until('tableau des communes', () => document.querySelectorAll('#nuage tbody tr').length > 7);
    await p.see(/Aucun bien enregistré/, '#biens');
    await p.goto(TOWN);
    await town(p);
    await p.click('texte=Ventes');
    await p.click('.sales button');
    await p.click('texte=Enregistrer');
    await p.goto('comparer/#biens');
    await p.see(/Dernière vente.*Prix au m².*Commune Ajaccio/, '#biens');
  },
  async 'explorer la France'({ p }) {
    await p.goto('explorer/');
    await p.see(/Communes d’au moins 100 ventes/, '#classement'); // avec un seul département, il peut n'y avoir aucune hausse nette
    await p.see(/Avec 200 000 € : /, '.verdict');
    await p.eval(() => {
      const r = document.querySelector('#e-budget');
      r.value = 500000;
      r.dispatchEvent(new Event('input'));
      r.dispatchEvent(new Event('change'));
    });
    await p.see(/Avec 500 000 € : /, '.verdict');
    await p.eval(() => {
      const [el] = document.querySelectorAll('.france path:not(.empty)');
      el.dispatchEvent(new PointerEvent('pointermove'));
      el.dispatchEvent(new MouseEvent('click'));
    });
    await p.see(/environ \d+ m².*Voir ses communes/, '#france .about');
    await p.choose('#e-tri', 'cher');
    await p.click('texte=Voir la suite, sur');
    await p.until('suite du classement', () => document.querySelectorAll('.ranks li').length > 10);
    await p.choose('#e-ou', '2A');
    await p.until('choix dans l’adresse', () => location.hash === '#budget=500000&tri=cher&ou=2A');
    await p.click('texte=Emmenez-moi quelque part');
    await p.see(/€\/m², prix médian.*Ouvrir sa page/, '#ville');
    await p.click('#ville .actions button');
    await p.see(/Image enregistrée/, '#ville');
    const name = await p.text('#ville h3');
    await p.reload();
    await p.until('même ville relue dans l’adresse', (n) => document.querySelector('#ville h3')?.innerText.replace(/\s+/g, ' ').trim() === n, name.replace(/\s+/g, ' ').trim()); // prettier-ignore
  },
  async 'deviner le prix'({ p }) {
    await p.goto('deviner/');
    for (let i = 1; i <= 5; i++) {
      await p.see(new RegExp(`Commune ${i} sur 5`), '#jeu');
      await p.eval(() => {
        const r = document.querySelector('#prix');
        r.value = 60;
        r.dispatchEvent(new Event('input'));
      });
      await p.see(/Votre prix : 4\s000\s€/, '#jeu');
      await p.click('texte=Valider mon prix');
      await p.see(/point.*Le prix médian est de .*vente/, '.answer');
      await p.click(i < 5 ? 'texte=Commune suivante' : 'texte=Voir mon score');
    }
    await p.see(/Votre score : .*sur 5\s000.*premier score/, '#jeu');
    const towns = await p.eval(() =>
      [...document.querySelectorAll('.ranks a')].map((a) => a.getAttribute('href').match(/(\w{5})\.html/)[1]).join('.'),
    );
    await p.click('texte=Partager une image');
    await p.see(/Image enregistrée/, '#jeu');
    const name = await p.text('.ranks a');
    // Le lien de défi redonne les mêmes communes, et le record reste.
    await p.goto(`deviner/#villes=${towns}`);
    await p.reload();
    await p.see(/Commune 1 sur 5/, '#jeu');
    const first = await p.eval(() => document.querySelector('#jeu h2').firstChild.textContent);
    if (first !== name) throw new Error(`défi : ${first} au lieu de ${name}`);
    if (!(await p.eval(() => +localStorage.getItem('record') > 0))) throw new Error('record non gardé');
    await p.goto('deviner/#villes=1.2.3.4.5');
    await p.reload();
    await p.see(/Ce défi n’est plus disponible.*Commune 1 sur 5/, '#jeu');
  },
  async 'de la recherche à la page d’une commune'({ p }) {
    await p.goto('');
    await p.fill('#q', 'Ajaccio');
    await p.see(/La page d’Ajaccio/, '#hits');
    // Au clavier, deuxième choix, ou dernier si l'adresse de la page a tardé.
    const at = await p.eval(() => [...document.querySelectorAll('#hits li')].findIndex((x) => /La page/.test(x.textContent)));
    for (let i = 0; i <= at; i++) await p.key('ArrowDown');
    await p.key('Enter');
    await p.see(/Prix au m² à Ajaccio/, 'h1');
  },
  async 'entrées de l’accueil'({ p }) {
    await p.goto('');
    await p.click('texte=J’ai un lieu en tête');
    await p.click('texte=Chercher une ville ou une adresse');
    await p.until('la recherche attend un nom', () => document.activeElement.id === 'q');
    await p.click('texte=Je veux explorer');
    await p.click('.entries a[href="explorer/"]');
    await p.see(/Explorer la France/, 'h1');
    await p.goto('');
    await p.click('texte=Je veux explorer');
    await p.click('.entries a[href="deviner/"]');
    await p.see(/Devinez le prix/, 'h1');
  },
  async 'image d’une commune'({ p }) {
    await p.goto(TOWN);
    await town(p);
    await p.click('texte=Commune');
    await p.click('texte=Partager une image');
    await p.see(/Image enregistrée/, '#view');
    const page = await p.eval(() =>
      [...document.querySelectorAll('#view a')].find((a) => /Ouvrir la page/.test(a.textContent)).getAttribute('href'),
    );
    await p.goto(page);
    await p.click('texte=Partager une image');
    await p.see(/Image enregistrée/, 'main');
  },
  async 'pages par commune'({ p }) {
    const [dep] = (await readdir(`${dir}/prix`, { withFileTypes: true })).filter((d) => d.isDirectory() && d.name === 'corse-du-sud');
    await p.goto(`prix/${dep.name}/`);
    await p.fill('.tools input', 'ajac');
    await p.until('une seule commune', () => [...document.querySelectorAll('.list tbody tr')].filter((r) => !r.hidden).length === 1);
    await p.fill('.tools input', 'zzz');
    await p.see(/Aucune commune de ce nom/, 'body');
    await p.fill('.tools input', ' ');
    await p.choose('.tools select', 'cher');
    await p.choose('.tools select', 'bas');
    await p.choose('.tools select', 'n');
    await p.choose('.tools select', 'cher');
    const top = await p.eval(() =>
      [...document.querySelectorAll('.list tbody tr')].slice(0, 5).map((r) => +r.cells[1].textContent.replace(/\D/g, '')),
    );
    assert.deepEqual(
      top,
      [...top].sort((a, b) => b - a),
    );
    await p.goto('prix/');
    await p.fill('.tools input', 'ajaccio');
    await p.see(/Ajaccio/, '.found');
    await p.key('Enter');
    await p.see(/Prix au m² à Ajaccio/, 'h1');
    // Le site d'essai réduit n'a pas toujours les indicateurs. La rubrique s'ouvre ici avant l'arrivée du script.
    if (!(await p.eval(() => !!document.querySelector('.folds')))) return;
    await p.eval(() => document.querySelector('.folds details').setAttribute('open', ''));
    await p.until('noms devenus des boutons', () => document.querySelector('.folds .ask'));
    await p.eval(() => document.querySelector('.folds .ask').click());
    await p.see(/Source/, '.folds .why');
  },
};
const phones = new Set(TRIPS.phone);
delete TRIPS.phone;

const browser = await openBrowser(),
  names = Object.keys(TRIPS).filter((n) => !only || n.includes(only)),
  queue = [...names];
let failed = 0;
async function run(name) {
  let rules = [];
  const site = await serve(dir, async (path) => {
    for (const r of rules) if (r.re.test(path)) return r.answer();
    const list = TILES[path.match(/^\/data\/(\w+)\//)?.[1]];
    return SAMPLES[path] ?? (list && JSON.stringify(list));
  });
  const add = (re, answer) => {
    const rule = { re, answer };
    rules.push(rule);
    return () => {
      rules = rules.filter((r) => r !== rule);
    };
  };
  const hold = (re) => {
    let open;
    const gate = new Promise((ok) => (open = ok));
    const forget = add(re, () => gate);
    return () => (forget(), open());
  };
  const p = await browser.open(site.base, { phone: phones.has(name), services }),
    start = Date.now();
  let problem = '';
  try {
    await TRIPS[name]({ p, hold, cut: (re, code = 500) => add(re, () => code) });
  } catch (e) {
    problem = e.message;
  }
  problem = [problem, ...p.errors].filter(Boolean).join(' | ').replace(/\s+/g, ' ').slice(0, 1300);
  if (problem) failed++;
  console.log(problem ? `::error::${name} : ${problem}` : `${name} : réussi en ${((Date.now() - start) / 1000).toFixed(1)} s`);
  await p.close();
  site.close();
}
try {
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      while (queue.length) await run(queue.shift());
    }),
  );
} finally {
  await browser.close();
}
if (!only) {
  console.log('\nFonctions exécutées par les parcours :');
  const tests = new URL('../test/', import.meta.url),
    units = (
      await Promise.all((await readdir(tests)).filter((f) => f.endsWith('.test.mjs')).map((f) => readFile(new URL(f, tests), 'utf8')))
    ).join('\n');
  for (const f of (await readdir(new URL('../js/', import.meta.url))).sort()) {
    const list = [...(browser.used.get(`js/${f}`)?.values() || [])];
    if (f === 'worker.js') continue; // il tourne à part, hors de cette mesure ; sans lui, aucune vente ne s'afficherait
    const part = list.length ? Math.round((list.filter((x) => x.run).length / list.length) * 100) : 0;
    const never = list.filter((x) => !x.run && x.name).map((x) => x.name);
    console.log(`${String(part).padStart(4)} % ${f}${never.length ? ` ; jamais : ${[...new Set(never)].join(', ')}` : ''}`);
    if (part < LOWEST && !units.includes(`js/${f}'`)) {
      failed++;
      console.log(`::error::${f} n'est exécuté qu'à ${part} % : ajoutez un parcours`);
    }
  }
}
if (failed) process.exitCode = 1;
