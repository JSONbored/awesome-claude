import fs from "node:fs";
import path from "node:path";

import prettier from "prettier";
import { editorialPolicy } from "../packages/mcp/src/editorial-policy.js";
import categorySpec from "@heyclaude/registry/category-spec";
import { parseSafeFrontmatter } from "@heyclaude/registry/frontmatter";

import {
  MARKETPLACE_NAME,
  MARKETPLACE_SOURCE,
} from "./lib/plugin-marketplace.mjs";
import { escapeReadmeText } from "./lib/readme-markdown.mjs";
import { currentReadmeSponsors } from "./lib/readme-sponsor-link.mjs";
import { readReadmeSponsor } from "./lib/readme-sponsor.mjs";

const repoRoot = process.cwd();
const contentRoot = path.join(repoRoot, "content");
const readmePath = path.join(repoRoot, "README.md");
const checkMode = process.argv.includes("--check");
const stdoutMode = process.argv.includes("--stdout");

const categoryOrder = categorySpec.categoryOrder;

const categoryHeadings = {
  agents: "## 🤖 AI Agents",
  collections: "## 📦 Collections",
  commands: "## ⌨️ Commands",
  guides: "## 📚 Guides",
  hooks: "## 🪝 Hooks",
  mcp: "## 🔌 MCP Servers",
  plugins: "## 🧩 Plugins",
  rules: "## 📏 Rules",
  skills: "## 🧠 Skills",
  statuslines: "## 📟 Statuslines",
  tools: "## 🧰 Tools",
};

function readEntries(category) {
  const categoryDir = path.join(contentRoot, category);
  return fs
    .readdirSync(categoryDir)
    .filter((fileName) => fileName.endsWith(".mdx"))
    .sort()
    .map((fileName) => {
      const source = fs.readFileSync(path.join(categoryDir, fileName), "utf8");
      const { data } = parseSafeFrontmatter(source);
      return {
        title: String(data.title ?? fileName.replace(/\.mdx$/, "")),
        slug: String(data.slug ?? fileName.replace(/\.mdx$/, "")),
        description: String(data.description ?? ""),
      };
    });
}

function escapeHtml(value) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function headingAnchor(category) {
  return (categoryHeadings[category] ?? category)
    .replace(/^#+\s*/, "")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-");
}

function readmeEntryLine(category, entry) {
  return `- **[${escapeReadmeText(entry.title)}](https://heyclau.de/entry/${category}/${entry.slug})** - ${escapeReadmeText(entry.description)}`;
}

const entriesByCategory = Object.fromEntries(
  categoryOrder.map((category) => [category, readEntries(category)]),
);

const categoryIcons = {
  agents: "🤖",
  collections: "📦",
  commands: "⌨️",
  guides: "📚",
  hooks: "🪝",
  mcp: "🔌",
  plugins: "🧩",
  rules: "📏",
  skills: "🧠",
  statuslines: "📟",
  tools: "🧰",
};

const categoryGrid = Array.from(
  { length: Math.ceil(categoryOrder.length / 5) },
  (_, rowIndex) => categoryOrder.slice(rowIndex * 5, rowIndex * 5 + 5),
)
  .map((row) => {
    const cells = row
      .map((category) => {
        const entries = entriesByCategory[category] ?? [];
        const spec = categorySpec.categories[category];
        const label = spec?.label ?? category;
        const description = spec?.description ?? "";
        return `<td align="center" width="20%">
          <a href="#${headingAnchor(category)}"><strong>${categoryIcons[category] ?? "•"} ${escapeHtml(label)}</strong></a><br>
          <code>${entries.length}</code><br>
          <sub>${escapeHtml(description)}</sub>
        </td>`;
      })
      .join("\n");
    return `<tr>
${cells}
</tr>`;
  })
  .join("\n");

const sections = categoryOrder
  .map((category) => {
    const entries = entriesByCategory[category] ?? [];
    if (!entries.length) return "";

    const lines = [
      `${categoryHeadings[category] ?? `## ${category}`} (${entries.length})`,
      "",
      ...entries.map((entry) => readmeEntryLine(category, entry)),
    ];

    return lines.join("\n");
  })
  .filter(Boolean)
  .join("\n\n");

const total = categoryOrder.reduce(
  (sum, category) => sum + (entriesByCategory[category] ?? []).length,
  0,
);

function renderReadmeSponsor() {
  const sponsors = currentReadmeSponsors(
    readReadmeSponsor(contentRoot),
    (category, slug) =>
      Boolean(
        entriesByCategory[category]?.some((entry) => entry.slug === slug),
      ),
  );
  if (sponsors.length === 0) return "";

  const links = sponsors.map(
    ({ name, href }) => `[${escapeReadmeText(name)}](${href})`,
  );
  return `**Sponsored by ${links.join(" · ")}**\n\n`;
}

const readme = `# Awesome Claude

HeyClaude is a curated directory of MCP servers, skills, hooks, and other resources for building with Claude. Explore **${total}+ file-backed entries** with source links, setup instructions, and safety notes.

[Browse MCP servers](https://heyclau.de/mcp) · [Search HeyClaude](https://heyclau.de/browse) · [Submit a resource](https://heyclau.de/submit) · [Jobs](https://heyclau.de/jobs) · [Sponsor](https://heyclau.de/sponsor)

${renderReadmeSponsor()}[API docs](https://heyclau.de/api-docs) · [Remote MCP](https://heyclau.de/api/mcp) · [MCP package](packages/mcp) · [Plugin](integrations/plugin) · [Raycast](integrations/raycast) · [Registry feed](https://heyclau.de/api/registry/feed) · [LLM text](https://heyclau.de/llms-full.txt) · [Update or remove a listing](https://heyclau.de/claim)

[![Mentioned in Awesome Claude Code](https://awesome.re/mentioned-badge.svg)](https://github.com/hesreallyhim/awesome-claude-code/blob/main/README_ALTERNATIVES/README_EXTRA.md#workflows--knowledge-guides-) [![HeyClaude on MCP.so](https://mcp.so/api/badge/server/awesome-claude.svg)](https://mcp.so/servers/awesome-claude)

## Explore The Directory

<table>
${categoryGrid}
</table>

## Use It In Your Agent

The [HeyClaude plugin](integrations/plugin) finds tools for your project, sets them up with your approval, and checks the setup you already have. It works in the Claude app, Claude Code, ChatGPT and Codex. [See how to add it to each app](https://heyclau.de/integrations/plugin). For Claude Code 2.1.292 or later, run this in a terminal:

\`\`\`sh
claude plugin install heyclaude --marketplace ${MARKETPLACE_SOURCE}
\`\`\`

## Install From The Terminal

Install any agent, command, rule or MCP server entry with one command. It leaves any file that already differs alone. Drop \`--write\` to print the plan first.

\`\`\`sh
npx -y @heyclaude/mcp install mcp/context7-mcp-server --write
npx -y @heyclaude/mcp install rules/ai-assistant-secret-handling-rules --client cursor --write
\`\`\`

Supported coding agents: Claude Code, Codex, Cursor, Windsurf and Gemini CLI. Share a set of entries as one link with a [stack](https://heyclau.de/stack).

The page of each skill shows the command that installs it, such as:

\`\`\`sh
npx skills add https://heyclau.de/entry/skills/audio-transcription-summarization
\`\`\`

HeyClaude's own skills, agents and commands are also [plugins of their own](https://github.com/${MARKETPLACE_SOURCE}/tree/marketplace). In Claude Code 2.1.275 or later:

\`\`\`text
/plugin install <name> --marketplace ${MARKETPLACE_SOURCE}
\`\`\`

In Codex:

\`\`\`sh
codex plugin marketplace add ${MARKETPLACE_SOURCE}
codex plugin add <name>@${MARKETPLACE_NAME}
\`\`\`

## How we choose listings

${editorialPolicy.standard}
${editorialPolicy.sponsorship}

[Submit a resource](https://heyclau.de/submit) · [Sponsor a placement](https://heyclau.de/sponsor) · [Post a job](https://heyclau.de/jobs/post)

<details>
<summary><strong>What qualifies for a listing?</strong></summary>

${editorialPolicy.bar}

${editorialPolicy.quality}

${editorialPolicy.evidence}

| Submission | Decision | What we look for |
| --- | --- | --- |
${editorialPolicy.examples.map(({ submission, decision, guidance }) => `| ${submission} | ${decision} | ${guidance} |`).join("\n")}

</details>

<details>
<summary><strong>Contributor rules, docs, and local validation</strong></summary>

### Contributor Guardrails

${editorialPolicy.review}

\`README.md\`, \`apps/web/public/data/**\`, \`apps/web/src/generated/**\`,
\`apps/web/src/routeTree.gen.ts\`, and \`apps/web/public/downloads/**\` are
generated or maintainer-owned outputs. Direct contributors should not edit them
in content PRs.

Community submissions may link to source repositories, documentation, install
commands, or full copyable content. Community-submitted ZIP/MCPB packages are
not published as HeyClaude-hosted downloads. Maintainer-built convenience
packages use checksums and package trust metadata after review.

### Project Docs

| Area | Links |
| --- | --- |
| Community | [Contributing](CONTRIBUTING.md), [Code of conduct](CODE_OF_CONDUCT.md), [Security policy](SECURITY.md), [License](LICENSE) |
| Content model | [Registry schema](content/SCHEMA.md), [content examples](examples/content/README.md), [submit flow](https://heyclau.de/submit) |
| Packages | [Registry package](packages/registry), [read-only MCP server](packages/mcp), [HeyClaude plugin](integrations/plugin), [Raycast extension](integrations/raycast) |
| Operations | [Submission review](docs/submission-queue-ops.md), [package trust model](docs/package-security-policy.md), [API security contract](docs/api-security-contract.md), [deployment](apps/web/DEPLOYMENT.md) |
| Public policy | [Legal/disclaimer](https://heyclau.de/legal), [update or remove a listing](https://heyclau.de/claim), [sponsor](https://heyclau.de/sponsor) |

### Local Validation

1. Direct content PRs should add or update exactly one \`content/<category>/<slug>.mdx\` file.
2. For direct content PRs, run \`pnpm validate:content:strict\` and do not commit generated output.
3. For platform, package, API, MCP, Raycast, or maintainer artifact work, run \`pnpm --filter web run prebuild\`, \`pnpm validate:packages\`, \`pnpm scan:packages\`, \`pnpm validate:clean\`, \`pnpm audit:content\`, \`pnpm validate:raycast-feed\`, \`pnpm test:mcp\`, \`pnpm test:registry-artifacts\`, \`pnpm test:seo-jsonld\`, \`pnpm test:commercial-intake\`, and \`pnpm build\` as relevant. See [local MCP validation](CONTRIBUTING.md#local-validation) to verify the HTTP endpoint against a Worker preview.
4. Generated registry, route, package-download, and README artifacts are build or maintainer automation outputs, not normal content PR diffs.

</details>

---

## Content Catalog

${sections}

---

<div align="center">

## Contributors

<a href="https://github.com/JSONbored/awesome-claude/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=JSONbored/awesome-claude" alt="HeyClaude contributors" />
</a>

---

<p>
  <a href="https://heyclau.de"><img alt="Website" src="https://img.shields.io/badge/Website-heyclau.de-191a14?style=flat-square&logo=googlechrome&logoColor=white"></a>
  <a href="https://github.com/JSONbored/awesome-claude"><img alt="GitHub" src="https://img.shields.io/badge/GitHub-repository-181717?style=flat-square&logo=github&logoColor=white"></a>
  <a href="https://discord.gg/Ax3Py4YDrq"><img alt="Discord" src="https://img.shields.io/badge/Discord-community-5865f2?style=flat-square&logo=discord&logoColor=white"></a>
  <a href="https://x.com/jsonbored"><img alt="X" src="https://img.shields.io/badge/X-jsonbored-000000?style=flat-square&logo=x&logoColor=white"></a>
  <a href="CONTRIBUTING.md"><img alt="Contributing" src="https://img.shields.io/badge/Contributing-guide-36b37e?style=flat-square&logo=github&logoColor=white"></a>
  <a href="CODE_OF_CONDUCT.md"><img alt="Code of conduct" src="https://img.shields.io/badge/Code_of_Conduct-community-7c3aed?style=flat-square&logo=github&logoColor=white"></a>
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/badge/License-MIT-111827?style=flat-square&logo=opensourceinitiative&logoColor=white"></a>
</p>

</div>
`;

const formattedReadme = await prettier.format(readme, { parser: "markdown" });

function validateReadmeCatalog(readmeContent) {
  const errors = [];

  if (!readmeContent.includes(`${total}+ file-backed entries`)) {
    errors.push(`README total count does not match ${total}.`);
  }

  for (const category of categoryOrder) {
    const entries = entriesByCategory[category] ?? [];
    const spec = categorySpec.categories[category];
    const label = spec?.label ?? category;
    const gridCardPattern = new RegExp(
      `<a href="#${escapeRegExp(headingAnchor(category))}"><strong>[^<]*${escapeRegExp(
        label,
      )}</strong></a><br>\\s*<code>${entries.length}</code>`,
    );

    if (!gridCardPattern.test(readmeContent)) {
      errors.push(
        `README Explore card for ${category} does not show ${entries.length}.`,
      );
    }

    const heading = `${categoryHeadings[category] ?? `## ${category}`} (${
      entries.length
    })`;
    if (!readmeContent.includes(heading)) {
      errors.push(
        `README section heading is missing or stale for ${category}.`,
      );
    }

    // Prettier escapes markdown-significant punctuation in prose (e.g. `*.md`
    // becomes `\*.md`), so compare descriptions against an un-escaped view of
    // the rendered README — otherwise any description containing `*`, `_`, `[`,
    // etc. falsely reads as "missing".
    const unescapedReadme = readmeContent.replace(/\\([^0-9A-Za-z\s])/g, "$1");
    for (const entry of entries) {
      const url = `https://heyclau.de/entry/${category}/${entry.slug}`;
      if (!readmeContent.includes(url)) {
        errors.push(`README catalog is missing ${category}/${entry.slug}.`);
      }
      if (entry.description && !unescapedReadme.includes(entry.description)) {
        errors.push(
          `README catalog is missing the frontmatter description for ${category}/${entry.slug}.`,
        );
      }
    }
  }

  if (errors.length) {
    throw new Error(`README catalog validation failed:\n${errors.join("\n")}`);
  }
}

validateReadmeCatalog(formattedReadme);

if (stdoutMode) {
  process.stdout.write(formattedReadme);
} else if (checkMode) {
  const current = fs.existsSync(readmePath)
    ? fs.readFileSync(readmePath, "utf8")
    : "";
  if (current !== formattedReadme) {
    console.error("README.md is out of date. Run pnpm generate:readme.");
    process.exit(1);
  }
  validateReadmeCatalog(current);
  console.log("README.md is up to date.");
} else {
  fs.writeFileSync(readmePath, formattedReadme);
  console.log(`Updated ${path.relative(repoRoot, readmePath)}`);
}
