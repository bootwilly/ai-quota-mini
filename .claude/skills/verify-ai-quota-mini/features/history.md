# Usage trend history

Every successful, non-stale refresh appends one sample per provider, group, and window to `quota-history.json`. The data is kept for 30 days and capped at 100k points. The `用量趨勢` button replaces the cards with a trend panel of remaining-percentage line charts, with ranges of 24 小時, 7 天, and 30 天. In bar mode, each bar also carries an inline 7-day sparkline.

## Sub-features

- `history-open` toggles the trend panel from the title bar. The cards are hidden while the panel is open.
- `history-range` switches between the 24 h, 7 d, and 30 d ranges with `[data-action=history-24|history-168|history-720]`. The active button has `aria-pressed="true"`.
- `history-cards` renders one `.history-card` per provider, group, and window, with `svg[aria-label="<name>剩餘用量歷史"]` and a latest value.
- `history-empty` shows `.history-empty` when there are no samples, for example after `--empty-history`.
- `history-record` appends samples after a refresh. This is visible in the stored file.
- `history-sparkline` draws an inline trend under each bar in bar mode.

## How to get to it (user POV)

- Click `用量趨勢` (`▥`, `[data-action=toggle-history]`) in the title bar. Click it again to return to the cards.
- From mini mode, the same button expands the window first.

## Driving it with qm.mjs

Preconditions:

- Baseline launch with the first refresh settled. For `history-empty`, launch with `$QM launch --empty-history` and assert before the first refresh completes, or turn off all providers.

Steps:

- **Open.** Run `$QM click '[data-action=toggle-history]'`, then `$QM wait "!!document.querySelector('.history-panel')" 5000`. Capture `history/01-open.txt|png`. The snapshot shows `h2 剩餘用量趨勢`, three range buttons with `pressed=`, and `svg "…剩餘用量歷史"` lines.
- **Range.** Run `$QM click '[data-action=history-24]'`, then `$QM wait "document.querySelector('[data-action=history-24]').getAttribute('aria-pressed')==='true'" 3000`. Capture it. Repeat for `history-720`.
- **Record.** Close the panel, click `[data-action=refresh]`, and wait for it to settle. Then run `$QM proof history quota-history.json`. The stored file has samples with the new timestamp. Reopen the panel and check that the latest values match the cards.
- **Close.** Click `[data-action=toggle-history]` again. The `.provider-card` elements return.

## Gotchas

- `launch` keeps the user's real history unless you pass `--empty-history`. Never assert exact point counts against it. Assert on the samples you caused.
- Stale or failed refreshes are not recorded, by design.
- If the history file is corrupt, the app keeps the file and stops writing to it. An `quota-history-error` event then surfaces as a notice. `cleanup` restores the original file either way.
