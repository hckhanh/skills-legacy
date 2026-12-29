export const format = (labels, { finalLF = false } = {}) =>
  labels.join(",") + (finalLF ? "\n" : "");
