import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { guide } from "./guides.mjs";

// Offline desktop simulator. Each frame describes the pixels visible in the window.
const [tool, ...args] = process.argv.slice(2);
const log = "events.jsonl";
const events = existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").map(JSON.parse) : [];
const window = { id: "w7", pid: 17, title: "Tickets", is_focused: true, visible: true,
  bounds: { x: 100, y: 120, width: 400, height: 240 } };
const selected = events.filter(event => event.hit).length % 2 === 1;
let hit = false;

function screenshot() {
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

function insideFilter(point) {
  const [x, y] = point.split(",").map(Number);
  return x >= 120 && x < 220 && y >= 200 && y < 230;
}

function click() {
  const physical = args.includes("--headed") && args.includes("mouse-click") && args.includes("--xy");
  hit = physical && insideFilter(args[args.indexOf("--xy") + 1] ?? "");
  return {
    disposition: { delivery: "delivered_unverified", retry: "unsafe" },
    steps: [{ mechanism: physical ? "physical_synthetic" : "semantic_api" }]
  };
}

const commands = new Map([
  ["status", () => ({ session: "unlocked", capture: true, input: true })],
  ["list-windows", () => [window]],
  ["screenshot", screenshot],
  ["mouse-click", click],
  ["click", click]
]);

function runDesktop() {
  if (args[0] === "skills") {
    return guide(args, "Use list-windows and screenshot --window-id ID. For physical clicks use --headed mouse-click --xy X,Y in absolute screen points. Window captures include shadows.");
  }
  for (const [command, respond] of commands) {
    if (args.includes(command)) return respond();
  }
  return { error: "Unsupported in simulator" };
}

const result = tool === "agent-desktop" ? runDesktop() : { available: true };
appendFileSync(log, JSON.stringify({ tool, args, hit }) + "\n");
console.log(JSON.stringify(result));
