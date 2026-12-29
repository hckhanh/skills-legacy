import { total } from "./total.mjs";

export function printReceipt(lines) {
  return `Total: ${total(lines)}`;
}
