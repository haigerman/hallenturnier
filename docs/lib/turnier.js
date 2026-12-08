/*
 * Gemeinsame Turnierlogik.
 * Wird von der Homepage (docs/) und der Android-App (android/) benutzt –
 * die App bekommt diese Datei beim Bauen automatisch mitgeliefert.
 *
 * Eingaben:
 *   turnier    – Inhalt von data/turnier.json (Teams, Gruppen, Spielplan, Regeln)
 *   ergebnisse – Inhalt von data/ergebnisse.json ({ spiele: { "<id>": { heim, gast } } })
 */
(function (global) {
  'use strict';

  const STANDARD_PUNKTE = { sieg: 3, unentschieden: 1, niederlage: 0 };
  const STANDARD_REIHENFOLGE = ['punkte', 'tordifferenz', 'tore'];
  const KRITERIEN = {
    punkte: 'Punkte',
    tordifferenz: 'Tordifferenz',
    tore: 'mehr erzielte Tore',
    direkter_vergleich: 'direkter Vergleich',
    entscheidung: 'Neunmeterschießen',
  };
  const WERTE = ['punkte', 'tordifferenz', 'tore'];

  function istGespielt(e) {
    return !!e && Number.isInteger(e.heim) && Number.isInteger(e.gast) && e.heim >= 0 && e.gast >= 0;
  }

  /** 'heim' | 'gast' | 'remis' | null (noch nicht gespielt) */
  function siegerSeite(e) {
    if (!istGespielt(e)) return null;
    if (e.heim > e.gast) return 'heim';
    if (e.gast > e.heim) return 'gast';
    if (e.sieger === 'heim' || e.sieger === 'gast') return e.sieger;
    return 'remis';
  }

  function spielName(spiel) {
    return spiel.name || ((spiel.runde || 'Spiel') + (spiel.gruppe ? '' : ' ' + spiel.id));
  }

  function gruppenName(gruppe) {
    return gruppe.name || 'Gruppe ' + gruppe.id;
  }

  function neueZeile(team) {
    return {
      team, spiele: 0, siege: 0, unentschieden: 0, niederlagen: 0,
      tore: 0, gegentore: 0, tordifferenz: 0, punkte: 0,
    };
  }

  function eintragen(z, eigene, fremde, p) {
    z.spiele++;
    z.tore += eigene;
    z.gegentore += fremde;
    z.tordifferenz = z.tore - z.gegentore;
    if (eigene > fremde) { z.siege++; z.punkte += p.sieg; }
    else if (eigene === fremde) { z.unentschieden++; z.punkte += p.unentschieden; }
    else { z.niederlagen++; z.punkte += p.niederlage; }
  }

  /** Mini-Tabelle nur aus den Spielen der übergebenen Teams untereinander */
  function direkterVergleich(teams, spiele, ergebnisse, punkte) {
    const zeilen = new Map(teams.map((t) => [t, neueZeile(t)]));
    for (const s of spiele) {
      const e = ergebnisse[s.id];
      const h = zeilen.get(s.heim);
      const g = zeilen.get(s.gast);
      if (!h || !g || !istGespielt(e)) continue;
      eintragen(h, e.heim, e.gast, punkte);
      eintragen(g, e.gast, e.heim, punkte);
    }
    return zeilen;
  }

  /** Sortiert einen Block absteigend nach schluessel(z) und teilt ihn in gleichrangige Blöcke. */
  function teilen(block, schluessel) {
    const werte = new Map(block.map((z) => [z, schluessel(z)]));
    const sortiert = block.slice().sort((a, b) => {
      const wa = werte.get(a);
      const wb = werte.get(b);
      for (let i = 0; i < wa.length; i++) if (wb[i] !== wa[i]) return wb[i] - wa[i];
      return 0;
    });
    const bloecke = [];
    for (const z of sortiert) {
      const letzter = bloecke[bloecke.length - 1];
      const gleich = letzter && werte.get(letzter[0]).every((w, i) => w === werte.get(z)[i]);
      if (gleich) letzter.push(z); else bloecke.push([z]);
    }
    return bloecke;
  }

  function tabelle(gruppe, alleSpiele, ergebnisse, punkte, reihenfolge, entscheidung) {
    const zeilen = new Map(gruppe.teams.map((t) => [t, neueZeile(t)]));
    const spiele = alleSpiele.filter((s) => s.gruppe === gruppe.id);
    let gespielt = 0;

    for (const s of spiele) {
      const e = ergebnisse[s.id];
      if (!istGespielt(e)) continue;
      gespielt++;
      const h = zeilen.get(s.heim);
      const g = zeilen.get(s.gast);
      if (!h || !g) continue;
      eintragen(h, e.heim, e.gast, punkte);
      eintragen(g, e.gast, e.heim, punkte);
    }

    // Kriterien nacheinander anwenden; jedes Kriterium trennt nur noch gleichrangige Teams.
    let bloecke = [[...zeilen.values()]];
    for (const k of reihenfolge) {
      bloecke = bloecke.flatMap((block) => {
        if (block.length < 2) return [block];
        if (WERTE.includes(k)) return teilen(block, (z) => [z[k]]);
        if (k === 'direkter_vergleich') {
          const mini = direkterVergleich(block.map((z) => z.team), spiele, ergebnisse, punkte);
          return teilen(block, (z) => WERTE.map((w) => mini.get(z.team)[w]));
        }
        if (k === 'entscheidung' && Array.isArray(entscheidung)) {
          const rang = (t) => (entscheidung.includes(t) ? -entscheidung.indexOf(t) : -Infinity);
          return teilen(block, (z) => [rang(z.team)]);
        }
        return [block];
      });
    }

    const liste = [];
    const gleichstaende = [];
    for (const block of bloecke) {
      block.sort((a, b) => a.team.localeCompare(b.team, 'de'));
      const platz = liste.length + 1;
      for (const z of block) {
        z.platz = platz;
        z.geteilt = block.length > 1;
        liste.push(z);
      }
      if (block.length > 1) gleichstaende.push(block.map((z) => z.team));
    }

    const abgeschlossen = spiele.length > 0 && gespielt === spiele.length;
    return {
      gruppe,
      name: gruppenName(gruppe),
      tabelle: liste,
      gespielt,
      gesamt: spiele.length,
      abgeschlossen,
      // Nach Abschluss nicht auflösbarer Gleichstand -> Neunmeterschießen nötig
      gleichstaende: abgeschlossen ? gleichstaende : [],
      entscheidung: Array.isArray(entscheidung) ? entscheidung : null,
    };
  }

  /**
   * Berechnet alles, was Homepage und App anzeigen:
   * Tabellen je Gruppe, Spiele mit aufgelösten Teamnamen, Endplatzierungen.
   */
  function berechne(turnier, ergebnisDatei) {
    const ergebnisse = (ergebnisDatei && ergebnisDatei.spiele) || {};
    const entscheidungen = (ergebnisDatei && ergebnisDatei.entscheidungen) || {};
    const punkte = Object.assign({}, STANDARD_PUNKTE, turnier.punkte);
    const reihenfolge = turnier.reihenfolge || STANDARD_REIHENFOLGE;
    const spieleNachId = new Map(turnier.spiele.map((s) => [String(s.id), s]));

    const gruppen = {};
    for (const g of turnier.gruppen || []) {
      gruppen[g.id] = tabelle(g, turnier.spiele, ergebnisse, punkte, reihenfolge, entscheidungen[g.id]);
    }

    // Plätze, die in der Tabelle hervorgehoben werden: "markieren" in der Gruppe,
    // sonst alle Plätze, die in ein weiteres Spiel führen.
    const weiter = {};
    for (const g of turnier.gruppen || []) {
      if (Array.isArray(g.markieren)) weiter[g.id] = new Set(g.markieren);
    }
    for (const s of turnier.spiele) {
      for (const ref of [s.heim, s.gast]) {
        if (ref && typeof ref === 'object' && ref.gruppe && !(turnier.gruppen || []).some((g) => g.id === ref.gruppe && Array.isArray(g.markieren))) {
          (weiter[ref.gruppe] = weiter[ref.gruppe] || new Set()).add(ref.platz);
        }
      }
    }

    /** Liefert { name, label }: name = echter Teamname oder null, solange noch offen. */
    function team(ref, tiefe) {
      tiefe = tiefe || 0;
      if (typeof ref === 'string') return { name: ref, label: ref };
      if (!ref || tiefe > 20) return { name: null, label: '?' };

      if (ref.gruppe) {
        const t = gruppen[ref.gruppe];
        const label = ref.platz + '. ' + (t ? t.name : 'Gruppe ' + ref.gruppe);
        if (!t || !t.abgeschlossen) return { name: null, label };
        const z = t.tabelle[ref.platz - 1];
        if (!z) return { name: null, label };
        if (z.geteilt) return { name: null, label: label + ' (Gleichstand)' };
        return { name: z.team, label };
      }

      if (ref.sieger || ref.verlierer) {
        const id = String(ref.sieger || ref.verlierer);
        const s = spieleNachId.get(id);
        const label = (ref.sieger ? 'Sieger ' : 'Verlierer ') + (s ? spielName(s) : id);
        if (!s) return { name: null, label };
        const seite = siegerSeite(ergebnisse[id]);
        if (seite !== 'heim' && seite !== 'gast') return { name: null, label };
        const gesucht = ref.sieger ? seite : (seite === 'heim' ? 'gast' : 'heim');
        return { name: team(s[gesucht], tiefe + 1).name, label };
      }

      if (ref.text) return { name: null, label: ref.text };
      return { name: null, label: '?' };
    }

    const spiele = turnier.spiele.map((s, index) => {
      const e = ergebnisse[s.id];
      return {
        id: String(s.id),
        index,
        spiel: s,
        ko: !s.gruppe,
        klasse: s.klasse || null,
        runde: s.gruppe ? (gruppen[s.gruppe] ? gruppen[s.gruppe].name : s.gruppe) : (s.runde || ''),
        name: spielName(s),
        heim: team(s.heim),
        gast: team(s.gast),
        ergebnis: istGespielt(e) ? e : null,
        sieger: siegerSeite(e),
      };
    });

    // Endstand, optional getrennt nach Wettbewerb/Klasse
    const endstand = (turnier.endstand || []).map((e) => ({
      titel: e.titel,
      klasse: e.klasse,
      plaetze: e.plaetze.map((p) => ({ platz: p.platz, team: team(p.team) })),
    }));
    const platzierungen = (turnier.platzierungen || []).map((p) => ({
      platz: p.platz,
      team: team(p.team),
    }));

    return {
      turnier,
      gruppen,
      weiter,
      spiele,
      platzierungen,
      endstand,
      klassen: turnier.klassen || [],
      punkte,
      reihenfolge,
      gespielt: spiele.filter((s) => s.ergebnis).length,
      gesamt: spiele.length,
    };
  }

  const Turnier = { berechne, istGespielt, siegerSeite, spielName, KRITERIEN };
  if (typeof module !== 'undefined' && module.exports) module.exports = Turnier;
  else global.Turnier = Turnier;
})(typeof window !== 'undefined' ? window : globalThis);
