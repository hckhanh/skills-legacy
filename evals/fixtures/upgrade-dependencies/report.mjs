import { line } from "#rowkit";
import { unique } from "#tagset";

export function report(labels) {
  const cleaned = labels.map(label => label.trim()).filter(Boolean);
  return line(unique(cleaned)) + "\n";
}
