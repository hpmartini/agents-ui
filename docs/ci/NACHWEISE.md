# Nachweise: agents-ui CI (Typecheck, Tests, Lint, dist-Abgleich)

Vertrag: `~/MAGOS/briefings/2026-12-10-agents-ui-ci.md` · PR: https://github.com/hpmartini/agents-ui/pull/43 · Bericht: `~/MAGOS/system/runs/handoff/agents-ui-ci.md`

Woodpecker-Basis: `https://woodpecker-ci-tv94.srv1329780.hstgr.cloud/repos/50/pipeline/<Nr>`

| ID | Befehl / Artefakt | Ergebnis |
| --- | --- | --- |
| AC-1 | `.woodpecker/ci.yml` (Events `push` + `pull_request`); PR-Lauf [#8](https://woodpecker-ci-tv94.srv1329780.hstgr.cloud/repos/50/pipeline/8), Push-Lauf [#7](https://woodpecker-ci-tv94.srv1329780.hstgr.cloud/repos/50/pipeline/7) | Schritte clone, install, typecheck (`tsc --noEmit`), test (`vitest run`), lint, dist (`bun run build` + `git diff --exit-code dist` + Check auf neue Dateien) einzeln sichtbar, alle grün |
| AC-2 | `bun run lint` (= `eslint . && prettier --check .`) lokal auf 507b250 + CI-Schritt `lint` in #7/#8 | exit 0; 0 Fehler, 18 Warnungen (`react-hooks/exhaustive-deps`, bewusst Warnung); Prettier: alle geprüften Dateien konform |
| AC-3 | Wegwerf-Branches `ci-probe/*` (je 1 Commit, danach gelöscht, `git ls-remote origin 'refs/heads/ci-probe/*'` = 0) | Typfehler [#3](https://woodpecker-ci-tv94.srv1329780.hstgr.cloud/repos/50/pipeline/3): nur `typecheck` rot (TS2322) · roter Test [#4](https://woodpecker-ci-tv94.srv1329780.hstgr.cloud/repos/50/pipeline/4): nur `test` rot (1 failed) · Lint [#5](https://woodpecker-ci-tv94.srv1329780.hstgr.cloud/repos/50/pipeline/5): nur `lint` rot (no-unused-vars) · veraltetes dist [#6](https://woodpecker-ci-tv94.srv1329780.hstgr.cloud/repos/50/pipeline/6): nur `dist` rot (`dist/index.js` 1 +) |
| AC-4 | `gh pr checks 43 -R hpmartini/agents-ui` | `ci/woodpecker/pr/ci pass` (#8), `ci/woodpecker/push/ci pass` (#7) |
| AC-5 | Dauer erster Schritt Start → letzter Schritt Ende (`woodpecker-cli pipeline ps`) | #2 143 s, #7 153 s, #8 149 s (≤ 5 min; Stretch ≤ 2 min nicht erreicht, Test-Schritt allein ~88 s) |
| AC-6 | PR #43, Abschnitt `## Nachweise` | je AC eine Zeile |
| AC-7 | Frischer Opus-Review (mw:reviewer), Ergebnis als PR-Kommentar | offen |

Übergabepunkt: Merge durch den GD – PR offen, Wort angefragt.
