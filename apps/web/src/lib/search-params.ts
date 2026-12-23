// What a page reads from the part of its address behind the question mark. Each page
// declares its settings with their defaults, and one line for each says what is allowed.
// A schema library did this before, for 27 KB in the script of every page.
import type { SearchSchemaInput } from "@tanstack/react-router";

type Read<T> = (value: unknown) => T | undefined;

/** Any text. The router reads `?q=365` as a number, which is taken for the text again. */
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

/** On or off. The router reads `true` and `1` as what they are, unless they are in quotes. */
export const flag: Read<boolean> = (value) =>
  value === true || value === 1 || value === "true" || value === "1";

/**
 * Reads the settings. What is missing or not allowed becomes the default, so that a link to the
 * page names only what it changes. The router asks for the marker SearchSchemaInput to know that.
 */
export function searchParams<T extends object>(defaults: T, read: { [K in keyof T]: Read<T[K]> }) {
  return (search: Partial<T> & SearchSchemaInput): T => {
    const settings = { ...defaults };
    for (const key in read) {
      const given: unknown = search[key];
      if (given !== undefined) settings[key] = read[key](given) ?? defaults[key];
    }
    return settings;
  };
}
