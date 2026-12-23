import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { filterRecentPulseEntries } from "../apps/web/src/lib/ecosystem-pulse-window";

const repoRoot = process.cwd();
const srcRoot = path.join(repoRoot, "apps/web/src");
const sourceExtensions = ["", ".tsx", ".ts", ".jsx", ".js", ".json"];

function isFile(filePath: string) {
  try {
    return statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function resolveImport(fromFile: string, specifier: string) {
  let base: string | undefined;
  if (specifier.startsWith("@/")) {
    base = path.join(srcRoot, specifier.slice(2));
  } else if (specifier.startsWith(".")) {
    base = path.resolve(path.dirname(fromFile), specifier);
  }
  if (!base) return undefined;

  for (const ext of sourceExtensions) {
    const candidate = `${base}${ext}`;
    if (isFile(candidate)) return candidate;
  }
  for (const ext of sourceExtensions.slice(1)) {
    const candidate = path.join(base, `index${ext}`);
    if (isFile(candidate)) return candidate;
  }
  return undefined;
}

/** `import { type A, type B }`: nothing of it is left in the browser's script. */
function importsOnlyTypes(names: string | undefined) {
  const list = /^{([^}]*)}$/.exec(names ?? "")?.[1];
  return Boolean(
    list
      ?.split(",")
      .map((name) => name.trim())
      .filter(Boolean)
      .every((name) => name.startsWith("type ")),
  );
}

function staticImportSpecifiers(filePath: string) {
  const source = readFileSync(filePath, "utf8");
  const specifiers: string[] = [];
  const normalized = source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");
  const importPattern =
    /^\s*import\s+(?!type\b)(?:([^"']*?)\s+from\s+)?["']([^"']+)["'];?/gm;
  const exportPattern =
    /^\s*export\s+(?!type\b)(?:\*|{[^}]*})\s+from\s+["']([^"']+)["'];?/gm;

  for (const [, names, specifier] of normalized.matchAll(importPattern)) {
    if (specifier && !importsOnlyTypes(names)) specifiers.push(specifier);
  }
  for (const match of normalized.matchAll(exportPattern)) {
    if (match[1]) specifiers.push(match[1]);
  }

  return specifiers;
}

function staticImportGraph(startFile: string) {
  const pending = [startFile];
  const visited = new Set<string>();

  while (pending.length > 0) {
    const filePath = pending.pop();
    if (!filePath || visited.has(filePath)) continue;
    visited.add(filePath);

    for (const specifier of staticImportSpecifiers(filePath)) {
      const resolved = resolveImport(filePath, specifier);
      if (resolved && resolved.startsWith(srcRoot)) pending.push(resolved);
    }
  }

  return [...visited].sort();
}

describe("home client bundle boundaries", () => {
  it("resolves index files instead of returning directories", () => {
    const tempRoot = mkdtempSync(path.join(tmpdir(), "home-bundle-"));
    try {
      const entryFile = path.join(tempRoot, "entry.ts");
      const moduleDir = path.join(tempRoot, "module");
      mkdirSync(moduleDir);
      writeFileSync(entryFile, 'import "./module";\n');
      writeFileSync(
        path.join(moduleDir, "index.ts"),
        "export const value = 1;\n",
      );

      expect(resolveImport(entryFile, "./module")).toBe(
        path.join(moduleDir, "index.ts"),
      );
    } finally {
      rmSync(tempRoot, { recursive: true, force: true });
    }
  });

  it("filters ecosystem pulse entries to the last 14 calendar days", () => {
    const entries = [
      { id: "today", date: "2026-06-18" },
      { id: "boundary", date: "2026-06-05" },
      { id: "stale", date: "2026-06-04" },
      { id: "future", date: "2026-06-19" },
      { id: "invalid", date: "not-a-date" },
    ];

    expect(
      filterRecentPulseEntries(entries, new Date("2026-06-18T23:30:00Z")).map(
        (entry) => entry.id,
      ),
    ).toEqual(["today", "boundary"]);
  });

  it("imports parts of the registry package, not the whole with its parsers", () => {
    const withParsers =
      /^@heyclaude\/registry(?:\/(?:frontmatter|content-builder))?$/;
    const files = readdirSync(srcRoot, { recursive: true, encoding: "utf8" })
      .filter((file) => /\.tsx?$/.test(file))
      .filter((file) =>
        staticImportSpecifiers(path.join(srcRoot, file)).some((specifier) =>
          withParsers.test(specifier),
        ),
      );
    // Only the Worker and the build use these two.
    expect(files.sort()).toEqual(["lib/content.server.ts", "lib/llms.ts"]);
  });

  it("keeps registry data out of the static home import graph", () => {
    const graph = staticImportGraph(path.join(srcRoot, "routes/index.tsx"));
    const dataModules = graph
      .map((filePath) =>
        path.relative(repoRoot, filePath).replaceAll(path.sep, "/"),
      )
      .filter(
        (filePath) =>
          filePath.startsWith("apps/web/src/data/") ||
          filePath.startsWith("apps/web/src/generated/"),
      );

    expect(dataModules).toEqual([]);
  });

  it("keeps the tray and the drawer of a comparison out of every page's script", () => {
    const graph = staticImportGraph(path.join(srcRoot, "routes/__root.tsx"));
    for (const part of ["comparison-tray", "compare-drawer"])
      expect(graph).not.toContain(path.join(srcRoot, `components/${part}.tsx`));
  });

  // The registry is over 5 MB. A route that imports it makes each of its visitors load
  // it. The others get their own part of it from their loader.
  it("keeps the registry out of the static import graph of all routes but these", () => {
    const routesRoot = path.join(srcRoot, "routes");
    const registry = path.join(srcRoot, "data/entries.ts");
    const routes = readdirSync(routesRoot).filter((file) =>
      file.endsWith(".tsx"),
    );
    // The pages of the data reports are imported dynamically by their routes.
    const reports = path.join(srcRoot, "components/registry-report-pages");
    for (const report of readdirSync(reports))
      expect(staticImportGraph(path.join(reports, report))).not.toContain(
        registry,
      );

    expect(
      routes.filter((route) =>
        staticImportGraph(path.join(routesRoot, route)).includes(registry),
      ),
    ).toEqual([
      // A browser gets smaller cards in its place, see vite.config.ts.
      "browse.tsx",
      "validators.index.tsx",
    ]);
  });
});
