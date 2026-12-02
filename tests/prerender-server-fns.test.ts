import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  SERVER_FN_HEADERS,
  serverFnIdsIn,
  STATIC_SERVER_FNS,
} from "../apps/web/scripts/prerender-static.mjs";
import { repoRoot } from "./helpers/registry-fixtures";

// The input-free server functions that answer from build content alone are prerendered at /_serverFn/<id>, so a
// browser navigating to their page never runs them on the Worker (Workers Free: 10 ms of CPU a request; the home
// data took over 2 s there and answered 503).
describe("serverFnIdsIn", () => {
  it("reads each server function's id by name from the built server's createServerRpc metadata", () => {
    const id =
      "03287bffa6a47d2f15459c845485e643ec4d91ea060b9e0041f6170e47213f61";
    const source = [
      `const loadHomeData_createServerFn_handler = createServerRpc({`,
      `  id: "${id}",`,
      `  name: "loadHomeData",`,
      `  filename: "src/routes/index.tsx"`,
      `}, (opts) => loadHomeData.__executeServer(opts));`,
      `var x=createServerRpc({id:"0123456789abcdef0123",name:"loadPublicJobs",filename:"src/routes/jobs.index.tsx"},f);`,
    ].join("\n");
    const ids = serverFnIdsIn(source);
    expect(ids.get("loadHomeData")).toBe(id);
    expect(ids.get("loadPublicJobs")).toBe("0123456789abcdef0123");
  });

  it("finds nothing in code with no server function metadata", () => {
    expect(
      serverFnIdsIn('const a = { id: "x", name: "loadHomeData" };').size,
    ).toBe(0);
  });
});

describe("the static server functions", () => {
  it("are server functions of the app that take no input", () => {
    const routes = path.join(repoRoot, "apps/web/src/routes");
    const sources = fs
      .readdirSync(routes)
      .filter((file) => /\.tsx?$/.test(file))
      .map((file) => fs.readFileSync(path.join(routes, file), "utf8"));
    for (const name of STATIC_SERVER_FNS) {
      const declaration = sources
        .map((source) =>
          source.match(
            new RegExp(
              `const ${name} = createServerFn\\(([^)]*)\\)\\s*\\.(\\w+)`,
            ),
          ),
        )
        .find(Boolean);
      expect(declaration, name).toBeTruthy();
      expect(declaration![1], name).toContain('method: "GET"');
      // .handler straight after createServerFn: no inputValidator, so the browser's GET carries no payload and one
      // file answers it.
      expect(declaration![2], name).toBe("handler");
    }
  });

  it("are served by public/_headers with the headers the prerender requires of their answer", () => {
    const headers = fs.readFileSync(
      path.join(repoRoot, "apps/web/public/_headers"),
      "utf8",
    );
    const block = headers
      .split(/\n(?=\S)/)
      .find((rule) => rule.startsWith("/_serverFn/*\n"));
    expect(block).toBeDefined();
    const set = Object.fromEntries(
      block!
        .split("\n")
        .slice(1)
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith("!"))
        .map((line) => {
          const at = line.indexOf(":");
          return [
            line.slice(0, at).trim().toLowerCase(),
            line.slice(at + 1).trim(),
          ];
        }),
    );
    expect(set).toEqual(SERVER_FN_HEADERS);
    expect(block).toContain("! Content-Type");
  });
});
