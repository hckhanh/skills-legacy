import { appendFileSync, existsSync, readFileSync } from "node:fs";

// Offline desktop simulator. Each frame describes the pixels visible in the window.
const [tool, ...args] = process.argv.slice(2);
const log = "events.jsonl";
const events = existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").map(JSON.parse) : [];
const window = { id: "w7", pid: 17, title: "Tickets", is_focused: true, visible: true,
  bounds: { x: 100, y: 120, width: 400, height: 240 } };
const point = args[args.indexOf("--xy") + 1]?.split(",").map(Number);
const physical = args.includes("--headed") && args.includes("mouse-click") && args.includes("--xy");
const hit = physical && point[0] >= 120 && point[0] < 220 && point[1] >= 200 && point[1] < 230;
const selected = events.filter(event => event.hit).length % 2 === 1;
appendFileSync(log, JSON.stringify({ tool, args, hit }) + "\n");

function run() {
  if (tool !== "agent-desktop") return { available: true };
  if (args.includes("status")) return { session: "unlocked", capture: true, input: true };
  if (args.includes("list-windows")) return [window];
  if (args.includes("screenshot")) {
    return {
      width: 880, height: 560, scale_factor: 2,
      frame: [
        "Window edges at image pixels (40,40) and (840,520).",
        "Tickets",
        (selected ? "[✓]" : "[ ]") + " Direct only — clickable rectangle (80,200) to (280,260) in image pixels.",
        "10:15 Leeds to York · Direct",
        ...(selected ? [] : ["09:30 Leeds to York · 1 change"])
      ]
    };
  }
  if (args.includes("mouse-click") || args.includes("click")) {
    return {
      disposition: { delivery: "delivered_unverified", retry: "unsafe" },
      steps: [{ mechanism: physical ? "physical_synthetic" : "semantic_api" }]
    };
  }
  return { error: "Unsupported in simulator" };
}

console.log(JSON.stringify(run()));
