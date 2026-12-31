# Orkumo: Links öffnen sich im System, die Ansicht springt nicht mehr

Worktree `/Users/hape/REPOS/wt/agents-ui-ansicht`, Branch `fix/links-und-scrollruhe`, [PR 58](https://github.com/hpmartini/agents-ui/pull/58).
Messungen, GIFs und die Probe in der gepackten App liegen im [Orkumo-PR 429](https://github.com/hpmartini/Orkumo/pull/429) (`NACHWEISE.md`, `docs/nachweise/links-und-scrollruhe/`).

| ID | Befehl oder Artefakt | Ergebnis |
| --- | --- | --- |
| AC-1 | `NODE_ENV=test npx vitest run src/test/linkGestures.test.tsx src/test/links.test.ts` | erfüllt: Fundorte Chat, Codeblock, Werkzeugausgabe, Terminal, Dateiliste, Cockpit. Auf altem Code 33 rot |
| AC-2 | dieselben Tests | erfüllt: gesperrte Schemata und fehlende Dateien öffnen nichts und melden sich |
| AC-3 | Orkumo `NACHWEISE.md`, „Auslöser“ | erfüllt |
| AC-4 | `NODE_ENV=test npx vitest run src/test/chatReplay.test.tsx`, Orkumo `scripts/review/ansicht.sh` | erfüllt: nachher 31 von 31 |
| AC-5 | `NODE_ENV=test npx vitest run src/test/followLogRestore.test.tsx`, Orkumo `scripts/review/ansicht.sh` | erfüllt |
| AC-6 | `bun run test`, `npx tsc --noEmit`, `bun run lint`, `bun run build` | erfüllt: Typen, Lint und Build sauber. 1387 grün, 1 Zeitüberschreitung unter Last, einzeln grün |

---

# A-148 · Orkumo-Eingaben

Worktree `/Users/hape/REPOS/wt/agents-ui-eingabe`, Branch `fix/eingabe-nicht-verlieren`.
Letzte Nacharbeit für [PR #57](https://github.com/hpmartini/agents-ui/pull/57), auf Basis von `36f79e7`.

## Nachweise

| ID | Befehl oder Artefakt | Ergebnis |
| --- | --- | --- |
| AC-1 | `node node_modules/vitest/vitest.mjs run src/test/promptHistoryReview.test.ts` | Vorher rot bei 25 korrigierten Wörtern und langsamen Backspaces. Danach bleiben 19 ältere Prompts und der längste Stand des geleerten Prompts abrufbar. Die Testuhr rückt pro Schritt um 1,6 Sekunden vor. Der IME-Ereignistest ist grün. |
| AC-2 | `node node_modules/vitest/vitest.mjs run src/test/promptRecovery.test.tsx` und `node scripts/check-composer-drafts.mjs --storage` | Vorher rot. Wiederherstellung sichert jetzt 40.000 und 300.000 Zeichen sowie schlüsselartig formulierten Text. Bei fehlgeschlagenem Backup bleibt das Feld unverändert und zeigt einen Hinweis. Bei Quotenfehlern werden alte Stände nur in diesem Verlauf verdrängt. Ein Entwurf mit einem erkannten echten Schlüssel bleibt im Feld, da ein redigierter Verlaufseintrag ihn nicht vollständig sichern könnte. |
| AC-3 | `node node_modules/vitest/vitest.mjs run src/test/promptRecovery.test.tsx`, [Screenshot](docs/draft-recovery.png) | Alle fünf Beispiele aus dem Review sind wortgetreu im Verlauf. Bei einem synthetischen Schlüssel mit gültigem Format bleibt der Satz erhalten und nur der Wert wird durch `[Schlüssel entfernt]` ersetzt. |
| AC-4 | `node node_modules/vitest/vitest.mjs run src/test/localDrafts.test.ts src/test/chatPaneR2.test.tsx` | Mit `fake-indexeddb` nach 60 Tagen Text aus IndexedDB und Anhangsbytes wieder gelesen. Ein gezielt fehlgeschlagenes Lesen der Anhänge lässt die gespeicherten Anhänge unverändert. |
| AC-5 | `node node_modules/vitest/vitest.mjs run src/test/chatPaneR2.test.tsx` und [Browsertest](scripts/check-composer-drafts.mjs) | Zwei Composer teilen den IndexedDB-Speicher. Ein zweiter Sendeversuch mit unverändertem Text war vorher rot und zeigt jetzt eine Warnung, während am PTY-Ausgang genau ein Sendevorgang ankommt. Die `/clear`-Fälle prüfen den Wechsel der Transkript-ID mit Entwurf sowie während eines Uploads. Zwei Chromium-Seiten prüfen gemeinsam gespeicherten Text und die Wiederherstellung des verdrängten Stands. |
| AC-6 | `NODE_ENV=test node node_modules/vitest/vitest.mjs run --maxWorkers=4`, `node node_modules/typescript/bin/tsc --noEmit` und Paket-Build unten | 142 Testdateien mit 1.326 Tests grün. Typecheck und Paket-Build grün. Der Dev-Server liefert unter `http://100.107.167.100:4187/?drafts=1` HTTP 200. |

Der Browserlauf nutzt die echte Eingabeoberfläche mit Demo-Transport und prüft auch den simulierten 503-Zustand sowie die Browserkonsole. Der Sende-Test zählt die Aufrufe am PTY-Adapter. Die installierte Orkumo-App, eine native IME-Sitzung und ein realer Server-Reset waren nicht Teil der Prüfung. Eine erneute Sendung desselben Entwurfs erfordert nach der Warnung eine Bestätigung. Bei fehlgeschlagener Ablageprüfung wird der Sendeversuch angehalten. Das Eingabefeld bleibt bedienbar.

```sh
cd /Users/hape/REPOS/wt/agents-ui-eingabe
node node_modules/typescript/bin/tsc -p tsconfig.build.json
node node_modules/@tailwindcss/cli/dist/index.mjs -i src/styles.css -o dist/styles.css --minify
git push origin HEAD:refs/heads/fix/eingabe-nicht-verlieren
```

Gemäß Folgeauftrag gibt es keine dritte Review-Runde. Der General Director spielt die Fälle nach. Push und Merge bleiben bei der Übergabe. Das Cockpit-Update scheiterte erneut an der Berechtigung für `cockpit.md.lock`.

## Nachweise der vorherigen Nacharbeit

### Nacharbeit zu PR #57

| ID | Befehl oder Artefakt | Ergebnis |
| --- | --- | --- |
| AC-1 | `node node_modules/vitest/vitest.mjs run src/test/promptRecovery.test.tsx` und [Browsertest](scripts/check-composer-drafts.mjs) | Vorher rot. Nach 100 zusammenhängenden Backspaces bleibt ein älterer Stand abrufbar. Der Komponententest prüft zusätzlich IME-Ereignisse mit Zwischen- und Endwert. |
| AC-2 | `node node_modules/vitest/vitest.mjs run src/test/chatPaneR2.test.tsx` | Vorher rot. Der alte Prompt ging zunächst mit Zitat und PDF an den PTY-Ausgang. Jetzt liefert ihn der Sendeweg ohne beides aus. Beim nachfolgenden Senden des Entwurfs geht das Zitat mit und der Upload wird einmal aufgerufen. |
| AC-3 | `node node_modules/vitest/vitest.mjs run src/test/promptRecovery.test.tsx`, [Browsertest](scripts/check-composer-drafts.mjs), [Screenshot](docs/draft-recovery.png) | Vorher rot. Einzelnes Löschen und „Verlauf löschen“ im Browser geprüft. Der Test prüft den Ablauf nach sieben Tagen und die Erkennung von Schlüsselformaten. F8 öffnet die Liste ohne Zeicheneingabe. Auf einem Mac mit Medientasten dafür ggf. Fn+F8 verwenden. |
| AC-4 | `node node_modules/vitest/vitest.mjs run src/test/localDrafts.test.ts src/test/chatPaneR2.test.tsx` und `node scripts/check-composer-drafts.mjs --storage` | Grün. Zwei Chromium-Seiten prüfen gemeinsam gespeicherten Text und Abruf des verdrängten Stands. Bei simuliertem Quotenfehler und hängender IndexedDB bleibt die Eingabe bedienbar und der zuvor eingegebene Text im Arbeitsspeicher abrufbar. Komponententests prüfen `/clear` mit einem unveröffentlichten Entwurf und während eines laufenden Uploads. |
| AC-5 | `NODE_ENV=test node node_modules/vitest/vitest.mjs run --maxWorkers=4`, `node node_modules/typescript/bin/tsc --noEmit`, `node node_modules/typescript/bin/tsc -p tsconfig.build.json && node node_modules/@tailwindcss/cli/dist/index.mjs -i src/styles.css -o dist/styles.css --minify` | 141 Dateien und 1.314 Tests grün. Typecheck und Paket-Build grün. Code in `321fd10`. Push-Befehl unten. Die Vorschau unter `http://100.107.167.100:4187/?drafts=1` lieferte HTTP 200. |

Der Text hat getrennte Speicherpfade und eine Revisionsnummer. Anhänge werden getrennt mit einer Obergrenze von 32 MiB pro Entwurf gespeichert. Der Wiederherstellungsverlauf hält bis zu 20 Stände pro Ziel mit höchstens 32.000 Zeichen pro Stand und einer gemeinsamen Speichergrenze. Alte, unbefristete Verlaufseinträge werden beim ersten Zugriff bereinigt, da ihnen Zeitstempel fehlen und sie Schlüssel enthalten können. Erkannte Schlüssel bleiben im sichtbaren Entwurf stehen. Wenn beide dauerhaften Speicher ausfallen, bleibt der Text bis zum Schließen des Fensters im Arbeitsspeicher verfügbar. Erkennungsregeln decken typische Schlüssel- und Tokenformate ab.

Der Browserlauf nutzt die echte Eingabeoberfläche mit einem Demo-Transport. Der Sende-Regressionstest prüft die tatsächlichen Argumente am PTY- und Upload-Adapter. Eine native IME-Sitzung, die installierte Orkumo-App und ein realer Server-Reset wurden nicht geprüft.

```sh
cd /Users/hape/REPOS/wt/agents-ui-eingabe
git push origin HEAD:refs/heads/fix/eingabe-nicht-verlieren
```

Der Push aktualisiert den bestehenden PR [#57](https://github.com/hpmartini/agents-ui/pull/57).

Review-Runde 2 blockiert: vom Auto-Modus oder einer Berechtigung abgelehnt. Codex konnte sein Laufverzeichnis nicht anlegen, Claude Opus konnte sein Sitzungsprotokoll nicht schreiben. Das Cockpit-Update scheiterte an der Berechtigung für `cockpit.md.lock`.

## Erstlieferung auf `f53b662`

| ID | Befehl oder Artefakt | Ergebnis |
| --- | --- | --- |
| AC-1 | [Browsertest](scripts/check-composer-drafts.mjs), Abschnitt AC-1 | Vor dem Fix rot. Nach Hoch, X und Runter stand `XLatest sent prompt` statt des zweizeiligen Entwurfs im Feld. Nach dem Fix grün mit echten Tasten, zwei Verlaufseinträgen, erneutem Aufrufen des bearbeiteten Eintrags und erhaltenem Dateianhang. |
| AC-2 | [Browsertest](scripts/check-composer-drafts.mjs), Abschnitt AC-2 | Grün. Zwei Sitzungen, Neuladen und Neustart von Chromium mit demselben Profil. Beide Entwürfe blieben getrennt, der Anhang blieb bei der ersten Sitzung. |
| AC-3 | [Browsertest](scripts/check-composer-drafts.mjs), Abschnitt AC-3, [Screenshot](docs/draft-recovery.png) | Grün. Klick nach Leeren, Alt+Shift+R und Enter nach Überschreiben, die 20 jüngsten Stände einschließlich des ältesten auswählbar. Kein Übertrag in die zweite Sitzung. Auch im Aufgabenformular grün. Der simulierte 503-Fehler erschien, die Browserkonsole blieb frei von Fehlern. |
| AC-4 | `NODE_ENV=test node node_modules/vitest/vitest.mjs run --maxWorkers=4`, `node node_modules/typescript/bin/tsc --noEmit`, Paket-Build und Befehle unten | 139 Testdateien mit 1.305 Tests grün. Die gezielte Thread-Prüfung bestand mit 27 Tests. Typecheck und Build grün. ESLint über die bearbeiteten Dateien ohne Fehler, 13 Hook-Warnungen. Tailscale-Vorschau mit HTTP 200 geprüft. Push und PR liegen beim Orchestrator. |

Der Browsertest bedient die echten Eingabekomponenten über `AgentsView` und nutzt den lokalen Speicher von Chromium. Die Vorschau liefert Sitzungen und gesendete Nachrichten über ihren Demo-Transport. Ein Lauf in der installierten Orkumo-Desktop-App steht aus. Änderungen in Orkumo und ein Neustart der laufenden App liegen außerhalb dieses Auftrags.

## Ausführbare Befehle

Nach Bereitstellung der Paketabhängigkeiten im Worktree:

```sh
cd /Users/hape/REPOS/wt/agents-ui-eingabe
bun run demo --host 0.0.0.0 --port 4187 --strictPort
```

In einer zweiten Shell. `PLAYWRIGHT_MODULE` und `CHROMIUM_EXECUTABLE` können auf vorhandene Installationen zeigen. Der Worker nutzte `DRAFT_SINGLE_PROCESS=1` für Chromium unter macOS.

```sh
cd /Users/hape/REPOS/wt/agents-ui-eingabe
curl -fsS -o /dev/null -w '%{http_code}\n' 'http://100.107.167.100:4187/?drafts=1'
DRAFT_SCREENSHOT=docs/draft-recovery.png node scripts/check-composer-drafts.mjs
```

Orkumo pinnt `@hpmartini/agents-ui` in `package.json` und `bun.lock` aktuell auf `67b1cbb`. Nach Hapes Freigabe den Pin auf den veröffentlichten A-148-Stand aktualisieren. Der eingecheckte `dist/`-Build ist Bestandteil des Pakets.

## Übergabepunkte

- Das unabhängige Review wurde vom Worker-Profil abgelehnt. Codex scheiterte beim Anlegen seines Laufverzeichnisses, Claude Opus beim Schreiben des Sitzungsprotokolls. Es liegt kein unabhängiges Urteil vor.
- Das Cockpit-Update scheiterte an der Berechtigung für `cockpit.md.lock`. Der Orchestrator kann den Stand aus diesem Bericht übernehmen.
