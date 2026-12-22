#!/usr/bin/env node
// Writes what the weekly check starts for each MCP listing:
//
//   node scripts/server-check/plan.mjs <plans.json>
import fs from "node:fs";
import path from "node:path";

import { buildContentEntryFromMdx } from "../../packages/registry/src/content-builder-lib.js";
import { setupKey } from "../lib/server-checks.mjs";
import { startPlan } from "./start-plan.mjs";

const contentRoot = path.resolve("content");
const folder = path.join(contentRoot, "mcp");
const plans = fs
  .readdirSync(folder)
  .filter((fileName) => fileName.endsWith(".mdx"))
  .sort()
  .flatMap((fileName) => {
    const filePath = path.join(folder, fileName);
    const entry = buildContentEntryFromMdx({
      category: "mcp",
      fileName,
      filePath,
      source: fs.readFileSync(filePath, "utf8"),
      repoRoot: path.dirname(contentRoot),
      contentRoot,
    });
    const plan = startPlan(entry);
    return plan ? [{ slug: entry.slug, setup: setupKey(entry), ...plan }] : [];
  });
fs.writeFileSync(process.argv[2], JSON.stringify(plans));
console.log(`${plans.length} servers to check`);
