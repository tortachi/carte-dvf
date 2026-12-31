// Suivi d'un bien enregistré : rendez-vous de visite, grille notée, étapes et documents. Affichage et règles ; l'écriture est dans la fiche.
import { h } from './ui.js';

/** Clé gardée sur l'appareil, puis nom affiché : ne jamais renommer une clé. */
export const GRADES = {
  lumiere: 'Lumière',
  calme: 'Calme',
  etat: 'État général',
  plan: 'Disposition des pièces',
  quartier: 'Quartier',
  dehors: 'Extérieur, vue',
  froid: 'Chauffage, isolation',
  rangement: 'Rangements, parking',
};
export const STEPS = {
  visite2: 'Revoir le bien à une autre heure',
  simulation: 'Accord de principe de la banque',
  offre: 'Offre écrite envoyée',
  acceptee: 'Offre acceptée',
  compromis: 'Compromis ou promesse signé',
  retractation: 'Dix jours pour se rétracter passés',
  pret: 'Offre de prêt reçue, puis acceptée après dix jours',
  assurance: 'Assurance du logement prise',
  acte: 'Acte signé chez le notaire',
};
export const PAPERS = {
  diagnostics: 'Dossier de diagnostics',
  taxe: 'Dernière taxe foncière',
  factures: 'Factures d’énergie et de travaux',
  titre: 'Titre de propriété du vendeur',
  assemblees: 'Trois derniers comptes rendus d’assemblée (copropriété)',
  charges: 'Relevé des charges et travaux votés (copropriété)',
  reglement: 'Règlement de copropriété',
  permis: 'Permis et déclarations des extensions',
};
const IDS = new Set([...Object.keys(STEPS), ...Object.keys(PAPERS)]);
/** Ce qui est valable parmi les champs du suivi ; une clé inconnue ou une note hors de 1 à 5 est écartée. */
export function cleanFollow(x) {
  const grades = Object.fromEntries(Object.entries(x.grades && typeof x.grades === 'object' ? x.grades : {}).filter(([k, v]) => Object.hasOwn(GRADES, k) && Number.isInteger(v) && v >= 1 && v <= 5)), // prettier-ignore
    done = [...new Set(Array.isArray(x.done) ? x.done : [])].filter((k) => IDS.has(k));
  return {
    ...(Object.keys(grades).length && { grades }),
    ...(done.length && { done }),
    ...(isMoment(x.visit) && { visit: x.visit }),
  };
}
export const isMoment = (v) => typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(v) && !Number.isNaN(Date.parse(v));
/** Moyenne des critères notés, ou null. */
export function score(grades) {
  const l = Object.values(grades ?? {});
  return l.length ? l.reduce((a, b) => a + b, 0) / l.length : null;
}
export const sayScore = (grades) => {
  const v = score(grades);
  return v === null ? '' : `${v.toFixed(1).replace('.', ',')} sur 5`;
};

const escaped = (t) => t.replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, '\\n');
/** Coupe à 74 octets, sans couper une lettre accentuée. */
const folded = (line) => {
  const out = [''];
  let size = 0;
  for (const c of line) {
    const n = new TextEncoder().encode(c).length;
    if (size + n > 74) {
      out.push(' ');
      size = 1;
    }
    out[out.length - 1] += c;
    size += n;
  }
  return out.join('\r\n');
};
/** Visite en fichier d'agenda, à l'heure du téléphone, avec un rappel une heure avant. */
export function visitFile({ id, label, visit, link }, now = new Date()) {
  const start = `${visit.replace(/[-:]/g, '')}00`;
  return `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Au m2//FR
BEGIN:VEVENT
UID:${id}-${start}@au-m2
DTSTAMP:${now.toISOString().replace(/[-:]|\.\d+/g, '')}
DTSTART:${start}
DURATION:PT45M
SUMMARY:${escaped(`Visite : ${label}`)}
LOCATION:${escaped(label)}${link ? `\nDESCRIPTION:${escaped(link)}` : ''}
BEGIN:VALARM
ACTION:DISPLAY
DESCRIPTION:Visite
TRIGGER:-PT1H
END:VALARM
END:VEVENT
END:VCALENDAR
`
    .split('\n')
    .map(folded)
    .join('\r\n');
}

/** « read » rend le bien tel qu'il est gardé, « keep(clé, valeur) » l'écrit. */
export function followUp(read, keep) {
  const x = read() ?? {},
    total = h('p', { role: 'status' });
  const say = () => {
    const t = sayScore(read()?.grades);
    total.textContent = t ? `Note : ${t}` : 'Notez pendant la visite, puis comparez vos biens.';
  };
  const calendar = h(
    'button',
    {
      type: 'button',
      class: 'btn',
      hidden: !isMoment(x.visit),
      onclick: () => {
        const url = URL.createObjectURL(new Blob([visitFile(read())], { type: 'text/calendar' }));
        h('a', { href: url, download: 'visite.ics' }).click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      },
    },
    'Ajouter à mon agenda',
  );
  const ticks = (names) =>
    Object.entries(names).map(([k, t]) =>
      h(
        'label',
        { class: 'tick' },
        h('input', {
          type: 'checkbox',
          checked: (x.done ?? []).includes(k),
          onchange: (e) => {
            const done = (read()?.done ?? []).filter((d) => d !== k);
            keep('done', e.target.checked ? [...done, k] : done);
          },
        }),
        t,
      ),
    );
  say();
  return h(
    'div',
    { class: 'folds' },
    h(
      'details',
      {},
      h('summary', {}, 'Visite'),
      h(
        'div',
        { class: 'est' },
        h(
          'label',
          { class: 'wide' },
          'Jour et heure',
          h('input', {
            type: 'datetime-local',
            value: x.visit ?? '',
            onchange: (e) => {
              keep('visit', e.target.value);
              calendar.hidden = !isMoment(e.target.value);
            },
          }),
        ),
      ),
      h('p', {}, calendar),
      h(
        'div',
        { class: 'est' },
        Object.entries(GRADES).map(([k, t]) =>
          h(
            'label',
            {},
            t,
            h(
              'select',
              {
                onchange: (e) => {
                  const { [k]: _, ...rest } = read()?.grades ?? {};
                  keep('grades', +e.target.value ? { ...rest, [k]: +e.target.value } : rest);
                  say();
                },
              },
              ['', 1, 2, 3, 4, 5].map((v) =>
                h('option', { value: v, selected: v === (x.grades?.[k] ?? '') }, v ? `${v} sur 5` : 'À noter'),
              ),
            ),
          ),
        ),
      ),
      total,
    ),
    h('details', {}, h('summary', {}, 'Étapes de l’achat'), ticks(STEPS)),
    h('details', {}, h('summary', {}, 'Documents à demander'), ticks(PAPERS)),
  );
}
