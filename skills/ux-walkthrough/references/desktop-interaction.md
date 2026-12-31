# Desktop interaction

Follow project setup, including any temporary CLI. Once per version and platform, consult `agent-desktop skills get desktop` and `agent-desktop skills get platform` for setup, input and recovery. Use local `--help` for missing guidance. Verify permissions with `agent-desktop status`. Recheck ambiguous sandbox denials in a permitted desktop session before requesting permission changes.

Keep discovery visual even when the guides prefer semantic actions. Use `--headed` only with explicit foreground authorization, never to recover from a headless refusal. Check the reported mechanism. `physical_synthetic` indicates OS input. Treat `semantic_api` as assisted.

- Before input, match the process, focused window and bounds to a fresh unannotated frame. Account for shadows, scale and window origin when targeting screen coordinates.
- Verify the visible outcome. Never blindly repeat uncertain input, including `delivered_unverified`. If interrupted, wait for focus to return, reacquire the window and resume from visible state. Report external interruptions separately and leave uncertain outcomes unverified.
- Match native dialogs by ownership and content. Surface and window IDs can differ. Inspect the dialog itself, then verify return focus and task state after dismissal.
