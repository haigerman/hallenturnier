# Hallenturnier – Live-Tabelle & Ergebnis-App

- **Homepage** (für alle): https://haigerman.github.io/hallenturnier/
  Spielplan, Tabellen, Ergebnisse. Aktualisiert sich alle 30 Sekunden selbst.
- **App „Turnier-Admin“** (nur für die Turnierleitung): Ergebnisse eintragen und korrigieren.
  Download: https://github.com/haigerman/hallenturnier/releases/latest/download/turnier-admin.apk

```
App ──(GitHub-API, eigener Token)──► docs/data/ergebnisse.json ──► GitHub Pages ──► Homepage
```

## Einmalige Einrichtung

### 1. GitHub Pages einschalten
Repository → **Settings → Pages** → *Source*: „Deploy from a branch“ →
Branch **main**, Ordner **/docs** → *Save*. Nach 1–2 Minuten ist die Homepage online.

### 2. Token für die App erstellen
GitHub → Profilbild → **Settings → Developer settings → Personal access tokens →
Fine-grained tokens → Generate new token**
(Direktlink: https://github.com/settings/personal-access-tokens/new)

| Feld | Wert |
|---|---|
| Token name | `Turnier-App` |
| Expiration | ein paar Tage nach dem Turnier |
| Repository access | **Only select repositories** → `hallenturnier` |
| Permissions → Repository → **Contents** | **Read and write** |
| alle anderen Berechtigungen | nichts ändern („No access“) |

Token kopieren – GitHub zeigt ihn nur einmal an. Am besten im Passwort-Manager ablegen.

### 3. App installieren
1. Auf dem Handy den Download-Link oben öffnen.
2. Die heruntergeladene Datei öffnen. Android fragt einmalig, ob der Browser
   „Apps aus unbekannten Quellen“ installieren darf → erlauben.
3. App öffnen, Token einfügen, „Speichern & prüfen“.

## Benutzung am Turniertag
- Reiter **Offen**: das nächste Spiel ist grün umrandet. Antippen, mit **+ / −** das Endergebnis
  einstellen, **Ergebnis speichern**.
- **Vertippt?** Reiter **Alle Spiele** → Spiel antippen → korrigieren → speichern.
  Oder **Ergebnis löschen**.
- **Kein Empfang in der Halle?** Kein Problem: Das Ergebnis bleibt in der App gespeichert
  (gelb markiert, „nicht übertragen“) und wird automatisch gesendet, sobald wieder Netz da ist.
- Nach dem Speichern dauert es ca. **30–90 Sekunden**, bis die Homepage es zeigt
  (GitHub veröffentlicht die Seite neu).
- **Finale / Spiel um Platz 3 unentschieden:** Die App fragt, wer das Neunmeterschießen gewonnen hat.
- **Gleichstand in einer Tabelle nach allen Kriterien** (Punkte, Tordifferenz, Tore, direkter
  Vergleich): Die App zeigt oben einen gelben Hinweis. Unter **Tabellen** die Teams in der
  Reihenfolge des Neunmeterschießens antippen (Sieger zuerst) und bestätigen.
- Spiele, deren Teams noch nicht feststehen (z. B. Halbfinale vor Ende der Gruppe), lassen sich
  noch nicht eintragen.

## Sicherheit
- Die Homepage ist rein statisch: keine Anmeldung, kein Formular, kein Server – über sie kann
  niemand etwas verändern.
- Schreiben kann nur, wer Schreibrecht im Repository hat. Die App nutzt dafür einen Token, der
  **nur dieses eine Repository** und **nur Dateiinhalte** betrifft und automatisch abläuft.
- Der Token steckt **nicht** in der APK. Er wird beim ersten Start eingegeben und auf dem Handy
  mit einem Schlüssel aus dem Android-Keystore verschlüsselt gespeichert. Er wird nicht gesichert
  und nicht auf andere Geräte übertragen.
- Die App darf technisch nur `docs/data/ergebnisse.json` schreiben.
- Jede Änderung ist ein Commit im Repository: Wer wann was eingetragen hat, ist nachvollziehbar,
  und alles lässt sich zurückdrehen.
- **Handy verloren?** Token auf GitHub (Settings → Developer settings → Personal access tokens)
  löschen. Damit ist der Zugang sofort gesperrt.

## Daten anpassen
- `docs/data/turnier.json` – Turniername, Datum, Ort, Farbe, Gruppen, Teams, Spielplan, Wertung.
- `docs/data/ergebnisse.json` – wird von der App geschrieben, nicht von Hand bearbeiten
  (Ausnahme: alles zurücksetzen → `{"aktualisiert": null, "spiele": {}}`).

Spiele in der Gruppenphase haben `"gruppe"`, K.-o.-Spiele verweisen auf Platzierungen
(`{"gruppe": "A", "platz": 1}`) oder auf Sieger/Verlierer anderer Spiele (`{"sieger": "HF1"}`).
Die Homepage setzt die Teams automatisch ein, sobald sie feststehen.

Tabellen-Reihenfolge (Feld `reihenfolge`): Punkte (3/1/0) → Tordifferenz → mehr erzielte Tore →
direkter Vergleich (nur Spiele der gleichauf liegenden Teams untereinander) → Neunmeterschießen
(wird in der App eingetragen und als `entscheidungen` in `ergebnisse.json` gespeichert).

## Technik
- `docs/` – Homepage (HTML/CSS/JS, keine Abhängigkeiten)
- `docs/lib/turnier.js` – Tabellenberechnung, wird von Homepage **und** App benutzt
- `android/` – App (Kotlin, WebView mit mitgelieferter Oberfläche in `assets/`)
- `.github/workflows/app.yml` – baut bei Änderungen an der App die APK und veröffentlicht sie als Release
- `tests/` – Tests der Tabellenlogik: `node --test tests/*.test.js`

### Optional: fester Signaturschlüssel für App-Updates
Ohne weitere Einrichtung signiert GitHub jede APK mit einem neuen Debug-Schlüssel. Ein
**Update** der App geht dann nur über Deinstallieren + Neuinstallieren (Token danach neu eingeben).
Da Spielplan und Ergebnisse nicht in der App stecken, ist ein App-Update normalerweise gar nicht nötig.

Wer trotzdem Updates ohne Neuinstallation will, legt einen Schlüssel an
(`keytool -genkeypair -v -keystore release.jks -alias turnier -keyalg RSA -keysize 2048 -validity 10000`)
und hinterlegt unter **Settings → Secrets and variables → Actions**:
`KEYSTORE_BASE64` (Inhalt von `base64 -w0 release.jks`), `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`.
