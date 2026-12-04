# Tray and hide

The `−` button hides the window to the Windows system tray, and so does the window's close request. The app keeps polling while hidden. The tray icon's menu offers 顯示, 更新, 最小化, and 退出. Hovering the icon shows a tooltip with each provider's remaining percentage, marked stale when the data is old and truncated to 127 UTF-16 units.

## Sub-features

- `tray-hide` hides the window with `−` (`[data-action=hide]`) while the process keeps running.
- `tray-show` brings the window back from the tray menu's 顯示.
- `tray-refresh` runs a refresh from the tray menu's 更新. The window receives `quotas-updated`.
- `tray-tooltip` shows the per-provider and per-window percentages on hover.
- `tray-quit` exits from the tray menu's 退出. This is the only real quit path.

## How to get to it (user POV)

- Click `最小化到系統匣` (`−`) in the title bar.
- Right-click or left-click the AI Quota Mini tray icon in the Windows notification area.

## Driving it with qm.mjs

Preconditions:

- Baseline launch with the first refresh settled.

Steps:

- **Hide.** Run `$QM click '[data-action=hide]'`, then `$QM wait "document.visibilityState==='hidden'" 5000`. Run `$QM doctor`. It still reports the pid alive and CDP reachable, which shows the process kept running.
- **Show, refresh, tooltip, quit.** These are not reachable over CDP. Drive them with desktop control (the computer-use tools: screenshot the notification area, click the icon, choose the menu item), or report them as **unverified by this harness**.
- **After hide.** Hidden windows cannot be screenshotted over CDP in a useful way. To restore the window for further steps without the tray, run `$QM cleanup` and relaunch.

## Gotchas

- `document.visibilityState` may stay `visible` on some WebView2 builds when the host window is hidden. If the wait times out, prove the hide with a desktop screenshot instead.
- `cleanup` kills the process tree. That is a different path from 退出 (`quit_app`), so it does not prove the quit path.
- Windows may tuck the icon into the overflow (`^`) area of the notification bar.
