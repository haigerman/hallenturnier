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
