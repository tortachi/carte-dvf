import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../js/soleil.js';

const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what ?? ''} ${a} au lieu de ${b}`);
const PARIS = [2.3522, 48.8566];
const noon = (day, at) => S.dayOf(day, at).reduce((a, b) => (b.alt > a.alt ? b : a));
test('soleil : hauteurs et heures connues', () => {
  near(noon('2026-12-21', PARIS).alt, 90 - 48.8566 - 23.44, 0.1);
  near(noon('2026-06-21', PARIS).alt, 90 - 48.8566 + 23.44, 0.1);
  near(noon('2026-03-21', PARIS).alt, 90 - 48.8566, 0.5);
  near(noon('2026-12-21', PARIS).az, 180, 2.5);
  // Lever et coucher à Paris : 8 h 41 et 16 h 56 en décembre, 5 h 47 et 21 h 58 en juin (la réfraction, ignorée ici, ajoute quelques minutes).
  const [dec, jun] = ['2026-12-21', '2026-06-21'].map((d) => S.dayOf(d, PARIS));
  near(dec[0].t, 521, 15, 'lever');
  near(dec.at(-1).t, 1016, 20, 'coucher');
  near(jun[0].t, 347, 15, 'lever');
  near(jun.at(-1).t, 1318, 20, 'coucher');
  // À La Réunion, le soleil de décembre passe presque à la verticale, celui de juin au nord.
  near(noon('2026-06-21', [55.45, -20.88]).alt, 45.7, 0.3);
  const north = noon('2026-06-21', [55.45, -20.88]).az;
  assert.ok(north < 5 || north > 355);
});
test('soleil : chaque territoire a son heure', () => {
  const at = { Paris: PARIS, Martinique: [-61, 14.6], Cayenne: [-52.3, 4.9], Reunion: [55.5, -21], Mayotte: [45.2, -12.8] };
  for (const [k, v] of Object.entries(at)) assert.ok(S.zoneOf(v).endsWith(k), k);
  assert.equal(S.instant('2026-07-01', 0, 'Europe/Paris'), Date.parse('2026-06-30T22:00:00Z'));
  assert.equal(S.instant('2026-12-21', 90, 'Europe/Paris'), Date.parse('2026-12-21T00:30:00Z'));
  assert.equal(S.instant('2026-12-21', 0, 'Indian/Reunion'), Date.parse('2026-12-20T20:00:00Z'));
});
const deg = (l, o = PARIS) => l.map(S.plane(o).from);
const box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]]; // prettier-ignore
const make = (l) => S.blocks(l.map(([rings, hauteur, sol = 0]) => ({ geometry: { type: 'MultiPolygon', coordinates: [rings.map((r) => deg(r))] }, properties: { hauteur, altitude_minimale_sol: sol } })), PARIS); // prettier-ignore
const south = { az: 180, alt: 30 };
test('soleil : un bâtiment cache le soleil à la bonne distance', () => {
  const list = make([[[box(-20, -40, 40, 10)], 20]]), // mur à 30 m au sud, 20 m de haut
    see = (alt, more = {}) => S.lit({ xy: [0, 0], z: 0, ground: 0, ...more }, { az: 180, alt }, list, null);
  // Le bord nord est à 30 m : l'ombre l'atteint sous atan(20/30) = 33,7°.
  assert.deepEqual([see(33), see(34.5)], [false, true]);
  assert.equal(see(33, { z: 10 }), true); // plus haut dans l'immeuble, on voit par-dessus
  assert.equal(see(34.5, { ground: -10 }), false); // en contrebas, l'ombre porte plus loin
  assert.equal(see(20, { ground: null }), false);
  assert.equal(S.lit({ xy: [0, 0], z: 0, ground: 0 }, { az: 90, alt: 5 }, list, null), true); // à l'est, rien
  assert.equal(S.lit({ xy: [0, 0], z: 0, ground: 0, normal: 0 }, { az: 180, alt: 60 }, list, null), false); // une façade nord tourne le dos au sud
});
test('soleil : une cour et un relief', () => {
  const [court] = make([[[box(-30, -30, 60, 60), box(-10, -10, 20, 20)], 10]]);
  assert.deepEqual([S.inside([0, 0], court), S.inside([20, 0], court), S.inside([40, 0], court)], [false, true, false]);
  assert.equal(S.lit({ xy: [0, 0], z: 0, ground: 0 }, { az: 180, alt: 40 }, [court], null), false);
  assert.equal(S.lit({ xy: [0, 0], z: 0, ground: 0 }, { az: 180, alt: 50 }, [court], null), true);
  // Une montagne de 1 000 m à 5 510 m, plein sud seulement.
  const heights = S.around(PARIS).map((_, i) => (i === 1 + 18 * S.FAR.length + S.FAR.indexOf(5510) ? 1100 : 100)),
    line = S.skyline(heights);
  near(S.horizon(line, 180), 10.3, 0.2);
  near(S.horizon(line, 175), 5.1, 0.2);
  assert.deepEqual([S.horizon(line, 0), S.horizon(null, 90)], [0, 0]);
  assert.equal(S.lit({ xy: [0, 0], z: 0, ground: 0 }, { az: 180, alt: 9 }, [], line), false);
  assert.equal(Math.max(...S.skyline(heights.map(() => -99999))), 0); // la mer ne cache rien
  assert.equal(heights.length, 1 + S.TURN * S.FAR.length);
  near(S.around(PARIS)[1][1], PARIS[1] + 150 / 111320, 1e-9);
});
test('soleil : tranches d’une journée', () => {
  const day = S.dayOf('2026-12-21', PARIS),
    open = S.spells({ xy: [0, 0], z: 0, ground: 0 }, day, [], null);
  assert.equal(open.length, 1);
  near(S.total(open), 490, 20);
  // Une tour au sud coupe la journée en deux.
  const cut = S.spells({ xy: [0, 0], z: 0, ground: 0 }, day, make([[[box(-5, -40, 10, 10)], 60]]), null);
  assert.equal(cut.length, 2);
  assert.ok(S.total(cut) < S.total(open));
});
test('soleil : façades, sans les murs mitoyens', () => {
  const list = make([[[box(0, 0, 10, 8)], 9], [[box(10, 0, 10, 8)], 9]]), // prettier-ignore
    names = S.facades(list[0], list).map((f) => f.name);
  assert.deepEqual(names, ['nord', 'sud', 'ouest']);
  const back = make([[[[...box(0, 0, 10, 8)].reverse()], 9]]);
  assert.deepEqual(S.facades(back[0], back).map((f) => f.name), ['nord', 'est', 'sud', 'ouest']); // prettier-ignore
  const wall = S.facades(back[0], back)[2];
  near(wall.normal, 180, 0.1);
  near(wall.xy[1], -0.4, 0.01);
  assert.equal(S.lit({ xy: wall.xy, z: 1.5, ground: 0, normal: wall.normal }, south, back, null), true);
  assert.deepEqual([S.compass(359), S.compass(-90), S.compass(135)], ['nord', 'ouest', 'sud-est']);
  assert.equal(S.nearest(list, [5, 4]), list[0]);
  assert.equal(S.nearest(list, [25, 4]), list[1]);
  assert.equal(S.nearest(list, [90, 4]), null);
});
test('soleil : l’ombre dessinée suit le calcul', () => {
  const [b] = make([[[box(0, 0, 10, 10)], 10]]),
    area = (l) => l.reduce((n, [x, y], i) => n + l[(i + l.length - 1) % l.length][0] * y - x * l[(i + l.length - 1) % l.length][1], 0),
    shapes = S.shadow(b, { az: 180, alt: 45 });
  assert.equal(shapes.length, 5);
  near(Math.max(...shapes.flat().map((p) => p[1])), 20, 0.01); // 10 m de haut à 45° : 10 m d'ombre au nord
  assert.ok(shapes.every((l) => area(l) >= 0));
  near(Math.max(...S.shadow(b, { az: 180, alt: 0.1 }).flat().map((p) => p[1])), 710, 0.1); // prettier-ignore
  assert.equal(S.blocks([{ geometry: null, properties: {} }, { geometry: { type: 'Polygon', coordinates: [deg(box(0, 0, 3, 3))] }, properties: { hauteur: null, altitude_minimale_sol: -1000 } }], PARIS)[0].foot, null); // prettier-ignore
});
test('soleil : mots et adresse', () => {
  const plain = (s) => s.replace(/\u00a0/g, ' ');
  assert.deepEqual([S.clock(600), S.clock(605), S.length(0), S.length(50), S.length(130)].map(plain), ['10 h', '10 h 05', 'aucun soleil', '50 min', '2 h 10']); // prettier-ignore
  assert.equal(plain(S.said([[600, 610], [700, 760]])), 'de 10 h à 10 h 10, de 11 h 40 à 12 h 40'); // prettier-ignore
  assert.equal(S.said([]), 'jamais');
  const v = { day: '12-21', time: 840, whole: true, spot: [-1.1, 45.5] };
  assert.deepEqual(S.readView(S.writeView({ lat: 45.5, lng: -1.1 }, 17, v)), { ...v, at: { center: [-1.1, 45.5], zoom: 17 } });
  assert.deepEqual(S.readView('#c=99,0,5&j=13-21&t=20&p=1'), { at: null, day: '', time: null, whole: false, spot: null });
});
