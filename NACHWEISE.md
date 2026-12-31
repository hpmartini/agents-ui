# A-148 · Orkumo-Eingaben

Worktree `/Users/hape/REPOS/wt/agents-ui-eingabe`, Branch `fix/eingabe-nicht-verlieren`.
Zwischenstand `0819d40`, geprüfter Code einschließlich Paket-Build `e0ca175`.

## Nachweise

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

### Erstlieferung auf `f53b662`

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

Push und PR für den Orchestrator:

```sh
cd /Users/hape/REPOS/wt/agents-ui-eingabe
git push -u origin fix/eingabe-nicht-verlieren
gh pr create --repo hpmartini/agents-ui --base main --head fix/eingabe-nicht-verlieren --draft --fill
```

Orkumo pinnt `@hpmartini/agents-ui` in `package.json` und `bun.lock` aktuell auf `67b1cbb`. Nach Hapes Freigabe den Pin auf den veröffentlichten A-148-Stand aktualisieren. Der eingecheckte `dist/`-Build ist Bestandteil des Pakets.

## Übergabepunkte

- Das unabhängige Review wurde vom Worker-Profil abgelehnt. Codex scheiterte beim Anlegen seines Laufverzeichnisses, Claude Opus beim Schreiben des Sitzungsprotokolls. Es liegt kein unabhängiges Urteil vor.
- Das Cockpit-Update scheiterte an der Berechtigung für `cockpit.md.lock`. Der Orchestrator kann den Stand aus diesem Bericht übernehmen.
