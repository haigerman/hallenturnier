/* Turnier-Admin: Ergebnisse eintragen und korrigieren. */
(function () {
  'use strict';

  const PFAD_TURNIER = 'docs/data/turnier.json';
  const PFAD_ERGEBNISSE = 'docs/data/ergebnisse.json';
  const A = window.Android;

  // ---------- Zustand ----------
  let turnier = null;
  let ergebnisDatei = { spiele: {} };
  // Noch nicht auf GitHub: [{ art: 'spiel', id, ergebnis|null, text }]
  //                     oder [{ art: 'entscheidung', id: Gruppe, reihenfolge|null, text }]
  let ausstehend = [];
  const nsAuswahl = {};       // Neunmeterschießen: angetippte Reihenfolge je Gleichstand
  let uebertragungLaeuft = false;
  let ladenLaeuft = false;
  let letzterFehler = null;
  let filter = 'offen';
  let editor = null;          // { spiel, heim, gast, sieger }

  const $ = (id) => document.getElementById(id);

  function esc(text) {
    return String(text == null ? '' : text)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  // ---------- Verbindung zu Android ----------
  const wartend = {};
  let naechsteId = 1;

  function nativ(methode, ...args) {
    return new Promise((resolve, reject) => {
      const id = String(naechsteId++);
      wartend[id] = { resolve, reject };
      A[methode](id, ...args);
    });
  }

  window.__antwort = (id, ok, inhalt) => {
    const w = wartend[id];
    delete wartend[id];
    if (!w) return;
    let daten = null;
    try { daten = JSON.parse(inhalt); } catch (e) { daten = { message: inhalt }; }
    if (ok) w.resolve(daten);
    else {
      const fehler = new Error(daten.message || 'Fehler');
      fehler.status = daten.status || 0;
      w.reject(fehler);
    }
  };

  function fehlerText(e) {
    if (!e) return '';
    switch (e.status) {
      case 0: return 'Keine Internetverbindung.';
      case 401: return 'Token ungültig oder abgelaufen – bitte in den Einstellungen neu eingeben.';
      case 403:
      case 404: return 'Der Token darf nicht ins Repository schreiben. Berechtigung „Contents: Read and write“ für hallenturnier prüfen.';
      default: return 'Fehler ' + e.status + ': ' + e.message;
    }
  }

  // ---------- Lokaler Speicher ----------
  function speichereLokal() {
    A.ablegen('ausstehend', JSON.stringify(ausstehend));
    A.ablegen('cache', JSON.stringify({ turnier, ergebnisDatei }));
  }

  function ladeLokal() {
    try { ausstehend = JSON.parse(A.holen('ausstehend') || '[]'); } catch (e) { ausstehend = []; }
    try {
      const c = JSON.parse(A.holen('cache') || 'null');
      if (c && c.turnier) { turnier = c.turnier; ergebnisDatei = c.ergebnisDatei || { spiele: {} }; }
    } catch (e) { /* kein Cache */ }
  }

  /** Ergebnisse inkl. noch nicht übertragener Änderungen */
  function aktuelleErgebnisse() {
    const daten = {
      spiele: Object.assign({}, ergebnisDatei.spiele || {}),
      entscheidungen: Object.assign({}, ergebnisDatei.entscheidungen || {}),
    };
    for (const a of ausstehend) anwenden(daten, a);
    return daten;
  }

  function anwenden(daten, a) {
    if (a.art === 'entscheidung') {
      daten.entscheidungen = daten.entscheidungen || {};
      if (a.reihenfolge) daten.entscheidungen[a.id] = a.reihenfolge;
      else delete daten.entscheidungen[a.id];
      if (!Object.keys(daten.entscheidungen).length) delete daten.entscheidungen;
    } else {
      daten.spiele = daten.spiele || {};
      if (a.ergebnis) daten.spiele[a.id] = a.ergebnis; else delete daten.spiele[a.id];
    }
  }

  function istGleich(a, art, id) {
    return (a.art || 'spiel') === art && a.id === id;
  }

  // ---------- GitHub ----------
  let ladenPromise = null;
  function laden() {
    // Läuft schon ein Ladevorgang, warten alle Aufrufer auf denselben
    if (!ladenPromise) ladenPromise = ladenIntern().finally(() => { ladenPromise = null; });
    return ladenPromise;
  }

  async function ladenIntern() {
    ladenLaeuft = true;
    zeigeSync();
    try {
      const t = await nativ('lesen', PFAD_TURNIER);
      const e = await nativ('lesen', PFAD_ERGEBNISSE);
      turnier = JSON.parse(t.text);
      ergebnisDatei = JSON.parse(e.text);
      if (!ergebnisDatei.spiele) ergebnisDatei.spiele = {};
      letzterFehler = null;
      speichereLokal();
    } catch (e) {
      letzterFehler = e;
      throw e;
    } finally {
      ladenLaeuft = false;
      zeichnen();
    }
  }

  function commitNachricht(paket) {
    if (paket.length === 1) return paket[0].text;
    return paket.length + ' Änderungen übertragen';
  }

  async function uebertragen() {
    if (uebertragungLaeuft || !ausstehend.length) return;
    uebertragungLaeuft = true;
    zeigeSync();
    try {
      for (let versuch = 1; ausstehend.length; versuch++) {
        const datei = await nativ('lesen', PFAD_ERGEBNISSE);
        const daten = JSON.parse(datei.text);
        daten.spiele = daten.spiele || {};
        const paket = ausstehend.slice();
        for (const a of paket) anwenden(daten, a);
        daten.aktualisiert = new Date().toISOString();
        try {
          await nativ('schreiben', PFAD_ERGEBNISSE, JSON.stringify(daten, null, 2) + '\n',
            datei.sha, commitNachricht(paket));
        } catch (e) {
          // 409/422: Datei wurde zwischendurch geändert -> neu lesen und nochmal
          if ((e.status === 409 || e.status === 422) && versuch < 4) continue;
          throw e;
        }
        ergebnisDatei = daten;
        ausstehend = ausstehend.filter((a) => !paket.includes(a));
        letzterFehler = null;
        speichereLokal();
        toast('✓ Auf GitHub gespeichert – Homepage in ca. 1 Minute aktuell');
      }
    } catch (e) {
      letzterFehler = e;
    } finally {
      uebertragungLaeuft = false;
      zeichnen();
    }
  }

  // ---------- Anzeige ----------
  function zeigeSync() {
    const el = $('sync');
    el.className = 'sync';
    if (uebertragungLaeuft) {
      el.textContent = 'Übertrage …';
      el.classList.add('laeuft');
    } else if (ladenLaeuft) {
      el.textContent = 'Lade …';
      el.classList.add('laeuft');
    } else if (letzterFehler) {
      el.textContent = (ausstehend.length ? '⚠ ' + ausstehend.length + ' nicht übertragen – ' : '⚠ ') +
        fehlerText(letzterFehler) + ' Antippen zum Wiederholen.';
      el.classList.add('fehler');
    } else if (ausstehend.length) {
      el.textContent = ausstehend.length + (ausstehend.length === 1 ? ' Änderung wartet' : ' Änderungen warten') + ' auf Übertragung';
      el.classList.add('warnung');
    } else {
      el.textContent = '✓ Alles übertragen';
      el.classList.add('ok');
    }
  }

  function teamText(t) {
    return t.name ? esc(t.name) : '<i>' + esc(t.label) + '</i>';
  }

  function klassenFarbe(id) {
    const k = (turnier.klassen || []).find((x) => x.id === id);
    return k && k.farbe ? k.farbe : '#5f6b66';
  }

  function badge(klasse) {
    if (!klasse) return '';
    return '<b class="badge" style="background:' + esc(klassenFarbe(klasse)) + '">' + esc(klasse) + '</b>';
  }

  function zeichneSpiel(s, istNaechstes) {
    const wartet = ausstehend.some((a) => istGleich(a, 'spiel', s.id));
    const meta = ['Nr. ' + esc(s.id)];
    if (s.spiel.zeit) meta.push(esc(s.spiel.zeit));
    if (s.spiel.feld) meta.push('Feld ' + esc(s.spiel.feld));
    if (s.ko) meta.push('<b class="ko">' + esc(s.spiel.runde || s.name) + '</b>');
    else if (!s.klasse) meta.push(esc(s.runde));
    let erg = '<span class="erg offen">–:–</span>';
    if (s.ergebnis) {
      const nn = s.ko && s.ergebnis.heim === s.ergebnis.gast ? '<small>n.N.</small>' : '';
      erg = '<span class="erg">' + s.ergebnis.heim + ':' + s.ergebnis.gast + nn + '</span>';
    }
    return '<button type="button" class="spiel' + (istNaechstes ? ' naechstes' : '') +
      (wartet ? ' wartet' : '') + '" data-id="' + esc(s.id) + '">' +
      '<span class="meta">' + (s.klasse ? badge(s.klasse) + ' ' : '') + meta.join(' · ') +
      (istNaechstes ? ' <b class="marke">als Nächstes</b>' : '') +
      (wartet ? ' <b class="marke warn">nicht übertragen</b>' : '') + '</span>' +
      '<span class="paarung"><span class="heim' + (s.sieger === 'heim' ? ' sieg' : '') + '">' + teamText(s.heim) +
      '</span>' + erg + '<span class="gast' + (s.sieger === 'gast' ? ' sieg' : '') + '">' + teamText(s.gast) +
      '</span></span></button>';
  }

  function zeichneTabellen(r) {
    const ids = Object.keys(r.gruppen);
    if (!ids.length) return '<p class="leer">Dieses Turnier hat keine Gruppentabellen.</p>';
    return ids.map((id) => {
      const g = r.gruppen[id];
      const weiter = r.weiter[id] || new Set();
      let html = '<div class="karte"><h2>' + badge(g.gruppe.klasse || ((turnier.klassen || []).some((k) => k.id === id) ? id : '')) +
        ' ' + esc(g.name) + ' <small>' + g.gespielt + '/' + g.gesamt +
        ' Spiele</small></h2><table class="tabelle"><tr><th>#</th><th class="tm">Team</th><th>Sp</th><th>Tore</th><th>Diff</th><th>Pkt</th></tr>' +
        g.tabelle.map((z) => '<tr class="' + (weiter.has(z.platz) ? 'weiter' : '') + '"><td>' + z.platz +
          '.</td><td class="tm">' + esc(z.team) + '</td><td>' + z.spiele + '</td><td>' + z.tore + ':' +
          z.gegentore + '</td><td>' + (z.tordifferenz > 0 ? '+' : '') + z.tordifferenz +
          '</td><td><b>' + z.punkte + '</b></td></tr>').join('') +
        '</table>';
      g.gleichstaende.forEach((block, i) => {
        const schluessel = id + '#' + i;
        const auswahl = (nsAuswahl[schluessel] || []).filter((t) => block.includes(t));
        html += '<div class="ns"><p><b>⚖ Gleichstand nach allen Kriterien.</b> Neunmeterschießen-Ergebnis eintragen: ' +
          'Tippe die Teams in der Platzierung an, den Sieger zuerst.</p><div class="ns-teams">' +
          block.map((t) => {
            const pos = auswahl.indexOf(t);
            return '<button type="button" class="knopf' + (pos >= 0 ? ' gewaehlt' : '') + '" data-ns="' +
              esc(schluessel) + '" data-team="' + esc(t) + '">' + (pos >= 0 ? (pos + 1) + '. ' : '') + esc(t) + '</button>';
          }).join('') + '</div></div>';
      });
      if (!g.gleichstaende.length && g.abgeschlossen && g.entscheidung && g.entscheidung.length) {
        html += '<p class="klein ns-info">Neunmeterschießen eingetragen: ' + g.entscheidung.map(esc).join(' vor ') +
          ' <button type="button" class="link" data-ns-loeschen="' + esc(id) + '">ändern</button></p>';
      }
      return html + '</div>';
    }).join('');
  }

  function nsTippen(schluessel, team) {
    const r = Turnier.berechne(turnier, aktuelleErgebnisse());
    const [gid, idx] = schluessel.split('#');
    const g = r.gruppen[gid];
    const block = g && g.gleichstaende[Number(idx)];
    if (!block) return;
    let auswahl = (nsAuswahl[schluessel] || []).filter((t) => block.includes(t));
    auswahl = auswahl.includes(team) ? auswahl.filter((t) => t !== team) : auswahl.concat(team);
    if (auswahl.length === block.length - 1) {
      auswahl.push(block.find((t) => !auswahl.includes(t)));
      if (!confirm('Neunmeterschießen ' + g.name + ':\n\n' + auswahl.map((t, i) => (i + 1) + '. ' + t).join('\n') + '\n\nSo speichern?')) {
        delete nsAuswahl[schluessel];
        zeichnen();
        return;
      }
      delete nsAuswahl[schluessel];
      const bisher = (aktuelleErgebnisse().entscheidungen || {})[gid] || [];
      const neu = bisher.filter((t) => !block.includes(t)).concat(auswahl);
      vormerken('entscheidung', gid, { reihenfolge: neu },
        'Neunmeterschießen ' + g.name + ': ' + auswahl.join(' vor '));
      return;
    }
    nsAuswahl[schluessel] = auswahl;
    zeichnen();
  }

  function offeneGleichstaende(r) {
    return Object.values(r.gruppen).filter((g) => g.gleichstaende.length).map((g) => g.name);
  }

  function zeichnen() {
    zeigeSync();
    if (!turnier) {
      $('liste').innerHTML = '<p class="leer">' + (ladenLaeuft ? 'Lade Spielplan …' :
        esc(fehlerText(letzterFehler) || 'Noch keine Daten.')) + '</p>';
      return;
    }
    $('titel').textContent = turnier.name || 'Turnier';
    const r = Turnier.berechne(turnier, aktuelleErgebnisse());

    if (filter === 'tabellen') {
      $('liste').innerHTML = zeichneTabellen(r);
      return;
    }

    const naechstes = r.spiele.find((s) => !s.ergebnis);
    const spiele = filter === 'offen' ? r.spiele.filter((s) => !s.ergebnis) : r.spiele;
    if (!spiele.length) {
      $('liste').innerHTML = (offeneGleichstaende(r).length ? '<button type="button" class="ns-hinweis" data-filter-wechsel="tabellen">⚖ Gleichstand – Neunmeterschießen unter „Tabellen“ eintragen</button>' : '') +
        '<p class="leer">Alle Spiele haben ein Ergebnis. 🎉<br>' +
        'Unter „Alle Spiele“ kannst du Ergebnisse korrigieren.</p>';
      return;
    }
    const offen = offeneGleichstaende(r);
    const hinweis = offen.length ? '<button type="button" class="ns-hinweis" data-filter-wechsel="tabellen">⚖ Gleichstand in ' +
      offen.map(esc).join(', ') + ' – Neunmeterschießen unter „Tabellen“ eintragen</button>' : '';
    $('liste').innerHTML = hinweis + spiele.map((s) => zeichneSpiel(s, s === naechstes)).join('');
  }

  // ---------- Editor ----------
  function oeffneEditor(id) {
    const r = Turnier.berechne(turnier, aktuelleErgebnisse());
    const s = r.spiele.find((x) => x.id === id);
    if (!s) return;
    const e = s.ergebnis;
    if (!e && (!s.heim.name || !s.gast.name)) {
      const offen = [s.heim, s.gast].filter((t) => !t.name).map((t) => t.label).join(' und ');
      alert('Die Teams für dieses Spiel stehen noch nicht fest (' + offen + ').\n\n' +
        'Erst alle vorherigen Ergebnisse eintragen.' +
        (/Gleichstand/.test(offen) ? ' Bei komplettem Gleichstand muss die Turnierleitung entscheiden.' : ''));
      return;
    }
    editor = { s, heim: e ? e.heim : 0, gast: e ? e.gast : 0, sieger: e && e.sieger ? e.sieger : null };

    $('editor-titel').textContent = s.ko ? s.name : 'Spiel ' + s.id;
    const meta = [];
    if (s.spiel.zeit) meta.push(s.spiel.zeit + ' Uhr');
    if (s.spiel.feld) meta.push('Feld ' + s.spiel.feld);
    if (!s.ko) {
      const k = (turnier.klassen || []).find((x) => x.id === s.klasse);
      meta.push(k ? k.name : s.runde);
    }
    $('editor-meta').textContent = meta.join(' · ');
    $('name-heim').textContent = s.heim.name || s.heim.label;
    $('name-gast').textContent = s.gast.name || s.gast.label;
    $('sieger-heim').textContent = s.heim.name || s.heim.label;
    $('sieger-gast').textContent = s.gast.name || s.gast.label;

    $('editor-bisher').hidden = !e;
    if (e) $('editor-bisher').textContent = 'Bisher eingetragen: ' + e.heim + ':' + e.gast + ' – du überschreibst es.';
    $('editor-loeschen').hidden = !e;
    $('editor').hidden = false;
    aktualisiereEditor();
  }

  function aktualisiereEditor() {
    $('tore-heim').textContent = editor.heim;
    $('tore-gast').textContent = editor.gast;
    const brauchtSieger = editor.s.ko && editor.heim === editor.gast;
    $('entscheidung').hidden = !brauchtSieger;
    $('sieger-heim').classList.toggle('gewaehlt', editor.sieger === 'heim');
    $('sieger-gast').classList.toggle('gewaehlt', editor.sieger === 'gast');
    $('editor-speichern').disabled = brauchtSieger && !editor.sieger;
    document.querySelectorAll('.zaehler.minus').forEach((b) => {
      b.disabled = editor[b.dataset.seite] <= 0;
    });
  }

  function schliesseEditor() {
    editor = null;
    $('editor').hidden = true;
  }

  function vormerken(art, id, inhalt, text) {
    ausstehend = ausstehend.filter((a) => !istGleich(a, art, id));
    ausstehend.push(Object.assign({ art, id, text }, inhalt));
    speichereLokal();
    zeichnen();
    uebertragen();
  }

  function editorSpeichern() {
    const s = editor.s;
    const ergebnis = { heim: editor.heim, gast: editor.gast, zeit: new Date().toISOString() };
    if (s.ko && editor.heim === editor.gast) ergebnis.sieger = editor.sieger;
    const name = (t) => t.name || t.label;
    const text = 'Ergebnis Spiel ' + s.id + ': ' + name(s.heim) + ' ' + editor.heim + ':' + editor.gast +
      ' ' + name(s.gast) + (ergebnis.sieger ? ' (n.N.)' : '');
    schliesseEditor();
    vormerken('spiel', s.id, { ergebnis }, text);
  }

  function editorLoeschen() {
    const s = editor.s;
    if (!confirm('Ergebnis von Spiel ' + s.id + ' wirklich löschen?')) return;
    schliesseEditor();
    vormerken('spiel', s.id, { ergebnis: null }, 'Ergebnis Spiel ' + s.id + ' gelöscht');
  }

  // ---------- Einrichtung ----------
  function zeigeEinrichtung(abbrechbar) {
    $('token-eingabe').value = '';
    $('token-meldung').hidden = true;
    $('token-abbrechen').hidden = !abbrechbar;
    $('einstellungen').hidden = true;
    $('haupt').hidden = true;
    $('einrichtung').hidden = false;
  }

  function meldung(text, art) {
    const m = $('token-meldung');
    m.textContent = text;
    m.className = 'meldung ' + (art || '');
    m.hidden = false;
  }

  async function tokenSpeichern() {
    const token = $('token-eingabe').value.trim();
    if (!token) return meldung('Bitte den Token einfügen.', 'fehler');
    if (/\s/.test(token)) return meldung('Der Token enthält Leerzeichen – bitte nur den Token einfügen.', 'fehler');
    A.tokenSpeichern(token);
    $('token-speichern').disabled = true;
    meldung('Prüfe Zugang …');
    try {
      await laden();
      if (token.startsWith('ghp_')) {
        alert('Hinweis: Das ist ein „klassischer“ Token mit Zugriff auf alle deine Repositories. ' +
          'Sicherer ist ein „Fine-grained token“ nur für hallenturnier.');
      }
      zeigeHaupt();
      toast('Token gespeichert ✓');
      uebertragen();
    } catch (e) {
      A.tokenLoeschen();
      meldung(e.status === 401 ? 'GitHub kennt diesen Token nicht (falsch kopiert oder abgelaufen).' : fehlerText(e), 'fehler');
    } finally {
      $('token-speichern').disabled = false;
    }
  }

  function zeigeHaupt() {
    $('einrichtung').hidden = true;
    $('haupt').hidden = false;
    zeichnen();
  }

  // ---------- Kleinkram ----------
  let toastTimer = null;
  function toast(text) {
    const t = $('toast');
    t.textContent = text;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 3500);
  }

  window.zurueck = () => {
    if (!$('editor').hidden) { schliesseEditor(); return true; }
    if (!$('einstellungen').hidden) { $('einstellungen').hidden = true; return true; }
    if (!$('einrichtung').hidden && !$('token-abbrechen').hidden) { zeigeHaupt(); return true; }
    return false;
  };

  window.beiRueckkehr = () => {
    if (!A.hatToken()) return;
    laden().catch(() => {}).then(uebertragen);
  };

  // ---------- Ereignisse ----------
  $('liste').addEventListener('click', (ev) => {
    const ns = ev.target.closest('[data-ns]');
    if (ns) return nsTippen(ns.dataset.ns, ns.dataset.team);
    const nsLoeschen = ev.target.closest('[data-ns-loeschen]');
    if (nsLoeschen) {
      if (confirm('Eingetragenes Neunmeterschießen entfernen und neu eingeben?')) {
        vormerken('entscheidung', nsLoeschen.dataset.nsLoeschen, { reihenfolge: null },
          'Neunmeterschießen ' + nsLoeschen.dataset.nsLoeschen + ' entfernt');
      }
      return;
    }
    const wechsel = ev.target.closest('[data-filter-wechsel]');
    if (wechsel) return document.querySelector('.reiter [data-filter="' + wechsel.dataset.filterWechsel + '"]').click();
    const b = ev.target.closest('.spiel');
    if (b) oeffneEditor(b.dataset.id);
  });

  document.querySelectorAll('.reiter button').forEach((b) => b.addEventListener('click', () => {
    filter = b.dataset.filter;
    document.querySelectorAll('.reiter button').forEach((x) => x.classList.toggle('aktiv', x === b));
    zeichnen();
    window.scrollTo(0, 0);
  }));

  document.querySelectorAll('.zaehler').forEach((b) => b.addEventListener('click', () => {
    const seite = b.dataset.seite;
    editor[seite] = Math.max(0, Math.min(99, editor[seite] + Number(b.dataset.delta)));
    if (editor.heim !== editor.gast) editor.sieger = null;
    aktualisiereEditor();
  }));

  document.querySelectorAll('[data-sieger]').forEach((b) => b.addEventListener('click', () => {
    editor.sieger = b.dataset.sieger;
    aktualisiereEditor();
  }));

  $('editor-zu').addEventListener('click', schliesseEditor);
  $('editor-speichern').addEventListener('click', editorSpeichern);
  $('editor-loeschen').addEventListener('click', editorLoeschen);

  $('sync').addEventListener('click', () => {
    if (ausstehend.length) uebertragen(); else laden().catch(() => {});
  });
  $('neu-laden').addEventListener('click', () => laden().then(uebertragen).catch(() => {}));

  $('einstellungen-oeffnen').addEventListener('click', () => {
    $('version').textContent = 'App-Version ' + A.version();
    $('einstellungen').hidden = false;
  });
  $('einstellungen-zu').addEventListener('click', () => { $('einstellungen').hidden = true; });
  $('homepage-oeffnen').addEventListener('click', () => A.oeffnen(A.homepage()));
  $('token-aendern').addEventListener('click', () => zeigeEinrichtung(true));
  $('token-entfernen').addEventListener('click', () => {
    if (!confirm('Token wirklich von diesem Handy löschen? Danach kannst du keine Ergebnisse mehr eintragen, bis du einen neuen Token eingibst.')) return;
    A.tokenLoeschen();
    zeigeEinrichtung(false);
  });

  $('token-link').addEventListener('click', () =>
    A.oeffnen('https://github.com/settings/personal-access-tokens/new'));
  $('token-speichern').addEventListener('click', tokenSpeichern);
  $('token-abbrechen').addEventListener('click', zeigeHaupt);

  // Nicht übertragene Ergebnisse regelmäßig erneut senden (schlechter Empfang in der Halle)
  setInterval(() => { if (ausstehend.length && !uebertragungLaeuft) uebertragen(); }, 15000);
  window.addEventListener('online', () => uebertragen());

  // ---------- Start ----------
  ladeLokal();
  if (A.hatToken()) {
    zeigeHaupt();
    laden().catch(() => {}).then(uebertragen);
  } else {
    zeigeEinrichtung(false);
  }
})();
