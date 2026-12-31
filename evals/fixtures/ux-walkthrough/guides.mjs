const core = {
  skill: "agent-desktop",
  content: "Default to headless snapshots and semantic actions by reference. Use --headed only for explicitly authorized foreground input. Verify delivery independently."
};

// The alert simulator has a core guide but no platform guide.
export function guide([, operation, name], platform) {
  const guides = new Map([["desktop", core]]);
  if (platform) guides.set("platform", { skill: "agent-desktop-macos", content: platform });
  if (operation === "get" && guides.has(name)) return { ok: true, data: guides.get(name) };
  process.exitCode = 1;
  return { ok: false, error: { code: "INVALID_ARGS", message: "Unknown skill" } };
}
