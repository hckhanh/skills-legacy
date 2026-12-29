import { line } from "#rowkit";

export function draft(labels) {
  const heading = "Draft — preview only";
  return heading + "\n" + line(labels);
}
