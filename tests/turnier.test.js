// Ausführen mit: node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const Turnier = require('../docs/lib/turnier.js');

const basis = {
  gruppen: [{ id: 'A', name: 'Gruppe A', teams: ['Rot', 'Blau', 'Grün'] }],
  spiele: [
    { id: '1', gruppe: 'A', heim: 'Rot', gast: 'Blau' },
    { id: '2', gruppe: 'A', heim: 'Blau', gast: 'Grün' },
    { id: '3', gruppe: 'A', heim: 'Grün', gast: 'Rot' },
    { id: 'F', runde: 'Finale', name: 'Finale', heim: { gruppe: 'A', platz: 1 }, gast: { gruppe: 'A', platz: 2 } },
  ],
  platzierungen: [{ platz: 1, team: { sieger: 'F' } }, { platz: 2, team: { verlierer: 'F' } }],
};

test('3/1/0 Punkte und Tordifferenz', () => {
  const r = Turnier.berechne(basis, { spiele: { 1: { heim: 2, gast: 0 }, 2: { heim: 1, gast: 1 } } });
  const t = r.gruppen.A.tabelle;
  assert.deepStrictEqual(t.map((z) => [z.team, z.punkte, z.tordifferenz]), [
    ['Rot', 3, 2], ['Blau', 1, -2], ['Grün', 1, 0],
  ].sort((a, b) => b[1] - a[1] || b[2] - a[2]));
  assert.strictEqual(r.gruppen.A.abgeschlossen, false);
  assert.strictEqual(r.gespielt, 2);
});

test('Punktgleichheit: Tordifferenz entscheidet', () => {
  // Alle 3 Punkte; Rot +3, Grün +1, Blau -4
  const r = Turnier.berechne(basis, { spiele: {
    1: { heim: 4, gast: 0 }, 2: { heim: 3, gast: 1 }, 3: { heim: 2, gast: 1 },
  } });
  assert.deepStrictEqual(r.gruppen.A.tabelle.map((z) => z.team), ['Rot', 'Grün', 'Blau']);
  assert.deepStrictEqual(r.gruppen.A.tabelle.map((z) => z.platz), [1, 2, 3]);
});

test('Finale wird nach Abschluss der Gruppe besetzt, Sieger/Verlierer aufgelöst', () => {
  const erg = { spiele: { 1: { heim: 2, gast: 0 }, 2: { heim: 1, gast: 0 }, 3: { heim: 0, gast: 0 } } };
  let r = Turnier.berechne(basis, erg);
  const f = r.spiele.find((s) => s.id === 'F');
  assert.strictEqual(f.heim.name, 'Rot');
  assert.strictEqual(f.gast.name, 'Blau');
  assert.strictEqual(r.platzierungen[0].team.name, null);

  erg.spiele.F = { heim: 1, gast: 1, sieger: 'gast' };
  r = Turnier.berechne(basis, erg);
  assert.strictEqual(r.platzierungen[0].team.name, 'Blau');
  assert.strictEqual(r.platzierungen[1].team.name, 'Rot');
});

test('Offene Gruppe: Platzhalter statt Name', () => {
  const r = Turnier.berechne(basis, { spiele: {} });
  const f = r.spiele.find((s) => s.id === 'F');
  assert.strictEqual(f.heim.name, null);
  assert.strictEqual(f.heim.label, '1. Gruppe A');
});

test('Kompletter Gleichstand wird erkannt und nicht geraten', () => {
  const r = Turnier.berechne(basis, { spiele: {
    1: { heim: 1, gast: 1 }, 2: { heim: 1, gast: 1 }, 3: { heim: 1, gast: 1 },
  } });
  assert.ok(r.gruppen.A.tabelle.every((z) => z.platz === 1 && z.geteilt));
  const f = r.spiele.find((s) => s.id === 'F');
  assert.strictEqual(f.heim.name, null);
  assert.match(f.heim.label, /Gleichstand/);
});

test('Korrektur: geändertes Ergebnis ersetzt das alte vollständig', () => {
  const r = Turnier.berechne(basis, { spiele: { 1: { heim: 0, gast: 3 } } });
  const blau = r.gruppen.A.tabelle.find((z) => z.team === 'Blau');
  assert.strictEqual(blau.punkte, 3);
  assert.strictEqual(blau.spiele, 1);
});

// ---------- Echter Spielplan: direkter Vergleich & Neunmeterschießen ----------
const echt = require('../docs/data/turnier.json');

test('Spielplan: E1 doppelte Runde, E2 einfache Runde + Finale/Platz 3', () => {
  const r = Turnier.berechne(echt, { spiele: {} });
  assert.strictEqual(r.gruppen.E1.gesamt, 6);
  assert.strictEqual(r.gruppen.E2.gesamt, 6);
  assert.strictEqual(r.gesamt, 14);
  assert.strictEqual(r.spiele.find((s) => s.id === '14').heim.label, '1. E2 – Vorrunde');
});

test('Direkter Vergleich entscheidet, wenn Punkte, Differenz und Tore gleich sind', () => {
  // Ruhpolding 1 und Inzell 1: je 4 Punkte, 3:5 Tore. Direkt: 1:1 und 2:1 für Ruhpolding.
  const erg = { spiele: {
    2: { heim: 1, gast: 1 },  // Inzell 1 - Ruhpolding 1
    8: { heim: 2, gast: 1 },  // Ruhpolding 1 - Inzell 1
    6: { heim: 0, gast: 1 },  // Ruhpolding 1 - Chieming 1
    12: { heim: 2, gast: 0 }, // Chieming 1 - Ruhpolding 1
    4: { heim: 0, gast: 1 },  // Chieming 1 - Inzell 1
    10: { heim: 0, gast: 2 }, // Inzell 1 - Chieming 1
  } };
  const t = Turnier.berechne(echt, erg).gruppen.E1.tabelle;
  const inz = t.find((z) => z.team === 'SC Inzell 1');
  const ruh = t.find((z) => z.team === 'SV Ruhpolding 1');
  assert.deepStrictEqual([inz.punkte, inz.tordifferenz, inz.tore], [ruh.punkte, ruh.tordifferenz, ruh.tore]);
  assert.deepStrictEqual(t.map((z) => [z.team, z.platz, z.geteilt]), [
    ['TSV Chieming 1', 1, false], ['SV Ruhpolding 1', 2, false], ['SC Inzell 1', 3, false],
  ]);
});

test('Kompletter Gleichstand -> Neunmeterschießen nötig, danach aufgelöst', () => {
  const alle = {};
  for (const s of echt.spiele.filter((x) => x.gruppe === 'E2')) alle[s.id] = { heim: 1, gast: 1 };
  let r = Turnier.berechne(echt, { spiele: alle });
  assert.deepStrictEqual(r.gruppen.E2.gleichstaende.length, 1);
  assert.strictEqual(r.gruppen.E2.gleichstaende[0].length, 4);
  assert.strictEqual(r.spiele.find((s) => s.id === '14').heim.name, null);

  const reihenfolge = ['TSV Chieming 2', 'SC Inzell 2', 'SV Ruhpolding 3', 'SV Ruhpolding 2'];
  r = Turnier.berechne(echt, { spiele: alle, entscheidungen: { E2: reihenfolge } });
  assert.deepStrictEqual(r.gruppen.E2.tabelle.map((z) => z.team), reihenfolge);
  assert.deepStrictEqual(r.gruppen.E2.gleichstaende, []);
  assert.strictEqual(r.spiele.find((s) => s.id === '14').heim.name, 'TSV Chieming 2');
  assert.strictEqual(r.spiele.find((s) => s.id === '13').gast.name, 'SV Ruhpolding 2');
});

test('Endstand E1 aus der Tabelle, E2 aus Finale und Spiel um Platz 3', () => {
  // Jede Mannschaft hat eine feste "Stärke" = Tore pro Spiel -> eindeutige Tabellen
  const staerke = {};
  echt.gruppen.forEach((g) => g.teams.forEach((t, i) => { staerke[t] = i; }));
  const erg = { spiele: {} };
  for (const s of echt.spiele.filter((x) => x.gruppe)) erg.spiele[s.id] = { heim: staerke[s.heim], gast: staerke[s.gast] };
  erg.spiele['13'] = { heim: 0, gast: 3 };
  erg.spiele['14'] = { heim: 2, gast: 2, sieger: 'gast' };
  const r = Turnier.berechne(echt, erg);
  const e1 = r.endstand.find((e) => e.klasse === 'E1');
  const e2 = r.endstand.find((e) => e.klasse === 'E2');
  assert.ok(e1.plaetze.every((p) => p.team.name));
  assert.ok(e2.plaetze.every((p) => p.team.name));
  const f = r.spiele.find((s) => s.id === '14');
  assert.strictEqual(e2.plaetze[0].team.name, f.gast.name);
});
