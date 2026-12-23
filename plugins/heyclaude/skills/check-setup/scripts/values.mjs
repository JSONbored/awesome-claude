// Reads values of settings that can be anything.

export const isTable = (value) =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);
export const entriesOf = (value) =>
  isTable(value) ? Object.entries(value) : [];
export const listOf = (value) => (Array.isArray(value) ? value : []);
export const textsIn = (value) =>
  listOf(value).filter((item) => typeof item === "string");
