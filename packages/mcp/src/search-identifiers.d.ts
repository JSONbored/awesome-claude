export function registryIdentifier(value: unknown): string;
export function isIdentifierQuery(query: unknown): boolean;
export function isCommandQuery(query: unknown): boolean;
export function queryIdentifiers(query: unknown): string[];
export function namesEntry(
  asked: readonly string[],
  entry: {
    category?: string;
    slug?: string;
    identifiers?: string[];
    sharesRepo?: boolean;
    repoUrl?: string | null;
    documentationUrl?: string | null;
    docsUrl?: string | null;
  },
): 0 | 1 | 2;
