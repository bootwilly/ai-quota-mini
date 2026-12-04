---
name: verify-ai-quota-mini
description: Launch and drive the real AI Quota Mini desktop app (Tauri v2 + WebView2 on Windows) over CDP to prove UI behavior — quota cards, settings, bar/gauge modes, mini mode, usage-trend history — with screenshots, UI text snapshots, and the stored settings/history files as evidence. Use it whenever a change to src/ or src-tauri/src must be shown working in the real app, not just in vitest/cargo tests.
---

# Verify AI Quota Mini

AI Quota Mini is a frameless, transparent Windows tray widget. Its UI is a WebView2 page (`index.html` → `src/main.ts`), and its data comes from the Rust side through Tauri `invoke`. `npm run dev` alone is **not** the app: without Tauri, every `invoke` fails. Verification always drives the **release exe**, launched with a WebView2 remote-debugging port. A zero-dependency Node script drives it over CDP.

All commands run from the repo root (`F:\Temp\ai-quota-mini`). Use Git Bash or PowerShell. The helper needs Node 22 or newer (global `WebSocket`).

```bash
QM="node .claude/skills/verify-ai-quota-mini/scripts/qm.mjs"
```

## Isolation (read first)

- The app writes `settings.json` and `quota-history.json` to `%APPDATA%\com.aiquotamini.widget\`, which is the **same folder the user's own copy uses**. Tauri resolves it from the Windows known folder, and no env var redirects it. `launch` backs up both files to the run's scratch dir, then writes a baseline `settings.json`. `cleanup` restores the backup. Always run `cleanup`, including after a failed attempt.
- Only **one instance** may run. `launch` refuses if any `ai-quota-mini.exe` is already running. The user's copy shares the same files, so ask the user to quit it from its tray menu (`退出`). Never kill it yourself.
- The WebView2 profile is isolated per run (`WEBVIEW2_USER_DATA_FOLDER` under `%TEMP%\ai-quota-mini-verify\<runId>\webview2`).
- Providers are real. Codex runs `codex.cmd app-server`, Antigravity runs `agy.exe --print /usage`, and Claude Code reads `~/.claude/.credentials.json` and calls `api.anthropic.com/api/oauth/usage`. All of them are read-only quota reads with the user's existing logins. The app never logs in, logs out, or writes credentials. A provider that is not installed or not logged in renders an error or unavailable card. That is real behavior, not a harness failure.
- The window appears on the user's desktop. Baseline sets `alwaysOnTop: false` so it doesn't cover their work.

## Launch

1. Build what is checked out. This takes about 2–4 minutes from cold and under 1 minute incrementally:

   ```bash
   export PATH="$HOME/.cargo/bin:$PATH"
   npx tauri build --no-bundle
   ```

   This runs `npm run build` (tsc + vite) and then `cargo build --release`, and produces `src-tauri/target/release/ai-quota-mini.exe` with the frontend embedded. `doctor` fails if any file in `src/` or `src-tauri/src/` is newer than the exe.

2. Start it:

   ```bash
   $QM launch                     # baseline settings: all 3 providers on, bar mode, 300 s, not on top
   $QM launch --empty-history     # also start with no quota-history.json
   $QM launch --keep-settings     # keep the user's settings.json as-is (still backed up/restored)
   QM_SETTINGS='{"displayMode":"gauge"}' $QM launch   # override baseline fields
   QM_PORT=9333 $QM launch        # if 9223 is taken
   ```

   **Ready** means `launch` printed `READY pid=… port=… runId=…`. That line appears only after the page has rendered `.app-shell` and the refresh button over CDP. It also prints the evidence dir, `output/verify/<runId>/`. On start, the app immediately runs one refresh. Provider cards then go from `等待更新` to a real status within roughly 5–20 s, so wait for that (see Drive) before you assert data.

## Doctor

```bash
$QM doctor
```

This check is read-only. It requires all of the following:

- a recorded run
- our pid alive
- the CDP port owned by a `msedgewebview2.exe` whose command line contains our run's profile dir. This proves we are not driving the user's instance.
- an exe that is newer than the sources
- a page titled `AI Quota Mini` with `window.__TAURI_INTERNALS__` present

Run it first whenever anything looks off. Exit code 0 means the instance is worth driving.

## Drive

| Command | What it does |
| --- | --- |
| `$QM click '<css>'` | Waits up to 10 s for the element, scrolls it into view, and dispatches real mouse move, press, and release events at its center. |
| `$QM type '<css>' '<text>'` | Focuses the element, selects its contents, and inserts the text the way a typed user input would. This fires `input` events. |
| `$QM wait '<js expr>' [ms]` | Polls a JS expression until it is truthy. The default timeout is 30000 ms. It prints the value. |
| `$QM eval '<js expr>'` | Reads page state. Use it for assertions only, never to mutate. |
| `$QM snapshot <file>` | Writes a text outline to `output/verify/<runId>/<file>`: viewport size, headings, buttons with their `action=`, input states, progressbars with `aria-valuenow`, status pills, and messages. |
| `$QM screenshot <file>` | Writes a PNG of the WebView to the evidence dir. |
| `$QM proof <name> [settings.json] [quota-history.json]` | Copies the stored files from `%APPDATA%` into `output/verify/<runId>/<name>/`. This is the second view of a mutation. |

Stable handles, all from `src/ui.ts` and `src/ui/history.ts`:

| Purpose | Handle |
| --- | --- |
| Title bar buttons | `[data-action=toggle-history]` (用量趨勢), `[data-action=toggle-expand]` (收合/展開), `[data-action=toggle-settings]` (設定), `[data-action=hide]` (最小化到系統匣) |
| Toolbar | `[data-action=refresh]` (重新整理; it reads `更新中` and is disabled while refreshing), `.sync-copy` (`正在同步配額` / `更新於 …` / `尚未同步`) |
| Provider cards | `.provider-card` in order Codex, Antigravity, Claude Code. State classes are `is-loading`, `is-disabled`, `ok`, `stale`, and error statuses. `.status-pill` holds the label. |
| Bars | `.quota-group h3`, `[role=progressbar][aria-label="<group> <window> 剩餘比例"]` with `aria-valuenow`, `.reset-label` |
| Gauges | `.quota-gauge`, `svg.gauge-svg[aria-label]`, `.gauge-pointer`, `.gauge-legend-item` |
| Settings panel | `aside.settings-panel`, `input[data-setting=codexEnabled\|antigravityEnabled\|claudeCodeEnabled\|alwaysOnTop]` (checkbox), `input[data-setting=pollingIntervalSeconds]` (number), `input[data-setting=displayMode][value=bar\|gauge]` (radio), `[data-action=save-settings]` (儲存設定), `.secondary-button[data-action=close-settings]` (取消) |
| Mini mode | `.app-shell.is-collapsed`, `.mini-summary` / `.mini-stat`, `.mini-gauge-summary` |
| History | `.history-panel`, `[data-action=history-24\|history-168\|history-720]` with `aria-pressed`, `.history-card`, `svg[aria-label$="剩餘用量歷史"]`, `.history-empty` |
| Notices | `.notice[role=status]`, which disappears after a few seconds |

Wait for the first refresh to settle:

```bash
$QM wait "document.querySelectorAll('.provider-card.is-loading').length===0 && !document.querySelector('[data-action=refresh]').disabled" 60000
```

Never `location.reload()` while `[data-action=refresh]` is disabled. If you do, the reloaded page's first refresh is refused by the Rust overlap guard, and the cards sit at `等待更新` until the next poll. See the Gotchas in `features/settings.md`.

The DOM is re-rendered wholesale (`innerHTML`) on every state change. Never hold element references across actions; re-query by selector each time, which the helper does.

Not reachable over CDP: the system tray icon, its menu (顯示/更新/最小化/退出), its hover tooltip, and native window drag. Those need desktop control (the computer-use tools) or a human. If a change touches them, report them as unverified by this harness, not as verified.

## Evidence

Everything goes under `output/verify/<runId>/`. The folder is git-ignored and survives `cleanup`. A proof for a feature includes:

- a `snapshot` and a `screenshot` **before** the action and **after** it, named `<feature>/<step>.txt|png`
- for mutations (settings save, history recording), `$QM proof <feature> …` after the action, so the on-disk value is the second view
- the feature ID and entry point you used, stated in your report

Proof standards:

- Drive the user path: click buttons and change inputs. Do not call `invoke(...)`, edit `settings.json` mid-run, or set DOM state via `eval`.
- No mocks. Providers are real. If a provider is unavailable on this machine, say so and verify with the ones that work. Do not stub it.
- A status pill or notice alone is insufficient. Confirm through a second view: reopen the panel, reload with `$QM eval 'location.reload()'` and wait for `.app-shell` again, or check the stored file.
- A skipped entry point (for example, the tray `更新` instead of the toolbar `重新整理`) is reported as skipped, not as covered.

## Cleanup

```bash
$QM cleanup
```

Cleanup does four things:

1. It kills only the recorded pid's process tree (`taskkill /PID <pid> /T /F`), which includes its WebView2 children. It never kills by image name.
2. It restores `settings.json` and `quota-history.json` from the backup, or deletes them if none existed before the run.
3. It removes the run's scratch dir (profile and backup).
4. It prints the evidence dir it **kept**.

Run cleanup after every run, including failed ones. It is idempotent and prints `nothing to clean up` when there is no run.

## Feature map

See [features/README.md](features/README.md). It is the maintained list of user-facing features and their recipes. A proof that drives one convenient entry point is incomplete when the map lists others.
