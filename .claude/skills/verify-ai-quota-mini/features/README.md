# AI Quota Mini verification map

This directory is the maintained source for verifying the user-facing behavior of AI Quota Mini. Read this index first, then use the matching feature file as the recipe. Every command assumes `QM="node .claude/skills/verify-ai-quota-mini/scripts/qm.mjs"` and the repo root as cwd. See `../SKILL.md` for launch, doctor, and cleanup.

## Baseline preconditions

- A release exe built from the checkout: `npx tauri build --no-bundle`, with `~/.cargo/bin` on `PATH`.
- No other `ai-quota-mini.exe` is running. The user quits theirs from the tray (`退出`).
- `$QM launch` printed `READY`, and `$QM doctor` exits 0.
- Baseline settings are written by `launch`: Codex, Antigravity, and Claude Code enabled, `bar` mode, 300 s, and not always-on-top. The user's own `quota-history.json` stays in place unless you pass `--empty-history`.
- The first refresh has settled:

  ```bash
  $QM wait "document.querySelectorAll('.provider-card.is-loading').length===0 && !document.querySelector('[data-action=refresh]').disabled" 60000
  ```

- Providers are real local CLIs and logins. On the machine where this map was written (2026-12-04), all three returned data (status `已更新`).

## Driving conventions

- Start each recipe from baseline unless its preconditions say otherwise.
- Click with `$QM click '<css>'`, which sends real mouse events. Type with `$QM type`. Read with `$QM eval` and `$QM wait`. Never mutate through `eval` or `invoke`.
- Prefer `data-action`, `data-setting`, `aria-label`, and `role` handles. Re-query after every action, because the app re-renders its whole DOM.
- Never reload (`location.reload()`) while `[data-action=refresh]` is disabled. See Gotchas in [settings](./settings.md).
- `$QM cleanup` restores the user's `%APPDATA%\com.aiquotamini.widget` files. Proof artifacts in `output/verify/<runId>/` are kept.

## Proof and skip reporting

- Capture the state before and after each action with `$QM snapshot <feature>/<step>.txt` and `$QM screenshot <feature>/<step>.png`.
- Mutation proof adds `$QM proof <feature> settings.json|quota-history.json`, so the stored file is the second view.
- Record the feature ID and the entry point you used.
- Tray entry points (menu, tooltip) and window drag are not reachable over CDP. Report them as **unverified by this harness** unless you drove them with desktop control.
- A provider that is unavailable on the current machine is reported with its card message. Never stub it.

## Feature entry contract

Each feature file has an H1, a one-paragraph description, and then these four H2s in order:

1. `Sub-features`
2. `How to get to it (user POV)`
3. `Driving it with qm.mjs`
4. `Gotchas`

## Features

- [Refresh and quota cards](./refresh-quotas.md) covers automatic and manual refresh, per-provider cards, bars, reset times, and stale or error states.
- [Settings](./settings.md) covers provider toggles, polling interval, bar or gauge display, always-on-top, save, cancel, and persistence. **Proven end to end on 2026-12-04.**
- [Mini mode](./mini-mode.md) covers collapse and expand, the compact summary, and the native window resize.
- [Usage trend history](./history.md) covers the trend panel, the 24 h / 7 d / 30 d ranges, and the inline sparklines.
- [Tray and hide](./tray.md) covers hiding to the tray, the tray menu, and the tooltip. These are mostly outside CDP.
