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
  let klassenFilter = 'alle';
  let letztesErgebnis = null;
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

  function klassenFarbe(id) {
    const k = (turnier.klassen || []).find((x) => x.id === id);
    return k && k.farbe ? k.farbe : '#5f6b66';
  }

  function badge(klasse) {
    if (!klasse) return '';
    return '<span class="badge" style="background:' + esc(klassenFarbe(klasse)) + '">' + esc(klasse) + '</span>';
  }

  function spielZeile(s, mitRunde) {
    const meta = [];
    if (s.klasse) meta.push(badge(s.klasse));
    if (s.spiel.zeit) meta.push(esc(s.spiel.zeit));
    if (s.spiel.feld) meta.push('Feld ' + esc(s.spiel.feld));
    if (mitRunde && s.ko) meta.push('<b class="ko">' + esc(s.spiel.runde || s.name) + '</b>');
    else if (mitRunde && s.runde && !s.klasse) meta.push(esc(s.runde));
    const kHeim = s.sieger === 'heim' ? 'sieg' : '';
    const kGast = s.sieger === 'gast' ? 'sieg' : '';
    const beteiligt = [s.heim.name, s.gast.name].filter(Boolean);
    return '<li class="spiel' + (s.ergebnis ? ' gespielt' : '') + (s.ko ? ' ko-spiel' : '') + '" data-teams="' +
      esc(beteiligt.join('|')) + '">' +
      '<div class="meta"><span class="nr">' + esc(s.id) + '</span>' + meta.join(' · ') + '</div>' +
      '<div class="paarung">' + teamHtml(s.heim, 'heim ' + kHeim) + ergebnisHtml(s) +
      teamHtml(s.gast, 'gast ' + kGast) + '</div></li>';
  }

  // ---------- Bereiche ----------

  function zeichneKopf(r) {
    const t = r.turnier;
    document.title = t.name;
    $('titel').textContent = t.name;
    $('veranstalter').textContent = t.veranstalter ? t.veranstalter + ' lädt ein' : '';
    $('veranstalter').hidden = !t.veranstalter;
    const teile = [];
    if (t.datum) {
      const d = new Date(t.datum + 'T12:00:00');
      teile.push(isNaN(d) ? t.datum : d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
    }
    if (t.uhrzeit) teile.push(t.uhrzeit);
    $('untertitel').textContent = teile.join(' · ');
    $('ort').textContent = t.ort || '';
    $('infos').innerHTML = (t.infos || []).map((i) => '<span>' + esc(i) + '</span>').join('');
    document.querySelector('.infoleiste').hidden = !(t.infos || []).length;
    if (t.farbe) {
      document.documentElement.style.setProperty('--akzent', t.farbe);
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', t.farbe);
    }
  }

  function zeichneAktuell(r) {
    let html = '';

    const endstaende = r.endstand.length ? r.endstand
      : (r.platzierungen.length ? [{ titel: 'Endstand', plaetze: r.platzierungen }] : []);
    for (const e of endstaende) {
      const erster = e.plaetze.find((p) => p.platz === 1);
      if (!erster || !erster.team.name) continue;
      html += '<div class="karte sieger"><div class="pokal" aria-hidden="true">🏆</div><div>' +
        '<div class="klein">' + (e.klasse ? badge(e.klasse) + ' ' : '') + 'Sieger ' + esc(e.titel) + '</div>' +
        '<div class="gross">' + esc(erster.team.name) + '</div>' +
        '<ol class="endstand">' + e.plaetze.filter((p) => p.team.name).map((p) =>
          '<li value="' + p.platz + '">' + teamHtml(p.team) + '</li>').join('') + '</ol></div></div>';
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
      const kl = g.gruppe.klasse ||
        ((turnier.klassen || []).some((k) => k.id === g.gruppe.id) ? g.gruppe.id : null);
      html += '<div class="karte tabelle-karte"><h3><span>' + (kl ? badge(kl) + ' ' : '') + esc(g.name) + '</span>' +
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
      html += '</tbody></table>';
      if (g.gleichstaende.length) {
        html += '<p class="gleichstand">⚖ Gleichstand: ' + g.gleichstaende.map((b) => b.map(esc).join(', ')).join(' / ') +
          ' – die Entscheidung im Neunmeterschießen steht noch aus.</p>';
      }
      if (g.gruppe.hinweis) html += '<p class="tabellen-hinweis">' + esc(g.gruppe.hinweis) + '</p>';
      html += '</div>';
    }
    $('tabellen-inhalt').innerHTML = html;

    const p = r.punkte;
    const krit = r.reihenfolge.map((k) => Turnier.KRITERIEN[k] || k);
    let regeln = 'Wertung: Sieg ' + p.sieg + ', Unentschieden ' + p.unentschieden + ', Niederlage ' +
      p.niederlage + ' Punkte. Reihenfolge nach ' + krit.join(', dann ') + '.';
    if (r.reihenfolge.includes('direkter_vergleich')) regeln += ' Der direkte Vergleich zählt nur die Spiele der punktgleichen Teams untereinander.';
    $('regeln').textContent = regeln;
  }

  function zeichneSpielplan(r) {
    const klassen = r.klassen;
    let html = '';
    if (klassen.length > 1) {
      html += '<div class="filter" role="group" aria-label="Klasse wählen">' +
        [{ id: 'alle', name: 'Alle' }].concat(klassen).map((k) =>
          '<button type="button" data-klasse="' + esc(k.id) + '" class="' + (klassenFilter === k.id ? 'aktiv' : '') + '">' +
          esc(k.id === 'alle' ? 'Alle Spiele' : k.name) + '</button>').join('') + '</div>';
    }
    const spiele = r.spiele.filter((s) => klassenFilter === 'alle' || s.klasse === klassenFilter);
    html += '<div class="karte"><ul class="spiele">' + spiele.map((s) => spielZeile(s, true)).join('');
    const ab = r.turnier.abschluss;
    if (ab) {
      html += '<li class="spiel abschluss"><div class="meta">' + esc(ab.zeit || '') + '</div>' +
        '<div class="abschluss-text">🏆 ' + esc(ab.text) + '</div></li>';
    }
    html += '</ul></div>';
    $('spielplan-inhalt').innerHTML = html;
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
    const filterKnopf = ev.target.closest('[data-klasse]');
    if (filterKnopf) {
      klassenFilter = filterKnopf.getAttribute('data-klasse');
      zeichnen();
      return;
    }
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
