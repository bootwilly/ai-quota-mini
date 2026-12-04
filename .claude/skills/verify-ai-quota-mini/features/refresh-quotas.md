# Refresh and quota cards

The app polls each enabled provider (Codex, Antigravity, Claude Code) when it starts, then on the polling interval, and again whenever the user clicks `重新整理`. It shows one card per provider. Each card holds quota groups, and each group holds windows with the remaining percentage, a reset time in Taipei time, and a status pill. A failed update keeps the last good data and marks it stale. It never shows the failure as 0%.

## Sub-features

- `refresh-initial` runs one refresh on launch. The cards go from `等待更新` to a real status.
- `refresh-manual` runs when the user clicks `重新整理`. The button reads `更新中` and is disabled while the refresh runs, and `.sync-copy` shows `正在同步配額`, then `更新於 <time>`.
- `refresh-bars` renders a bar per window: a `[role=progressbar]` with `aria-valuenow`, plus a `.reset-label`.
- `refresh-groups` shows Antigravity's `Gemini 模型` and `Claude 與 GPT 模型` as separate groups.
- `refresh-stale` shows `資料過期` and keeps the last values after a failure that follows a success.
- `refresh-disabled` shows a disabled provider's card as `已停用` and does not poll it.

## How to get to it (user POV)

- Open the app. The initial refresh runs automatically.
- Click `重新整理` in the toolbar.
- Wait for the polling interval (300 s at baseline).
- Choose 更新 in the tray menu. This is not reachable over CDP; see [tray](./tray.md).

## Driving it with qm.mjs

Preconditions:

- Baseline launch with the first refresh settled.

Steps:

- **Initial data.** Run `$QM snapshot refresh/01-initial.txt` and `$QM screenshot refresh/01-initial.png`. The snapshot lists `h2 Codex`, `h2 Antigravity`, and `h2 Claude Code`, each followed by `span.status-pill 已更新` (or an error status with its `.provider-message`) and `progressbar "<group> <window> 剩餘比例" <n>` lines.
- **Manual refresh starts.** Run `$QM click '[data-action=refresh]'`, then `$QM wait "document.querySelector('[data-action=refresh]').disabled" 3000`. The button is disabled and `.sync-copy` reads `正在同步配額`. If the refresh finishes before the wait polls, the wait times out. Treat that as a race, not a failure, and use the next step's timestamp as proof.
- **Manual refresh completes.** Run `$QM wait "!document.querySelector('[data-action=refresh]').disabled && document.querySelector('.sync-copy').innerText.startsWith('更新於')" 60000`. Then run `$QM snapshot refresh/02-after.txt`. The `更新於` time is later than it was in `01-initial`.
- **Recorded sample.** Run `$QM proof refresh quota-history.json`. The stored history now has entries with the refresh's timestamp, one per provider, group, and window.
- **Disabled provider.** Use [settings](./settings.md) to turn off `claudeCodeEnabled` and save. The Claude Code card shows `已停用` and `已停用，不會執行輪詢。`, and later refreshes do not change it.

## Gotchas

- Provider latency varies. Codex starts an app-server and agy has a 15 s print timeout. Use waits of 60 s or more, never fixed sleeps.
- A second refresh that starts while one is running is rejected by Rust with the notice `正在更新配額，請稍候`. The click is ignored on the frontend while `refreshing` is true, so this shows up only after a reload or with the tray.
- `refresh-stale` needs a provider that succeeds and then fails, for example a CLI that is temporarily missing from `PATH`. Baseline cannot produce that. Report the sub-feature as not exercised unless you set that up.
- Antigravity groups can show `重設於 1/1 上午08:00` (epoch) when the CLI returns no reset time. That is the CLI's data, not a rendering bug.
