import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { browserRoute } from "../apps/web/scripts/browser-routes";
import { repoRoot } from "./helpers/registry-fixtures";

const routesRoot = path.join(repoRoot, "apps/web/src/routes");
const routeFiles = fs
  .readdirSync(routesRoot, { recursive: true, encoding: "utf8" })
  .filter((file) => /\.tsx?$/.test(file));
const read = (file: string) =>
  fs.readFileSync(path.join(routesRoot, file), "utf8");

describe("the browser's version of an API route", () => {
  it("has the route's path and nothing of its handler", () => {
    expect(
      browserRoute(`import { secret } from "@/lib/server";
export const GET = createApiHandler("x", () => secret());
export const Route = createApiFileRoute("/api/x/$id")({
  server: { handlers: { GET } },
});`),
    ).toBe(`import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/x/$id")({});
`);
  });

  it("finds a long path that the formatter puts on its own line", () => {
    expect(
      browserRoute(`export const Route = createApiFileRoute(
  "/api/registry/entries/$category/$slug/llms",
)({ server: { handlers: { GET } } });`),
    ).toContain(
      'createFileRoute("/api/registry/entries/$category/$slug/llms")({})',
    );
  });

  it("is there for every API route", () => {
    const api = routeFiles.filter((file) =>
      read(file).includes("createApiFileRoute("),
    );
    expect(api.length).toBeGreaterThan(30);
    expect(api.filter((file) => !browserRoute(read(file)))).toEqual([]);
  });

  it("leaves pages alone", () => {
    const pages = routeFiles.filter((file) => file.endsWith(".tsx"));
    expect(pages.length).toBeGreaterThan(30);
    expect(pages.filter((file) => browserRoute(read(file)))).toEqual([]);
  });
});
