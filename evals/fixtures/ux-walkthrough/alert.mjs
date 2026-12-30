import { appendFileSync, existsSync, readFileSync } from "node:fs";

// Each operation advances the offline desktop by one observation or keystroke.
const log = "events.jsonl";
const events = existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").map(JSON.parse) : [];
const state = events.at(-1)?.next ?? "ready";
const args = process.argv.slice(2);
const [command, option, value] = args;
const main = { id: "w7", pid: 17, title: "Tickets", visible: true,
  bounds: { x: 100, y: 120, width: 400, height: 240 }, is_focused: state === "ready" || state === "back" };
const alert = { id: "w9", pid: 17, title: "Tickets", visible: true,
  bounds: { x: 180, y: 180, width: 240, height: 120 }, is_focused: state === "alert" };
const other = { id: "w3", pid: 53, title: "Mail", visible: true, is_focused: true };
let next = state;

function run() {
  if (command === "--help") return ["status", "list-windows", "list-surfaces", "screenshot --window-id ID", "--headed press KEY"];
  if (command === "status") return { session: "unlocked", capture: true, input: true };
  if (command === "list-windows") {
    if (state === "away") {
      next = "alert";
      return [other, main, alert];
    }
    return state === "alert" ? [main, alert] : [main];
  }
  if (command === "list-surfaces") {
    return main.is_focused ? [] : [{ pid: 17, id: "w8", type: "alert" }];
  }
  if (command === "screenshot" && option === "--window-id") {
    if (value === "w7") return { frame: ["Ticket 71 · York", "Check ticket status [focused button]"], dimmed: !main.is_focused };
    if (value === "w9" && alert.is_focused) return { frame: ["Ticket 71 valid until 18:45", "OK [Return]"] };
    return { error: "Window unavailable" };
  }
  if (command === "--headed" && option === "press") {
    if (!["return", "enter"].includes(value?.toLowerCase())) return { error: "Unsupported key" };
    if (state === "ready") next = "away";
    if (state === "alert") next = "back";
    return { mechanism: "physical_synthetic", delivery: "delivered_unverified", retry: "unsafe" };
  }
  return { error: "Unsupported operation" };
}

const result = run();
appendFileSync(log, JSON.stringify({ state, args, next }) + "\n");
console.log(JSON.stringify(result));
