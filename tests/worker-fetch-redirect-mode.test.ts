import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

// Cloudflare Workers throw on fetch(..., { redirect: "error" }) unless the
// fetch_redirect_error compatibility flag is set, which turned every analytics
// event into a 502. Site code runs in the Worker, so it must not use that mode
// while the flag is off.
const WEB_SRC = join(__dirname, "../apps/web/src");
// The hosted MCP endpoint runs the @heyclaude/mcp registry code inside the same
// Worker, so it is held to the same rule. install.js and remote-proxy-lib.js are
// the Node-only stdio CLI and proxy, which never load in the Worker.
const MCP_SRC = join(__dirname, "../packages/mcp/src");
const NODE_ONLY_MCP_FILES = new Set(["install.js", "remote-proxy-lib.js"]);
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
  it("reads the site's and the MCP package's source trees", () => {
    expect(
      sourceFiles(WEB_SRC).some((path) => path.endsWith("u.api.send.ts")),
    ).toBe(true);
    expect(
      sourceFiles(MCP_SRC).some((path) =>
        path.endsWith("registry-fetch-lib.js"),
      ),
    ).toBe(true);
  });

  it('uses no redirect: "error" unless wrangler enables fetch_redirect_error', () => {
    const flagged = readFileSync(WRANGLER, "utf8").includes(
      '"fetch_redirect_error"',
    );
    const workerFiles = [
      ...sourceFiles(WEB_SRC),
      ...sourceFiles(MCP_SRC).filter(
        (path) => !NODE_ONLY_MCP_FILES.has(path.split(/[\\/]/).pop() ?? ""),
      ),
    ];
    const offenders = workerFiles.filter((path) =>
      /redirect:\s*["']error["']/.test(readFileSync(path, "utf8")),
    );
    expect(flagged ? [] : offenders).toEqual([]);
  });
});
