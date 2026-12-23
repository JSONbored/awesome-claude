// What a page reads from the part of its address behind the question mark. Each page
// declares its settings with their defaults, and one line for each says what is allowed.
// A schema library did this before, for 27 KB in the script of every page.

type Read<T> = (value: unknown) => T | undefined;

/** Any text. The router reads `?q=365` as a number, which is the text that was typed. */
export const text =
  (max = Infinity): Read<string> =>
  (value) => {
    if (!["string", "number", "boolean"].includes(typeof value)) return undefined;
    const typed = String(value);
    return typed.length <= max ? typed : undefined;
  };

/** One of these words. */
export const oneOf =
  <const T extends string>(...allowed: T[]): Read<T> =>
  (value) =>
    allowed.find((word) => word === value);

/** On or off. The router reads `true` and `1` as they are meant. */
export const flag: Read<boolean> = (value) => ["true", "1"].includes(String(value));

/** Reads the settings. What is missing or not allowed becomes the default. */
export function searchParams<T extends object>(defaults: T, read: { [K in keyof T]: Read<T[K]> }) {
  return (search: Record<string, unknown>): T => {
    const settings = { ...defaults };
    for (const key in read) {
      if (search[key] !== undefined) settings[key] = read[key](search[key]) ?? defaults[key];
    }
    return settings;
  };
}
