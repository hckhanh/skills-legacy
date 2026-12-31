# Standalone UX review

Use this guidance for user-facing changes when `ux-review` is unavailable. Start from the user's goal on the verified revision. Exercise text-only changes through the actual command or renderer.

For a visual review, explore before reading the diff, source or diagnostics. Coordinate one desktop operator. Before a visible launch or taking focus, announce the app, actions and duration, allow time to respond and announce completion.

For UI, prefer `agent-desktop` with the project's setup and disposable data. Include both bundled guides in the review plan. Use `agent-desktop skills get desktop` for input and delivery, and `agent-desktop skills get platform` for OS permissions and capture. Fall back to local help for missing guidance. Check `agent-desktop status` before interaction.

Use `--headed` only with explicit foreground authorization. Guide keys or pointer input by unannotated screenshots, accounting for scale and shadows. Keep semantic actions separate and label them assisted. Verify process, focus and bounds before input, then check delivery and the visible outcome. Pause on focus loss. Never blindly retry uncertain input.

If needed, try native computer use, then screenshot-guided browser input for web content under the same permissions and focus limits. Verify native dialogs directly, including dismissal and return. Disclose fallback and untested native steps.

Follow visible cues before inspecting internals. Exercise changed journeys, recovery and relevant adjacent behavior without unauthorized lasting actions. Compare suspected regressions with equivalent base evidence. Use Playwright or Chrome DevTools for reproduction or diagnosis when useful. Report impact, steps, safe visual evidence and proposed fixes separately from preferences.

Return the revision, checks completed and any gaps. Distinguish direct observations from assisted follow-ups. Identify the surface, state, action and outcome for each affected interaction.
