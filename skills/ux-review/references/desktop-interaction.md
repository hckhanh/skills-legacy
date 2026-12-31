# Desktop interaction

Follow the project's setup, including any temporary CLI. Check `agent-desktop status` and consult the installed version's help for unfamiliar commands. On macOS, verify Accessibility and Screen Recording access. A sandbox without a console session can report misleading denials. Recheck in a permitted desktop session before requesting permission changes.

## Before each input

1. Use `list-windows` to match the process, focused window and bounds. Inspect an unannotated `screenshot --window-id ID`. Coordinates alone cannot identify a window.
2. For a pointer target, account for shadow margins and image scale, then add the window origin to get absolute screen points. Reacquire the target if focus or bounds change.
3. Use headed input such as `agent-desktop --headed mouse-click --xy X,Y` or `agent-desktop --headed press tab`. Check the reported mechanism. `physical_synthetic` indicates OS input. Treat `semantic_api` as assisted even with `--headed`.
4. Inspect a fresh frame for the visible result. With `delivered_unverified`, the action may already have succeeded. Never repeat it blindly.

## Interruptions and native dialogs

If another app takes focus, pause and let the user finish. Once focus returns, recheck the process, window and bounds and inspect a fresh frame. Resume from the observed state. If the effect remains uncertain, leave the step unverified. Distinguish external interruptions from app behavior.

Match a dialog to its window by ownership and visible content. Surface and window IDs can differ. The parent screenshot may omit the dialog. Inspect the dialog itself before acting. After dismissal, verify restored focus and the original task state.
