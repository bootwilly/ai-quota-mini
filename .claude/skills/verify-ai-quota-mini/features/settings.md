# Settings

The gear opens a settings panel. In it, the user picks which providers to poll, the polling interval (30–3600 s), the display mode (`長條` bar or `指針` gauge), and whether the window stays on top. Changes stay a draft until the user clicks `儲存設定`. A background refresh does not wipe the draft. `取消` discards it. Saved settings persist to `%APPDATA%\com.aiquotamini.widget\settings.json` and survive a reload or restart.

## Sub-features

- `settings-open` opens the panel from the gear. In mini mode the window temporarily expands to 620 px for the panel.
- `settings-providers` toggles `codexEnabled`, `antigravityEnabled`, and `claudeCodeEnabled`.
- `settings-interval` sets `pollingIntervalSeconds`. The footer then reads `每 N 分鐘自動更新`.
- `settings-display` switches the cards between bars (`.quota-group` with progressbars) and gauges (`.quota-gauge`, `svg.gauge-svg`, `.gauge-pointer`).
- `settings-ontop` toggles `alwaysOnTop`, which is a native window flag.
- `settings-save` persists the settings and closes the panel.
- `settings-cancel` closes the panel without saving, using `取消`, `×`, or a click on the backdrop.
- `settings-persist` reapplies the saved values after a reload or relaunch.

## How to get to it (user POV)

- Click the gear `設定` (`[data-action=toggle-settings]`) in the title bar.
- In the panel, close without saving with `取消`, the `×` (`關閉設定`), or a click on the dimmed backdrop.

## Driving it with qm.mjs

Preconditions:

- Baseline launch (bar mode, 300 s) with the first refresh settled.

Steps (proven on 2026-12-04, run `2026-12-04T13-58-48-558Z`):

- **Before.** Run `$QM snapshot settings/01-before.txt` and `$QM screenshot settings/01-before.png`. The snapshot shows progressbars and no `svg "…"` gauge lines.
- **Open panel.** Run `$QM click '[data-action=toggle-settings]'`, then `$QM wait "!!document.querySelector('aside.settings-panel')" 5000`. The snapshot lists `input[...]` lines for every setting.
- **Edit draft.** Run `$QM click 'input[data-setting=displayMode][value=gauge]'` and `$QM type 'input[data-setting=pollingIntervalSeconds]' '600'`. Then run `$QM snapshot settings/02-draft.txt`. It shows `radio=checked value=gauge` and `number=600`, and the cards behind the panel are still bars.
- **Save.** Run `$QM click '[data-action=save-settings]'`, then `$QM wait "!document.querySelector('aside.settings-panel') && document.querySelectorAll('.quota-gauge').length>0 && document.querySelector('.footer-note').innerText.includes('每 10 分鐘')" 15000`. Capture `settings/03-saved.txt|png`. The cards now render gauges, for example `svg "Claude，5 小時 95.0%、7 天 66.0%"`.
- **Stored value.** Run `$QM proof settings settings.json`. `stored-settings.json` has `"displayMode": "gauge"` and `"pollingIntervalSeconds": 600`.
- **Persistence.** First wait for the post-save refresh to finish: `$QM wait "!document.querySelector('[data-action=refresh]').disabled && document.querySelectorAll('.provider-card.is-loading').length===0" 60000`. Then run `$QM eval 'location.reload()'` and `$QM wait "document.querySelectorAll('.quota-gauge').length>0 && !document.querySelector('[data-action=refresh]').disabled" 60000`. Reopen the gear and check that the gauge radio is checked and the interval reads `600`.
- **Cancel.** Open the panel, click `input[data-setting=codexEnabled]`, then click `.secondary-button[data-action=close-settings]`. Reopen the panel. `codexEnabled` is still checked, and `$QM proof settings-cancel settings.json` is unchanged.
- **Draft survives a refresh.** Open the panel, uncheck `codexEnabled`, and wait out a refresh, or set a 30 s interval first. The checkbox stays unchecked until you save or cancel.

## Gotchas

- **Reloading while a refresh is in flight leaves the page empty.** Saving settings triggers a refresh. If you reload before it finishes, the reloaded page's initial refresh is refused by the Rust overlap guard (`正在更新配額，請稍候`). The cards then stay at `等待更新` / `尚未同步` until the next poll, which can be 10 minutes away. Always wait for `[data-action=refresh]` to be enabled before reloading. This was seen on 2026-12-04. It is real app behavior and reachable by a user pressing F5, but it is not a harness defect.
- `type` replaces the field's value. The number input accepts out-of-range text. Normalization (clamping to 30–3600) happens on save, so assert the stored file, not the draft.
- `alwaysOnTop` changes a native flag that the DOM cannot see. Prove it with the stored file, plus a desktop screenshot if it matters.
- The settings panel covers the cards. Close it before you screenshot the cards' final state.
