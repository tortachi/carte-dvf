// Écrit mentions/index.html (mentions légales, vie privée) et 404.html.
// Usage : node scripts/build-infos.mjs   (après build-pages, qui écrit le plan du site)
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { REPORT, shell, SITE } from './build-pages.mjs';

export const mentions = () =>
  shell({
    title: 'Mentions légales et vie privée | Au m²',
    description: 'Éditeur, hébergeur, données transmises et données gardées sur votre appareil.',
    path: 'mentions/index.html',
    depth: 1,
    crumbs: [['Mentions légales', null]],
    body: `<h1>Mentions légales et vie privée</h1>
<h2>Éditeur</h2>
<p>Ce site est édité par un particulier, à titre non professionnel. Comme le permet l’article 1-1 de la loi du 21 juin 2004 pour la confiance dans l’économie numérique, il garde l’anonymat et indique son hébergeur.</p>
<p>Site indépendant, sans lien avec l’administration.</p>
<h2>Hébergeur</h2>
<p>GitHub, Inc., 88 Colin P. Kelly Jr. Street, San Francisco, CA 94107, États-Unis.</p>
<h2>Vie privée</h2>
<p>Ce site n’a ni compte, ni publicité, ni mesure d’audience, et il ne dépose pas de cookie.</p>
<p><b>Sur votre appareil.</b> Vos biens enregistrés et vos notes de visite, vos dernières recherches, les derniers risques lus chez Géorisques, votre record au jeu et le choix du mode sombre restent dans votre navigateur. Il garde aussi les fichiers du site et les dernières pages lues, pour qu’elles s’ouvrent sans connexion. Effacer les données du site dans votre navigateur les supprime.</p>
<p><b>Vos revenus.</b> S’ils sont saisis sur la page « Préparer un achat », ils ne quittent pas votre appareil et ne sont pas gardés. Le prix et l’apport figurent dans l’adresse de la page : évitez de la partager si vous voulez les garder pour vous.</p>
<p><b>Chez l’hébergeur.</b> GitHub enregistre l’adresse IP des visiteurs pour des raisons de sécurité, selon <a href="https://docs.github.com/fr/site-policy/privacy-policies/github-general-privacy-statement">sa politique de confidentialité</a>.</p>
<p><b>Auprès de services publics.</b> Votre navigateur interroge directement l’IGN pour le fond de carte et les adresses que vous cherchez. Quand vous ouvrez une parcelle ou affichez une couche, il demande aussi l’endroit concerné à l’IGN, à l’ADEME, à l’Éducation nationale, à Géorisques (BRGM), à data.gouv.fr pour la carte des sols argileux ou, pour les permis de construire, au ministère de la Transition écologique. La page « Remonter le temps » demande à l’IGN ses photos anciennes et le nom de la commune que vous regardez. « Vivre près du travail » envoie à l’IGN l’adresse du travail pour la situer et calculer les trajets en voiture ou à pied (ceux en transports en commun se calculent sur votre appareil), et « Où tape le soleil ? » l’endroit affiché pour connaître ses bâtiments et son relief. Ces services voient alors votre adresse IP.</p>
<p><b>Votre position.</b> Elle n’est demandée que si vous touchez le bouton de localisation. Elle sert à centrer la carte, qui charge ensuite le fond de cet endroit auprès de l’IGN.</p>
<h2>Données de ventes</h2>
<p>Les ventes viennent des <a href="https://www.data.gouv.fr/datasets/demandes-de-valeurs-foncieres-geolocalisees">Demandes de valeurs foncières</a>, publiées par la DGFiP sans le nom des acheteurs ni des vendeurs. Il est interdit de s’en servir pour identifier des personnes, ou de rendre les ventes trouvables par un moteur de recherche.</p>
<p>Une erreur dans une vente se corrige auprès de l’administration, qui publie ces données.</p>
<h2>Propriétaires des parcelles</h2>
<p>La fiche d’une parcelle dit si elle appartient à une collectivité, un bailleur social, une société ou une association, d’après les <a href="https://www.data.gouv.fr/datasets/fichiers-des-locaux-et-des-parcelles-des-personnes-morales">fichiers des personnes morales</a> de la DGFiP. Ce fichier ne contient pas les particuliers. Le nom d’une société civile, d’une copropriété ou d’une succession n’est pas repris, car il peut désigner une famille. Pour faire retirer un nom, écrivez-nous.</p>
<h2>Nous écrire</h2>
<p><a href="${REPORT}">Signalez une erreur ou posez une question</a> sur GitHub, avec un compte gratuit. Votre message y est public.</p>
<h2>Réutiliser le site</h2>
<p>Le code est libre, sous <a href="https://github.com/tortachi/carte-dvf/blob/main/LICENSE">licence MIT</a>. Les données gardent <a href="https://github.com/tortachi/carte-dvf/blob/main/docs/donnees.md">les licences de leurs producteurs</a>.</p>`,
  });

/** GitHub sert cette page à n'importe quelle adresse : ses liens doivent être complets. */
export const missing = () =>
  shell({
    title: 'Page introuvable | Au m²',
    description: 'Cette adresse ne mène à aucune page.',
    path: '404.html',
    base: SITE,
    index: false,
    crumbs: [['Page introuvable', null]],
    body: `<h1>Page introuvable</h1>
<p>Cette adresse ne mène à aucune page. Une commune qui a trop peu de ventes n’a pas de page, mais ses ventes restent visibles sur la carte.</p>
<p class="actions"><a class="btn main" href="${SITE}">Ouvrir la carte</a><a class="btn" href="${SITE}prix/">Chercher une commune</a></p>`,
  });

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  await mkdir(`${root}mentions`, { recursive: true });
  await writeFile(`${root}mentions/index.html`, mentions());
  await writeFile(`${root}404.html`, missing());
  const map = await readFile(`${root}sitemap.xml`, 'utf8'),
    url = `<url><loc>${SITE}mentions/</loc></url>`;
  if (!map.includes(url)) await writeFile(`${root}sitemap.xml`, map.replace('</urlset>', `${url}\n</urlset>`));
  console.log('Mentions légales et page 404');
}
