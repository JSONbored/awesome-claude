import { describe, expect, it } from "vitest";

import { isProbePath } from "@/lib/probe-path-lib";

// Scanner probes get the static not-found page instead of a not-found render on the Worker (Workers Free: 10 ms).
describe("isProbePath", () => {
  it("matches paths no route of the site can serve", () => {
    for (const path of [
      "/wp-login.php",
      "/xmlrpc.php",
      "/admin/config.php5",
      "/.env",
      "/.git/config",
      "/app/.htaccess",
      "/default.aspx",
      "/cgi-bin/test.cgi",
      "/backup.sql",
      "/debug.log",
    ]) {
      expect(isProbePath(path), path).toBe(true);
    }
  });

  it("leaves the site's own paths to their routes", () => {
    for (const path of [
      "/",
      "/mcp",
      "/entry/mcp/chamber",
      "/.well-known/mcp.json",
      "/.well-known/api-catalog",
      "/u/script.js",
      "/openapi.yaml",
      "/feeds/mcp.xml",
      "/og/p/0123456789abcdef.png",
      "/badge/mcp/chamber.svg",
      "/api/registry/entries/mcp/chamber/llms",
      "/llms-full.txt",
    ]) {
      expect(isProbePath(path), path).toBe(false);
    }
  });
});
