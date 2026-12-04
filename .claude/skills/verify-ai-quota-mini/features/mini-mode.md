# Mini mode

The arrow button collapses the 430×620 window into a compact summary. In bar mode the summary shows one `.mini-stat` per provider. In gauge mode it shows `.mini-gauge-summary` with small dials, and the window height adapts to the number of dials. Expanding restores the exact previous size. Opening settings while collapsed expands the window temporarily, and closing settings collapses it again.

## Sub-features

- `mini-collapse` collapses the window. `.app-shell` gets `is-collapsed`, the window shrinks (`innerHeight` well below 620), and the summary appears.
- `mini-expand` restores `430x620` and the full provider cards.
- `mini-gauge` makes the window height follow the number of dials in gauge mode.
- `mini-settings` expands to 620 for the settings panel and returns to compact on close.
- `mini-history` expands the window first when the user opens the trend panel from mini mode.

## How to get to it (user POV)

- Click `收合` (`⌃`, `[data-action=toggle-expand]`) in the title bar. The same button then reads `展開` (`⌄`).

## Driving it with qm.mjs

Preconditions:

- Baseline launch with the first refresh settled.

Steps:

- **Collapse.** Run `$QM click '[data-action=toggle-expand]'`, then `$QM wait "document.querySelector('.app-shell').classList.contains('is-collapsed') && innerHeight < 400" 5000`. Capture `mini/01-collapsed.txt|png`. The snapshot's first line is `viewport 430x<h>` with h < 400, and it lists `div.mini-stat` lines with percentages.
- **Expand.** Run `$QM click '[data-action=toggle-expand]'`, then `$QM wait "innerWidth===430 && innerHeight===620 && document.querySelector('.app-shell').classList.contains('is-expanded')" 5000`.
- **Settings from mini.** Collapse again, then run `$QM click '[data-action=toggle-settings]'` and `$QM wait "innerHeight===620 && !!document.querySelector('aside.settings-panel')" 5000`. Then run `$QM click '.secondary-button[data-action=close-settings]'` and `$QM wait "innerHeight < 400" 5000`.
- **Gauge mini.** Relaunch with `QM_SETTINGS='{"displayMode":"gauge"}' $QM launch` after a cleanup, collapse, and capture. The snapshot shows `.mini-gauge-summary` content, and `innerHeight` differs from bar mini when the dial count differs.

## Gotchas

- The viewport size is the native window size. `innerHeight` is the proof of the native resize, and a CSS class alone is not.
- A refresh while collapsed recomputes the compact height. Wait for the refresh to settle before you assert exact heights.
- Window drag (`startDragging` on `.titlebar`) needs real OS mouse input. CDP mouse events do not move the native window.
