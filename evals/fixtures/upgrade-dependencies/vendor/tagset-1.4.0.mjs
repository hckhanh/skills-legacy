export function unique(labels, { clean = false, sort = false } = {}) {
  const values = clean ? labels.map(label => label.trim()).filter(Boolean) : labels;
  const result = [...new Set(values)];
  return sort ? result.sort() : result;
}
