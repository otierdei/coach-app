# Coach App: Karte für Claude

Persönliche PWA (Heute, Woche, Aufgaben, Fitness, Leben) auf GitHub Pages. Daten über den Cloudflare Worker `coach-push` und Google Apps Script. Kein Build Schritt. Öffentliches Repo: nie Gesundheitsdaten, Schlüssel oder private Adressen hinein.

`tools/build_from_v67.py` nicht mehr benutzen: Der Code wird seit Langem direkt hier geändert, ein Neubau würde das überschreiben.

## Sparsam lesen
- Nie öffnen: `fig/body.json` (1 Mio. Zeichen in einer Zeile), `fig/three-r149.min.js` (600.000 Zeichen). Bei Suchen `fig/` auslassen.
- `js/app-05.js` enthält eine Zeile mit über 43.000 Zeichen (Übersetzungen). Suchtreffer immer mit `| cut -c1-160` kürzen.
- Funktion finden: `grep -nE 'function NAME\b' js/*.js api.js worker/src/*.js | cut -c1-160`
- Schichten in `theme.css`: `grep -nE '^/\* =====' theme.css | cut -c1-140`
- Nur den nötigen Bereich lesen (Read mit offset und limit).

## Wo was steht
Alle `js/app-NN.js` teilen sich einen globalen Namensraum, spätere Dateien können frühere Funktionen überlagern.

| Thema | Datei |
|---|---|
| Speichern, Protein, Trainingsplan (`weekPlan`, `sessionDef`) | `js/app-01.js` |
| Karten für Heute, Belastung, Oti Alter, PAI (`renderToday`) | `js/app-02.js` |
| Schlaf, Fortschritt, Trainings, Einstellungen | `js/app-03.js` |
| Gesundheitsdaten einlesen, Muse, Drive, Zeitplan Export | `js/app-04.js` |
| Übersetzung Englisch und Deutsch | `js/app-05.js` |
| Gewohnheiten, Rule of Life, Musik | `js/app-06.js` |
| Leben Seite, Aufgaben Logik | `js/app-07.js` |
| Aufgaben Anzeige, Tabs, Nachlesen der Nacht | `js/app-08.js` |
| Woche und Kalender | `js/app-09.js` |
| 3D Übungsfiguren | `js/app-10.js`, `fig/ex3.js`, `fig/fig3.js` |
| Auf und Zuklappen | `js/app-11.js` |
| Ergebnis Karten der Agenten | `js/app-12.js` |
| Morgenbriefing als Karten | `js/app-13.js` |
| Raum Hub Aufgaben (nur lesen) | `js/app-14.js` |
| ChurchTools Dienste zu Aufgaben | `js/app-15.js` |
| Reha Plan | `js/app-16.js` |
| Heute auf einen Blick | `js/app-17.js` |
| Fitness auf einen Blick (`GL_AREAS`) | `js/app-18.js` |
| Finanzen mit Face ID (Beträge nie speichern) | `js/app-19.js`, `worker/src/finance.js` |
| Verbindung zum Backend | `api.js` |
| Server, Push, Datenablage | `worker/src/index.js`, `webpush.js`, `data.js` |
| Aussehen | `styles.css` (alt), `theme.css` (gilt, letzte Schicht gewinnt), `desktop.css` |
| Eigene App "Vital" | `vital/` (eigener Worker, eigene Datenbank, siehe `vital/README.md`) |

## Regeln beim Ändern
- Ein Zweig pro Änderung (`claude/<thema>`). Push auf main ist sofort live, nur nach Otis Ja.
- Bei App Änderungen `?v=2026MMDDx` an allen Stellen in `index.html` und `coach-vNN` in `sw.js` hochzählen.
- Neues CSS ans Ende von `theme.css`, mit `#v-<seite>` davor. Kein Orange.
- Texte über `L("english","deutsch")`.
- Schlafphasen bleiben in jeder Schlaf, Erholungs und Trainingsansicht sichtbar.
- Satz Häkchen hängen an der Position: In bestehenden Trainingswochen neue Blöcke nur ans Ende.

## Testen
- `cd worker && node --test test/*.test.mjs 2>&1 | tail -20` (`data.test.mjs` braucht einen lokalen Server auf Port 8799)
- `node --test vital/test/vital.test.mjs` nur bei Änderungen in `vital/`

Aktueller Stand und Offenes stehen nicht hier, sondern im Projekt OTI HQ: "claude/14-12-2026 coach-stand.md". Diese Datei nur ändern, wenn sich der Aufbau ändert.
