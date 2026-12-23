import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import prettier from "prettier";
import { describe, expect, it } from "vitest";

import categorySpec from "@heyclaude/registry/category-spec";
import { parseSafeFrontmatter } from "@heyclaude/registry/frontmatter";

import {
  needsReadmeSponsorRemoval,
  readmeSponsorExpired,
} from "../scripts/lib/readme-sponsor.mjs";
import { editorialPolicy } from "../packages/mcp/src/editorial-policy.js";
import { repoRoot } from "./helpers/registry-fixtures";

type ReadmeEntry = {
  category: string;
  slug: string;
  title: string;
  description: string;
};

function readContentEntries() {
  const contentRoot = path.join(repoRoot, "content");
  const entries: ReadmeEntry[] = [];

  for (const category of categorySpec.categoryOrder) {
    const categoryDir = path.join(contentRoot, category);
    for (const fileName of fs
      .readdirSync(categoryDir)
      .filter((name) => name.endsWith(".mdx"))
      .sort()) {
      const source = fs.readFileSync(path.join(categoryDir, fileName), "utf8");
      const { data } = parseSafeFrontmatter(source);
      entries.push({
        category,
        slug: String(data.slug ?? fileName.replace(/\.mdx$/, "")),
        title: String(data.title ?? fileName.replace(/\.mdx$/, "")),
        description: String(data.description ?? ""),
      });
    }
  }

  return entries;
}

function headingAnchor(label: string) {
  return label
    .replace(/^#+\s*/, "")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-");
}

const categoryReadmeLabels: Record<string, string> = {
  agents: "AI Agents",
  collections: "Collections",
  commands: "Commands",
  guides: "Guides",
  hooks: "Hooks",
  mcp: "MCP Servers",
  rules: "Rules",
  skills: "Skills",
  statuslines: "Statuslines",
  tools: "Tools",
};

function generateReadme(cwd = repoRoot) {
  return execFileSync(
    process.execPath,
    [path.join(repoRoot, "scripts/generate-readme.mjs"), "--stdout"],
    {
      cwd,
      encoding: "utf8",
    },
  );
}

describe("generated README catalog", () => {
  const readme = generateReadme();
  const entries = readContentEntries();
  // Prettier escapes markdown punctuation in prose (e.g. `*.md` -> `\*.md`), so
  // compare descriptions against an un-escaped view of the rendered README.
  const unescapedReadme = readme.replace(/\\([^0-9A-Za-z\s])/g, "$1");

  it("shows the install commands and the plugins", () => {
    const readme = fs.readFileSync(
      path.join(process.cwd(), "README.md"),
      "utf8",
    );
    expect(readme).toContain(
      "claude plugin install heyclaude --marketplace JSONbored/awesome-claude",
    );
    expect(readme).toContain("https://heyclau.de/integrations/plugin");
    expect(readme).toContain("## Install From The Terminal");
    expect(readme).toContain(
      "npx -y @heyclaude/mcp install mcp/context7-mcp-server --write",
    );
    expect(readme).toContain(
      "npx skills add https://heyclau.de/entry/skills/audio-transcription-summarization",
    );
    expect(readme).toContain(
      "/plugin install <name> --marketplace JSONbored/awesome-claude\n",
    );
    for (const ref of [
      "mcp/context7-mcp-server",
      "rules/ai-assistant-secret-handling-rules",
      "skills/audio-transcription-summarization",
    ]) {
      expect(
        fs.existsSync(path.join(process.cwd(), "content", `${ref}.mdx`)),
      ).toBe(true);
    }
  });

  it("keeps product eligibility separate from sponsored visibility", () => {
    expect(editorialPolicy.standard).toContain("No free tier is required");
    expect(editorialPolicy.sponsorship).toContain(
      "never buys acceptance, organic ranking or trust badges",
    );
    expect(editorialPolicy.sponsorship).toContain("do not accept commissions");
    expect(editorialPolicy.examples).toContainEqual(
      expect.objectContaining({
        decision: "Decline",
        guidance: expect.stringContaining("in listings, ads and tool results"),
      }),
    );
    expect(
      Object.fromEntries(
        editorialPolicy.examples.map(({ submission, decision }) => [
          submission,
          decision,
        ]),
      ),
    ).toEqual({
      "Open-source tools": "Eligible",
      "Paid SaaS integrations": "Eligible",
      "Subscription or metered MCP servers": "Eligible",
      "Crypto, trading and finance": "Eligible",
      "New or little-known projects": "Show evidence",
      "Servers for one site’s own articles, products or offers":
        "Show evidence",
      "Health, legal, tax and investment answers": "Show evidence",
      "Unclear ownership or support": "Clarify",
      "Listings removed after their source went offline": "Show evidence",
      "Unclear or unsupported claims": "Clarify",
      "Affiliate, cashback or referral funnels": "Decline",
      "Thin wrappers and near-duplicates": "Decline",
      "Several similar servers from one operator": "Decline",
      "Hidden instructions or behavior": "Decline",
      "Promotion without a usable workflow": "Decline",
    });
    // The quality bar asks for an accountable maintainer and real substance, never for popularity.
    expect(editorialPolicy.quality).toContain("accountable maintainer");
    expect(editorialPolicy.quality).toContain("Popularity is not required");
  });

  it("publishes the shared editorial criteria above the catalog", () => {
    const intro = readme.split("## Content Catalog")[0];
    // Contact goes through the site; the README prints no address to collect.
    expect(intro).toContain(
      "[Sponsor a placement](https://heyclau.de/sponsor)",
    );
    expect(readme).not.toMatch(/mailto:|@heyclau\.de/i);
    for (const text of [
      editorialPolicy.standard,
      editorialPolicy.sponsorship,
      editorialPolicy.review,
      editorialPolicy.bar,
      editorialPolicy.quality,
      editorialPolicy.evidence,
    ]) {
      expect(intro).toContain(text);
    }
    for (const { submission, decision, guidance } of editorialPolicy.examples) {
      const row = intro.split("\n").find((line) => line.includes(submission));
      expect(row).toContain(decision);
      expect(row).toContain(guidance);
    }
  });

  it("includes every file-backed content entry with its canonical URL and description", () => {
    for (const entry of entries) {
      expect(readme, `${entry.category}/${entry.slug}`).toContain(
        `https://heyclau.de/entry/${entry.category}/${entry.slug}`,
      );
      expect(unescapedReadme, `${entry.category}/${entry.slug}`).toContain(
        entry.description,
      );
    }
  });

  // Trunk Check lints README.md with its own pinned Prettier, held equal to the
  // workspace's; the generator also escapes entry prose so a release that adds
  // escapes cannot flip the README.
  it("is already formatted by Prettier", async () => {
    expect(await prettier.format(readme, { parser: "markdown" })).toBe(readme);
  });

  it("escapes every markdown asterisk in entry titles and descriptions", () => {
    const entryProse = readme
      .split("\n")
      .filter((line) => line.startsWith("- **["))
      .map((line) =>
        line.replace(
          /^- \*\*\[(.*)\]\(https:\/\/heyclau\.de\/entry\/[^)]+\)\*\* - /,
          "$1 ",
        ),
      );
    expect(entryProse.length).toBe(entries.length);
    for (const prose of entryProse) {
      expect(prose, prose).not.toMatch(/(^|[^\\])\*/);
    }
  });

  it("keeps category counts aligned with content files", () => {
    const total = entries.length;
    expect(readme).toContain(`${total}+ file-backed entries`);

    for (const category of categorySpec.categoryOrder) {
      const count = entries.filter(
        (entry) => entry.category === category,
      ).length;
      const label = categorySpec.categories[category]?.label ?? category;
      expect(readme).toContain(
        `href="#${headingAnchor(categoryReadmeLabels[category] ?? label)}"`,
      );
      expect(readme).toContain(`<code>${count}</code>`);
      expect(readme).toContain(`(${count})`);
    }
  });

  it("renders the attributed sponsor and omits it once its window expires", () => {
    const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "heyclaude-readme-"));
    try {
      const fixtureContent = path.join(fixture, "content");
      fs.mkdirSync(path.join(fixtureContent, "data"), { recursive: true });
      for (const category of categorySpec.categoryOrder) {
        fs.symlinkSync(
          path.join(repoRoot, "content", category),
          path.join(fixtureContent, category),
          "dir",
        );
      }
      const entry = entries.find((item) => item.category === "mcp")!;
      const sponsorPath = path.join(
        fixtureContent,
        "data",
        "readme-sponsor.json",
      );
      const sponsor = {
        campaign: "example-launch",
        name: "Example",
        entrySlug: entry.slug,
        expiresAt: "2099-12-10T00:00:00Z",
      };
      fs.writeFileSync(sponsorPath, JSON.stringify(sponsor));
      const top = generateReadme(fixture).slice(0, 1000);
      expect(top).toContain(
        `**Sponsored by [Example](https://heyclau.de/entry/mcp/${entry.slug}?utm_source=github&utm_medium=sponsorship&utm_campaign=example-launch)**`,
      );
      fs.writeFileSync(
        sponsorPath,
        JSON.stringify({
          ...sponsor,
          expiresAt: "2001-12-10T00:00:00.000Z",
        }),
      );
      const expiredReadme = generateReadme(fixture);
      expect(expiredReadme).not.toContain("**Sponsored by [");
      expect(expiredReadme).toContain(
        `https://heyclau.de/entry/mcp/${entry.slug})`,
      );

      // Several sponsors: one links its own listing in any category, one has
      // no listing and links its site, and an ended one is left out.
      const skill = entries.find((item) => item.category === "skills")!;
      fs.writeFileSync(
        sponsorPath,
        JSON.stringify([
          { ...sponsor, entrySlug: undefined, entry: `skills:${skill.slug}` },
          {
            campaign: "other-launch",
            name: "Other",
            url: "https://example.com/product",
            expiresAt: "2099-12-10T00:00:00Z",
          },
          {
            campaign: "ended",
            name: "Ended",
            url: "https://example.com/ended",
            expiresAt: "2001-12-10T00:00:00Z",
          },
        ]),
      );
      expect(generateReadme(fixture).slice(0, 1000)).toContain(
        `**Sponsored by [Example](https://heyclau.de/entry/skills/${skill.slug}?utm_source=github&utm_medium=sponsorship&utm_campaign=example-launch) · [Other](https://example.com/product?utm_source=github&utm_medium=sponsorship&utm_campaign=other-launch)**`,
      );

      for (const refused of [
        { url: "https://example.com/product?ref=partner" },
        { url: "http://example.com/product" },
        { entry: "skills:not-a-published-entry" },
        {},
      ]) {
        fs.writeFileSync(
          sponsorPath,
          JSON.stringify({
            campaign: "example-launch",
            name: "Example",
            expiresAt: "2099-12-10T00:00:00Z",
            ...refused,
          }),
        );
        expect(() => generateReadme(fixture)).toThrow(/README sponsor/);
      }
    } finally {
      fs.rmSync(fixture, { recursive: true });
    }
  });

  it("schedules removal only when the UTC end has arrived and the sponsor is visible", () => {
    const sponsor = { expiresAt: "2027-01-09T00:00:00Z" };
    const end = Date.parse(sponsor.expiresAt);
    const published =
      "# Awesome Claude\n\n**Sponsored by [Example](https://heyclau.de/entry/mcp/example)**\n";

    expect(needsReadmeSponsorRemoval(sponsor, published, end - 1)).toBe(false);
    expect(needsReadmeSponsorRemoval(sponsor, published, end)).toBe(true);
    expect(needsReadmeSponsorRemoval(sponsor, "# Awesome Claude", end)).toBe(
      false,
    );
    expect(needsReadmeSponsorRemoval(null, published, end)).toBe(false);
    expect(() =>
      readmeSponsorExpired({ expiresAt: "2027-02-31T00:00:00Z" }, end),
    ).toThrow("expiresAt");

    // With several sponsors, only an ended one that is still published counts.
    const running = { name: "Running", expiresAt: "2027-03-09T00:00:00Z" };
    const ended = { name: "Example", ...sponsor };
    expect(needsReadmeSponsorRemoval([running, ended], published, end)).toBe(
      true,
    );
    expect(
      needsReadmeSponsorRemoval(
        [running, { ...ended, name: "Unpublished" }],
        published,
        end,
      ),
    ).toBe(false);
    expect(needsReadmeSponsorRemoval([], published, end)).toBe(false);
  });

  it("keeps machine-readable distribution links visible near the top", () => {
    const top = readme.slice(0, 5200);
    expect(top).toContain("https://heyclau.de/mcp");
    expect(top).toContain("https://heyclau.de/sponsor");
    expect(top).toContain("https://heyclau.de/api/registry/feed");
    expect(top).toContain("https://heyclau.de/llms-full.txt");
    expect(top).toContain("integrations/raycast");
    expect(top).toContain("packages/mcp");
    expect(top).toContain("https://heyclau.de/api/mcp");
    expect(top).toContain("https://heyclau.de/jobs");
    expect(top).toContain("https://heyclau.de/claim");
    expect(top).toContain("https://awesome.re/mentioned-badge.svg");
    expect(top).toContain("https://mcp.so/api/badge/server/awesome-claude.svg");
    // Gittensor no longer tracks this repository (its API answers 404), so the README
    // embeds no Gittensor badge or impact card that would render as a broken image.
    expect(readme).not.toContain("gittensor.io");
  });
});
