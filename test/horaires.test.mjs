import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARRIVE, BOARD, commutes, open } from '../js/horaires.js';
import { active, clock, compact, fresh, gaps, lineName, ordinary, skipped } from '../scripts/build-transports.mjs';
import { REGIONS } from '../scripts/regions-transports.mjs';

const KM = 1 / 111.32; // degrés de latitude par kilomètre
/** Arrêts sur un axe nord-sud, en kilomètres. */
const net = (trips, stops) => open({ nom: 'Essai', jour: '2027-01-12', ...compact(trips, new Map(Object.entries(stops).map(([k, y]) => [k, [48 + y * KM, 2]]))) }); // prettier-ignore
const at = (y) => [2, 48 + y * KM];
test('horaires : trajet direct, correspondance et marche', () => {
  const n = net(
    [
      { line: 'Bus 1', stops: ['a', 'b'], times: [480, 500] },
      { line: 'Bus 1', stops: ['a', 'b'], times: [485, 505] },
      { line: 'RER B', stops: ['b2', 'c'], times: [512, 530] },
      { line: 'Bus 9', stops: ['x', 'c'], times: [400, 420] },
    ],
    { a: 0, b: 20, b2: 20.2, c: 50, x: 80 },
  );
  assert.equal(n.day, '2027-01-12');
  const [a, b, far, home, x] = commutes(n, at(50), [at(0), at(20), at(100), at(50.3), at(80)], 90);
  // 8 h 05 au plus tard (3 minutes d'avance) : bus, 200 m à pied, RER, arrivée 8 h 50.
  assert.deepEqual(a, { min: 530 - 482, leave: 482, lines: ['Bus 1', 'RER B'] });
  assert.equal(b.lines[0], 'RER B');
  assert.equal(b.leave, 512 - BOARD - 3); // 200 m jusqu'à l'autre arrêt
  assert.equal(far, null);
  assert.deepEqual([home.min, home.lines], [5, []]); // à pied
  assert.equal(x, null); // trop tôt : arrivé bien avant 8 h 30, trajet de plus de 90 minutes
  assert.equal(commutes(n, at(50), [at(0)], 40)[0], null);
  assert.equal(commutes(n, at(300), [at(0)], 90)[0], null); // aucun arrêt près du travail
});
test('horaires : même résultat qu’une recherche exhaustive', () => {
  let seed = 7;
  const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (let round = 0; round < 25; round++) {
    const stops = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`s${i}`, i * 3 + (i % 3 ? 0 : 2.85)])),
      keys = Object.keys(stops),
      trips = Array.from({ length: 40 }, (_, i) => {
        const l = [...new Set(Array.from({ length: 2 + rnd(3) }, () => keys[rnd(12)]))];
        let t = 430 + rnd(100);
        return { line: `L${i}`, stops: l, times: l.map((_, j) => (t += j && rnd(9))) };
      }).filter((t) => t.stops.length > 1),
      n = net(trips, stops),
      walk = (a, b) => Math.round((Math.abs(stops[a] - stops[b]) * 1000) / 58),
      work = 's5';
    // Exhaustif : l'heure la plus tardive à chaque arrêt, recalculée jusqu'à ce que plus rien ne change.
    let best = Object.fromEntries(keys.map((k) => [k, Infinity]));
    for (let target = ARRIVE[1]; target >= ARRIVE[0]; target -= 5) {
      const late = Object.fromEntries(keys.map((k) => [k, k === work ? target : walk(k, work) <= 15 ? target - walk(k, work) : -1])),
        ride = Object.fromEntries(keys.map((k) => [k, -1]));
      for (let again = true; again;) {
        again = false;
        for (const t of trips)
          for (let i = 0; i < t.stops.length; i++)
            for (let j = i + 1; j < t.stops.length; j++)
              if (t.times[j] <= late[t.stops[j]]) {
                const v = t.times[i] - BOARD;
                for (const k of keys) {
                  const w = k === t.stops[i] ? 0 : Math.abs(stops[k] - stops[t.stops[i]]) <= 0.45 ? walk(k, t.stops[i]) : null;
                  if (w === null) continue;
                  if (v - w > ride[k]) ride[k] = v - w;
                  if (v - w > late[k]) ((late[k] = v - w), (again = true));
                }
              }
      }
      for (const k of keys) if (ride[k] >= 0) best[k] = Math.min(best[k], target - ride[k]);
    }
    commutes(
      n,
      at(stops[work]),
      keys.map((k) => at(stops[k])),
      110,
    ).forEach((r, i) => {
      // prettier-ignore
      const k = keys[i];
      if (k === work) return;
      if (best[k] <= 110) assert.ok(r, `${round} ${k} : trajet manqué de ${best[k]} minutes`);
      if (!r?.lines.length) return;
      // Le trajet rendu ne compte pas l'attente au travail : il est au plus aussi long, à cinq minutes près.
      assert.ok(r.min <= best[k] && r.min > best[k] - 40, `${round} ${k} : ${r.min} et ${best[k]}`);
    });
  }
});
test('horaires : jour ordinaire et noms de lignes', () => {
  const week = { monday: '1', tuesday: '1', wednesday: '1', thursday: '1', friday: '1', saturday: '0', sunday: '0' },
    cal = [{ service_id: 'école', start_date: '20270104', end_date: '20270131', ...week }, { service_id: 'été', start_date: '20270701', end_date: '20270801', ...week }], // prettier-ignore
    dates = [{ service_id: 'école', date: '20270105', exception_type: '2' }, { service_id: 'plus', date: '20270114', exception_type: '1' }]; // prettier-ignore
  assert.deepEqual([...active('20270114', cal, dates)], ['école', 'plus']);
  assert.deepEqual([...active('20270105', cal, dates)], []);
  const n = new Map([['école', 10], ['plus', 2]]); // prettier-ignore
  assert.deepEqual(ordinary(new Date('2026-12-30T06:00:00Z'), cal, dates, n), { day: '20270114', n: 12 });
  assert.equal(ordinary(new Date('2028-01-01T06:00:00Z'), cal, dates, n), null);
  // Fichier qui s'arrête demain, ou vacances : le dernier jour bien rempli sert, sauf s'il date de plus de huit semaines.
  const old = [{ service_id: 'e', start_date: '20260901', end_date: '20261217', tuesday: '1', thursday: '1' }, { service_id: 'v', start_date: '20261218', end_date: '20270131', tuesday: '1', thursday: '1' }], // prettier-ignore
    size = (e, v) => new Map([['e', e], ['v', v]]); // prettier-ignore
  assert.deepEqual(ordinary(new Date('2026-12-30T06:00:00Z'), old, [], size(100, 40)), { day: '20261217', n: 100 });
  assert.deepEqual(ordinary(new Date('2026-12-30T06:00:00Z'), old, [], size(100, 90)), { day: '20261231', n: 90 });
  assert.equal(ordinary(new Date('2027-04-30T06:00:00Z'), old, [], size(100, 40)), null);
  const name = (route_short_name, route_type, route_long_name) => lineName({ route_short_name, route_type, route_long_name });
  assert.deepEqual([name('A', '2'), name('4', '1'), name('T3a', '0'), name('118', '3'), name('', '3', 'Navette du port'), name('H', '2')], ['RER A', 'Métro 4', 'Tram T3a', 'Bus 118', 'Navette du port', 'Train H']); // prettier-ignore
  // Les trains prennent le nom de leurs gares : « C30 » ne dit rien à personne.
  const train = (long, short = 'TER') => name(short, '2', long);
  assert.deepEqual([train('PARIS <> ARGENTAN <> GRANVILLE'), train('Saint-Étienne - Roanne', 'C30'), train('Orléans - Beaugency - Mer - Blois - Amboise - Tours'), train('22. Limoges - Brive (Via Uzerche)'), train('TER Hauts-de-France'), name('57', '204'), name('SUD_IV15', '100', 'Nice - Marseille'), name('I_910', '3')], ['Train Paris - Argentan - Granville', 'Train Saint-Étienne - Roanne', 'Train Orléans - Tours', 'Train Limoges - Brive', 'TER Hauts-de-France', 'Car 57', 'Train Nice - Marseille', 'Bus I 910']); // prettier-ignore
  const out = (route_type, route_short_name, route_long_name) => skipped({ route_type, route_short_name, route_long_name });
  assert.deepEqual([out('712', 'S1'), out('3', 'RPI 37'), out('2', '401A', 'Paris - Brest TGV'), out('1100', '1'), out('3', 'TAD_Littoral'), out('2', 'C30', 'Lyon - Vienne'), out('3', '118')], [true, true, true, true, true, false, false]); // prettier-ignore
  assert.deepEqual([clock('08:05:59'), clock(' 7:30:00'), clock('25:00:00'), clock('')], [485, 450, 1500, null]);
  assert.deepEqual(gaps([5, 7, 7]), [5, 2, 0]);
});
test('horaires : les trajets au même rythme ne sont écrits qu’une fois', () => {
  const t = (s) => ({ line: 'Bus 1', stops: ['b', 'a'], times: [s, s + 9] }),
    f = compact([t(500), t(480), t(480)], new Map([['a', [48, 2]], ['b', [48.01, 2.5]], ['seul', [0, 0]]])); // prettier-ignore
  assert.deepEqual(f, { lines: ['Bus 1'], stops: [480000, 20000, 100, 5000], trips: [[0, [1, -1], [0, 9], [480, 20]]] });
});
test('horaires : un département n’appartient qu’à une région', () => {
  const deps = Object.values(REGIONS).flatMap((r) => r.deps.split(' '));
  assert.equal(new Set(deps).size, deps.length);
  for (const r of Object.values(REGIONS))
    assert.ok(Object.keys(r.files).length && r.min > 0 && /^https:/.test(r.source) && /^https:/.test(r.licence), r.name);
});
test('horaires : ceux d’une région en panne servent 45 jours sans alerte', () => {
  const now = Date.parse('2027-03-01');
  assert.ok(fresh({ jour: '2027-01-19' }, now));
  assert.ok(!fresh({ jour: '2027-01-10' }, now));
  assert.ok(!fresh({}, now) && !fresh(undefined, now));
});
