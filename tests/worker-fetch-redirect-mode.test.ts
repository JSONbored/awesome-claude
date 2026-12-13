import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

// Cloudflare Workers throw on fetch(..., { redirect: "error" }) unless the
// fetch_redirect_error compatibility flag is set, which turned every analytics
// event into a 502. Site code runs in the Worker, so it must not use that mode
// while the flag is off.
const WEB_SRC = join(__dirname, "../apps/web/src");
const WRANGLER = join(__dirname, "../apps/web/wrangler.jsonc");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory())
      return name === "generated" ? [] : sourceFiles(path);
    return /\.(ts|tsx|js|mjs)$/.test(name) ? [path] : [];
  });
}

describe("Worker fetch redirect mode", () => {
  it("reads the site's source tree", () => {
    expect(
      sourceFiles(WEB_SRC).some((path) => path.endsWith("u.api.send.ts")),
    ).toBe(true);
  });

  it('uses no redirect: "error" unless wrangler enables fetch_redirect_error', () => {
    const flagged = readFileSync(WRANGLER, "utf8").includes(
      '"fetch_redirect_error"',
    );
    const offenders = sourceFiles(WEB_SRC).filter((path) =>
      /redirect:\s*["']error["']/.test(readFileSync(path, "utf8")),
    );
    expect(flagged ? [] : offenders).toEqual([]);
  });
});
