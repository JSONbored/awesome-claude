// The browser's version of a route file that only the Worker needs.
//
// TanStack Start leaves the `server` part of a route out of the browser's scripts, with the
// imports that only this part uses. It does not look behind createApiFileRoute(), and the API's
// files also export their handlers. So all of them came with the script that every page loads:
// the contracts, the parsers and the data behind 41 endpoints, a third of that script.

const API_ROUTE = /\bcreateApiFileRoute\(\s*("[^"]+"),?\s*\)/;

/** The code for the browser, or null where the file is no API route. */
export function browserRoute(code: string): string | null {
  const path = API_ROUTE.exec(code)?.[1];
  if (!path) return null;
  return `import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute(${path})({});
`;
}
