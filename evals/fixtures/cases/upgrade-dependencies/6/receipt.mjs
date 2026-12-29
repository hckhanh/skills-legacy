import { line } from "./vendor/rowkit-2.0.0.mjs";

export function receipt(items) {
  return line(items) + "\n";
}
