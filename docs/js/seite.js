/* Homepage: lädt Spielplan + Ergebnisse, zeigt Tabellen und aktualisiert sich selbst. */
(function () {
  'use strict';

  const ERGEBNISSE_ALLE_MS = 30 * 1000;   // Ergebnisse alle 30 Sekunden neu laden
  const SPIELPLAN_ALLE_MS = 5 * 60 * 1000; // Spielplan alle 5 Minuten neu laden

  let turnier = null;
  let ergebnisse = null;
  let letzterStand = null;
  let letzterSpielplan = 0;
  let favorit = null;
  try { favorit = localStorage.getItem('favorit'); } catch (e) { /* privater Modus */ }

  const $ = (id) => document.getElementById(id);

  function esc(text) {
    return String(text == null ? '' : text)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  async function ladeJson(pfad) {
    const r = await fetch(pfad + '?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw new Error(pfad + ': HTTP ' + r.status);
    return r.json();
  }

  async function aktualisieren() {
    try {
      if (!turnier || Date.now() - letzterSpielplan > SPIELPLAN_ALLE_MS) {
        turnier = await ladeJson('data/turnier.json');
        letzterSpielplan = Date.now();
      }
      ergebnisse = await ladeJson('data/ergebnisse.json');
      letzterStand = new Date();
      zeichnen();
      status(true);
    } catch (e) {
      console.error(e);
      status(false);
    }
  }

  function uhrzeit(d) {
    return d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  }

  function status(ok) {
    const el = $('status');
    el.classList.toggle('fehler', !ok);
    if (ok) {
      $('status-text').textContent = 'Live · Stand ' + uhrzeit(letzterStand) + ' Uhr';
    } else {
      $('status-text').textContent = letzterStand
        ? 'Keine Verbindung – letzter Stand ' + uhrzeit(letzterStand) + ' Uhr'
        : 'Daten konnten nicht geladen werden – neuer Versuch läuft …';
    }
  }

  // ---------- Bausteine ----------

  function teamHtml(t, klasse) {
    if (!t.name) return '<span class="team offen ' + (klasse || '') + '">' + esc(t.label) + '</span>';
    const fav = t.name === favorit ? ' fav' : '';
    return '<button type="button" class="team' + fav + ' ' + (klasse || '') + '" data-team="' +
      esc(t.name) + '">' + esc(t.name) + '</button>';
  }

  function ergebnisHtml(s) {
    if (!s.ergebnis) return '<span class="erg offen">–:–</span>';
    const zusatz = s.ko && s.ergebnis.heim === s.ergebnis.gast && s.ergebnis.sieger
      ? '<small title="nach Neunmeterschießen">n.N.</small>' : '';
    return '<span class="erg">' + s.ergebnis.heim + ':' + s.ergebnis.gast + zusatz + '</span>';
  }

  function spielZeile(s, mitRunde) {
    const meta = [];
    if (s.spiel.zeit) meta.push(esc(s.spiel.zeit));
    if (s.spiel.feld) meta.push('Feld ' + esc(s.spiel.feld));
    if (mitRunde && s.runde) meta.push(esc(s.ko ? s.name : s.runde));
    const kHeim = s.sieger === 'heim' ? 'sieg' : '';
    const kGast = s.sieger === 'gast' ? 'sieg' : '';
    const beteiligt = [s.heim.name, s.gast.name].filter(Boolean);
    return '<li class="spiel' + (s.ergebnis ? ' gespielt' : '') + '" data-teams="' +
      esc(beteiligt.join('|')) + '">' +
      '<div class="meta">' + meta.join(' · ') + '</div>' +
      '<div class="paarung">' + teamHtml(s.heim, 'heim ' + kHeim) + ergebnisHtml(s) +
      teamHtml(s.gast, 'gast ' + kGast) + '</div></li>';
  }

  // ---------- Bereiche ----------

  function zeichneKopf(r) {
    const t = r.turnier;
    document.title = t.name;
    $('titel').textContent = t.name;
    const teile = [];
    if (t.datum) {
      const d = new Date(t.datum + 'T12:00:00');
      teile.push(isNaN(d) ? t.datum : d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
    }
    if (t.ort) teile.push(t.ort);
    $('untertitel').textContent = teile.join(' · ');
    if (t.farbe) {
      document.documentElement.style.setProperty('--akzent', t.farbe);
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', t.farbe);
    }
  }

  function zeichneAktuell(r) {
    let html = '';

    const sieger = r.platzierungen.find((p) => p.platz === 1);
    if (sieger && sieger.team.name) {
      html += '<div class="karte sieger"><div class="pokal" aria-hidden="true">🏆</div>' +
        '<div><div class="klein">Turniersieger</div><div class="gross">' + esc(sieger.team.name) +
        '</div></div></div>';
      const rest = r.platzierungen.filter((p) => p.team.name);
      if (rest.length > 1) {
        html += '<div class="karte"><h3>Endstand</h3><ol class="endstand">' +
          rest.map((p) => '<li value="' + p.platz + '">' + teamHtml(p.team) + '</li>').join('') +
          '</ol></div>';
      }
    }

    const offen = r.spiele.filter((s) => !s.ergebnis);
    if (offen.length) {
      html += '<div class="karte"><h3>Nächste Spiele</h3><ul class="spiele">' +
        offen.slice(0, 3).map((s) => spielZeile(s, true)).join('') + '</ul></div>';
    }

    const gespielt = r.spiele.filter((s) => s.ergebnis)
      .sort((a, b) => String(b.ergebnis.zeit || '').localeCompare(String(a.ergebnis.zeit || '')) || b.index - a.index);
    if (gespielt.length) {
      html += '<div class="karte"><h3>Letzte Ergebnisse</h3><ul class="spiele">' +
        gespielt.slice(0, 3).map((s) => spielZeile(s, true)).join('') + '</ul></div>';
    }

    html += '<div class="fortschritt" aria-label="Turnierfortschritt">' +
      '<div class="balken"><span style="width:' + (r.gesamt ? Math.round(100 * r.gespielt / r.gesamt) : 0) + '%"></span></div>' +
      '<div class="klein">' + r.gespielt + ' von ' + r.gesamt + ' Spielen gespielt</div></div>';

    $('aktuell-inhalt').innerHTML = html;
  }

  function zeichneTabellen(r) {
    const ids = Object.keys(r.gruppen);
    if (!ids.length) {
      $('tabellen').hidden = true;
      return;
    }
    $('tabellen').hidden = false;
    let html = '';
    for (const id of ids) {
      const g = r.gruppen[id];
      const weiter = r.weiter[id] || new Set();
      html += '<div class="karte tabelle-karte"><h3>' + esc(g.name) +
        '<span class="klein">' + g.gespielt + '/' + g.gesamt + ' Spiele</span></h3>' +
        '<table class="tabelle"><thead><tr>' +
        '<th class="pl" title="Platz">#</th><th class="tm">Team</th>' +
        '<th title="Spiele">Sp</th><th class="sun" title="Siege">S</th><th class="sun" title="Unentschieden">U</th><th class="sun" title="Niederlagen">N</th>' +
        '<th title="Tore">Tore</th><th title="Tordifferenz">Diff</th><th class="pk" title="Punkte">Pkt</th>' +
        '</tr></thead><tbody>';
      for (const z of g.tabelle) {
        const klassen = [];
        if (weiter.has(z.platz)) klassen.push('weiter');
        if (z.team === favorit) klassen.push('fav');
        const td = z.tordifferenz > 0 ? '+' + z.tordifferenz : String(z.tordifferenz);
        html += '<tr class="' + klassen.join(' ') + '" data-teams="' + esc(z.team) + '">' +
          '<td class="pl">' + z.platz + '.</td>' +
          '<td class="tm">' + teamHtml({ name: z.team }) + '</td>' +
          '<td>' + z.spiele + '</td><td class="sun">' + z.siege + '</td><td class="sun">' + z.unentschieden +
          '</td><td class="sun">' + z.niederlagen + '</td>' +
          '<td>' + z.tore + ':' + z.gegentore + '</td><td>' + td + '</td>' +
          '<td class="pk">' + z.punkte + '</td></tr>';
      }
      html += '</tbody></table></div>';
    }
    $('tabellen-inhalt').innerHTML = html;

    const p = r.punkte;
    const krit = r.reihenfolge.map((k) => Turnier.KRITERIEN[k] || k);
    let regeln = 'Wertung: Sieg ' + p.sieg + ', Unentschieden ' + p.unentschieden + ', Niederlage ' +
      p.niederlage + ' Punkte. Reihenfolge nach ' + krit.join(', dann ') + '.';
    if (Object.keys(r.weiter).length) regeln += ' Grün markierte Plätze erreichen die nächste Runde.';
    $('regeln').textContent = regeln;
  }

  function zeichneSpielplan(r) {
    // Spiele nach Abschnitt gruppieren: Gruppenphase zusammen, danach jede K.-o.-Runde
    const abschnitte = [];
    for (const s of r.spiele) {
      const titel = s.ko ? (s.spiel.runde || 'Finalrunde') : (s.spiel.phase || 'Vorrunde');
      let a = abschnitte[abschnitte.length - 1];
      if (!a || a.titel !== titel) abschnitte.push(a = { titel, spiele: [] });
      a.spiele.push(s);
    }
    $('spielplan-inhalt').innerHTML = abschnitte.map((a) =>
      '<div class="karte"><h3>' + esc(a.titel) + '</h3><ul class="spiele">' +
      a.spiele.map((s) => spielZeile(s, true)).join('') + '</ul></div>').join('');
  }

  function zeichneFavorit() {
    document.querySelectorAll('[data-teams]').forEach((el) => {
      el.classList.toggle('mit-fav', !!favorit && el.getAttribute('data-teams').split('|').includes(favorit));
    });
    document.querySelectorAll('[data-team]').forEach((el) => {
      el.classList.toggle('fav', el.getAttribute('data-team') === favorit);
    });
  }

  function zeichnen() {
    if (!turnier || !ergebnisse) return;
    const r = Turnier.berechne(turnier, ergebnisse);
    zeichneKopf(r);
    zeichneAktuell(r);
    zeichneTabellen(r);
    zeichneSpielplan(r);
    zeichneFavorit();
  }

  document.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-team]');
    if (!btn) return;
    const name = btn.getAttribute('data-team');
    favorit = favorit === name ? null : name;
    try {
      if (favorit) localStorage.setItem('favorit', favorit); else localStorage.removeItem('favorit');
    } catch (e) { /* egal */ }
    zeichneFavorit();
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) aktualisieren();
  });
  window.addEventListener('online', aktualisieren);
  setInterval(() => { if (!document.hidden) aktualisieren(); }, ERGEBNISSE_ALLE_MS);
  aktualisieren();
})();
