/**
 * Pure registry presentation helpers.
 *
 * This module holds the deterministic layer used to format counts, preview
 * lines, copy payloads, distribution badges, and access summaries for registry
 * entries. Nothing here touches the filesystem or network — given the same
 * entry snapshot the output is byte-stable.
 *
 * The public package surface (`presentation.js` /
 * `@heyclaude/registry/presentation`) re-exports everything below so existing
 * imports stay unchanged.
 */
export function compactCount(value) {
  if (value >= 1000) {
    return `${(value / 1000).toFixed(value >= 10000 ? 0 : 1)}k`;
  }
  return String(value);
}

// `entry.githubUrl` is set unconditionally on every entry to a self-referential
// link to the entry's own .mdx inside this directory's repo (content-builder's
// buildGitHubUrl), so it never signals a real external source. Match
// quality-lib's buildSourceProvenance exclusion so a real repo counts but the
// always-present directory link does not.
function hasRealSourceUrl(entry) {
  return Boolean(
    entry.repoUrl ||
    (entry.githubUrl &&
      !String(entry.githubUrl).includes("github.com/JSONbored/awesome-claude")),
  );
}

export function parseAbbreviatedCount(value) {
  const text = String(value ?? "")
    .trim()
    .toLowerCase();
  if (!text) return null;

  const match = text.match(/^(\d+(?:\.\d+)?)([kmb])?$/);
  if (!match) return null;

  const [, numberText, suffix = ""] = match;
  const numeric = Number.parseFloat(numberText);
  if (!Number.isFinite(numeric)) return null;
  const multiplier =
    suffix === "b"
      ? 1_000_000_000
      : suffix === "m"
        ? 1_000_000
        : suffix === "k"
          ? 1_000
          : 1;
  return Math.round(numeric * multiplier);
}

export function firstUsefulLine(value) {
  if (!value) return "";

  const candidates = value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((line) => !line.startsWith("```"))
    .filter((line) => !line.startsWith("#"))
    .filter((line) => !line.startsWith("//"))
    .filter((line) => !line.startsWith("/*"))
    .filter((line) => !line.startsWith("*"))
    .filter((line) => !line.startsWith("<!--"))
    .filter((line) => line !== "{")
    .filter((line) => line !== "}")
    .filter((line) => line !== "[")
    .filter((line) => line !== "]");

  return candidates[0] ?? "";
}

export function extractConfigCommand(value) {
  const normalized = String(value || "").trim();
  if (!normalized) return "";

  const commandMatch =
    normalized.match(/"command"\s*:\s*"([^"]+)"/) ||
    normalized.match(/['"]command['"]\s*:\s*['"]([^'"]+)['"]/);

  if (commandMatch?.[1]) return commandMatch[1];

  return firstUsefulLine(normalized);
}

export function buildCollectionSequence(entry) {
  if (!Array.isArray(entry.items) || entry.items.length === 0) return "";
  return entry.items
    .slice(0, 3)
    .map((item) => `\`${item.slug}\``)
    .join(" -> ");
}

export function getPreviewLine(entry) {
  const firstCodeBlock = entry.codeBlocks?.[0]?.code?.split("\n")?.[0]?.trim();

  switch (entry.category) {
    case "agents":
    case "rules": {
      const line =
        firstUsefulLine(entry.body) ||
        firstUsefulLine(entry.copySnippet) ||
        firstUsefulLine(entry.usageSnippet);
      return (line || "Copy the full prompt and use it in Claude Code").slice(
        0,
        112,
      );
    }
    case "hooks": {
      const command = extractConfigCommand(entry.configSnippet);
      if (entry.installCommand) return entry.installCommand.slice(0, 112);
      if (command) return command.slice(0, 112);
      if (entry.trigger) return `Claude Code hook: ${entry.trigger}`;
      break;
    }
    case "statuslines": {
      const command = extractConfigCommand(
        entry.configSnippet || entry.copySnippet,
      );
      if (command) return command.slice(0, 112);
      if (entry.usageSnippet?.trim())
        return entry.usageSnippet.trim().slice(0, 112);
      break;
    }
    case "collections": {
      const sequence = buildCollectionSequence(entry);
      if (sequence) return `Start with ${sequence}`.slice(0, 112);
      if (entry.usageSnippet?.trim())
        return entry.usageSnippet.trim().slice(0, 112);
      break;
    }
    case "skills":
    case "mcp":
    case "commands": {
      if (entry.installCommand) return entry.installCommand.slice(0, 112);
      if (entry.commandSyntax) return entry.commandSyntax.slice(0, 112);
      const command = extractConfigCommand(entry.configSnippet);
      if (command) return command.slice(0, 112);
      break;
    }
    default:
      break;
  }

  if (entry.configSnippet) {
    const line = extractConfigCommand(entry.configSnippet);
    if (line) return line.slice(0, 112);
  }
  if (entry.scriptBody) {
    const line = firstUsefulLine(entry.scriptBody);
    if (line) return line.slice(0, 112);
  }
  if (entry.usageSnippet) {
    const line = firstUsefulLine(entry.usageSnippet) || entry.usageSnippet;
    return line.slice(0, 112);
  }
  if (entry.copySnippet) {
    const line = firstUsefulLine(entry.copySnippet);
    if (line) return line.slice(0, 112);
  }
  if (firstCodeBlock) return firstCodeBlock.slice(0, 112);
  if (entry.documentationUrl) return "See docs for setup";
  if (entry.downloadUrl) return "Download the package";
  if (entry.githubUrl) return "See GitHub for instructions";
  return "Open this entry on HeyClaude";
}

export function appendLabeledBlock(lines, label, value) {
  const normalized = String(value || "").trim();
  if (!normalized) return;
  if (lines.length) lines.push("");
  lines.push(`${label}:`);
  lines.push(normalized);
}

// Sections that document the listing for readers. They are not part of the
// prompt or rule someone saves into a project.
const EDITORIAL_SECTIONS = new Set([
  "duplicate check",
  "duplicate and history check",
  "editorial disclosure",
  "scope note",
  "source notes",
  "source review",
  "source scope",
  "source verification notes",
  "sources",
]);

// The same for a skill, whose scope note tells an agent when to use it.
const SKILL_LISTING_SECTIONS = new Set([
  ...[...EDITORIAL_SECTIONS].filter((key) => key !== "scope note"),
  "compatibility",
  "duplicate and source review",
]);

// Split a body at its `## ` headings, leaving fenced code alone.
function bodySections(body) {
  const sections = [{ key: "", lines: [], markdown: [] }];
  let fenced = false;
  for (const line of String(body || "").split("\n")) {
    if (line.trim().startsWith("```")) fenced = !fenced;
    if (!fenced && line.startsWith("## ")) {
      sections.push({
        key: line.slice(3).trim().toLowerCase(),
        lines: [line],
        markdown: [],
      });
      continue;
    }
    const current = sections.at(-1);
    current.lines.push(line);
    current.markdown.push(line);
  }
  return sections
    .map((section) => ({
      key: section.key,
      text: section.lines.join("\n").trim(),
      markdown: section.markdown.join("\n").trim(),
    }))
    .filter((section) => section.text);
}

function bodyWithout(body, sectionKeys) {
  return bodySections(body)
    .filter((section) => !sectionKeys.has(section.key))
    .map((section) => section.text)
    .join("\n\n")
    .trim();
}

/** An entry body without the sections that only describe the listing. */
export function reusableBody(body) {
  return bodyWithout(body, EDITORIAL_SECTIONS);
}

/** The system prompt an agent entry publishes. */
export function agentPrompt(entry) {
  const body = String(entry?.body || "").trim();
  const prompt = bodySections(body).find(
    (section) => section.key === "agent prompt",
  );
  return (prompt?.markdown || reusableBody(body)).trim();
}

// Some entries already publish the complete file in a fenced block, introduced
// by its `.claude/agents/` path. Other frontmatter examples are left alone.
function publishedSubagentFile(body) {
  const text = String(body || "");
  const fence =
    /^(`{3,})(?:markdown|md)?[ \t]*\n(---\n[\s\S]*?\n---\n[\s\S]*?)\n\1[ \t]*$/gm;
  for (const match of text.matchAll(fence)) {
    const frontmatter = match[2].split("\n---\n", 1)[0];
    const lead = text.slice(Math.max(0, match.index - 240), match.index);
    if (
      lead.includes(".claude/agents/") &&
      /^name:\s*\S/m.test(frontmatter) &&
      /^description:/m.test(frontmatter)
    )
      return match[2].trim();
  }
  return "";
}

/**
 * A subagent file Claude Code loads from `.claude/agents/<slug>.md`: required
 * `name` and `description` frontmatter, then the prompt.
 * https://code.claude.com/docs/en/sub-agents
 */
export function buildSubagentFile(entry) {
  const published = publishedSubagentFile(entry?.body);
  if (published) return published;
  const prompt = agentPrompt(entry);
  const name = String(entry?.slug || "").trim();
  if (!prompt || !name) return "";
  const description = String(entry.cardDescription || entry.description || "")
    .replace(/\s+/g, " ")
    .trim();
  return [
    "---",
    `name: ${name}`,
    `description: ${JSON.stringify(description || entry.title || name)}`,
    "---",
    "",
    prompt,
  ].join("\n");
}

/** The command that installs a skill from its page, which serves the files the skills CLI reads. */
export function skillPageInstallCommand(slug) {
  return `npx skills add https://heyclau.de/entry/skills/${slug}`;
}

/**
 * The SKILL.md of a skill entry whose page holds the instructions: required
 * `name` and `description` frontmatter, the author, the body, then the safety
 * and privacy notes, which its reader no longer has beside it.
 * https://agentskills.io/specification
 */
export function buildSkillFile(entry) {
  const name = String(entry?.slug || "").trim();
  const instructions = bodyWithout(entry?.body, SKILL_LISTING_SECTIONS);
  if (!name || !instructions) return "";
  // An agent picks a skill by its description, so say when to use it too. The
  // format allows 1024 characters; a cut must not leave half of an emoji.
  const description = [entry.description, entry.usageSnippet]
    .map((text) =>
      String(text || "")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter(Boolean)
    .join(" ")
    .slice(0, 1024)
    .replace(/[\uD800-\uDBFF]$/, "")
    .trim();
  const author = String(entry.author || "").trim();
  const notes = [entry.safetyNotes, entry.privacyNotes]
    .flatMap((list) => (Array.isArray(list) ? list : []))
    .map((note) => `- ${String(note).replace(/\s+/g, " ").trim()}`);
  return [
    "---",
    `name: ${name}`,
    `description: ${JSON.stringify(description || entry.title || name)}`,
    "metadata:",
    ...(author ? [`  author: ${JSON.stringify(author)}`] : []),
    `  source: https://heyclau.de/entry/skills/${name}`,
    "---",
    "",
    `# ${String(entry.title || name).trim()}`,
    "",
    instructions,
    "",
    ...(notes.length ? ["## Safety and Privacy", "", ...notes, ""] : []),
  ].join("\n");
}

// The name a custom command is invoked by: `/name` in its syntax, else the slug.
function commandName(entry) {
  const syntax = String(entry?.commandSyntax || "").trim();
  const match = syntax.match(/^\/([a-z0-9][a-z0-9:_-]*)/i);
  return (match?.[1] || String(entry?.slug || "")).trim();
}

// A command entry that publishes its own file names it by path, such as
// `.claude/commands/<name>.md`. Example files for other commands and usage
// examples are left alone.
function publishedCommandFile(entry) {
  const text = String(entry?.body || "");
  const names = new Set([commandName(entry), String(entry?.slug || "")]);
  names.delete("");
  const fence = /^(`{3,})(?:markdown|md)?[ \t]*\n([\s\S]*?)\n\1[ \t]*$/gm;
  for (const match of text.matchAll(fence)) {
    const block = match[2].trim();
    const lead = text.slice(Math.max(0, match.index - 240), match.index);
    const named = [...names].some(
      (name) =>
        lead.includes(`.claude/commands/${name}.md`) ||
        lead.includes(`.claude/skills/${name}/SKILL.md`),
    );
    const usageOnly = block
      .split("\n")
      .every((line) => !line.trim() || line.trim().startsWith("/"));
    if (named && block && !usageOnly) return block;
  }
  return "";
}

function commandFrontmatter(entry, name) {
  const syntax = String(entry?.commandSyntax || "").trim();
  const description = String(entry?.cardDescription || entry?.description || "")
    .replace(/\s+/g, " ")
    .trim();
  const hint =
    String(entry?.argumentHint || "").trim() ||
    (syntax.startsWith(`/${name}`) ? syntax.slice(name.length + 1).trim() : "");
  const tools = (Array.isArray(entry?.allowedTools) ? entry.allowedTools : [])
    .map((tool) => String(tool || "").trim())
    .filter(Boolean);
  return [
    "---",
    `description: ${JSON.stringify(description || entry?.title || name)}`,
    ...(hint ? [`argument-hint: ${JSON.stringify(hint)}`] : []),
    ...(tools.length
      ? [
          "allowed-tools:",
          ...tools.map((tool) => `  - ${JSON.stringify(tool)}`),
        ]
      : []),
    "---",
    "",
  ].join("\n");
}

/**
 * A custom command file Claude Code loads from `.claude/commands/<name>.md`:
 * `description` and `argument-hint` frontmatter, then the instructions. Entries
 * that document a built-in command or install through a plugin have no file.
 * https://code.claude.com/docs/en/skills
 */
export function buildCommandFile(entry) {
  const name = commandName(entry);
  if (!name) return "";
  const published = publishedCommandFile(entry);
  if (published) {
    return /^---\n[\s\S]*?^description:/m.test(published)
      ? published
      : `${commandFrontmatter(entry, name)}\n${published}`;
  }
  const syntax = String(entry?.commandSyntax || "").trim();
  const install = String(entry?.installCommand || "").trim();
  if (entry?.installable === false || !syntax.startsWith("/")) return "";
  if (install && !install.startsWith("/")) return "";
  const prompt = reusableBody(entry?.body);
  if (!prompt) return "";
  return `${commandFrontmatter(entry, name)}\n${prompt}`;
}

/** Where the copied command file is saved. */
export function commandFilePath(entry) {
  const name = commandName(entry);
  return name ? `.claude/commands/${name}.md` : "";
}

export function getCopyText(entry) {
  const body = String(entry.body || "").trim();

  if (entry.category === "agents") {
    return (
      buildSubagentFile(entry) ||
      agentPrompt(entry) ||
      entry.copySnippet ||
      entry.usageSnippet ||
      entry.description
    );
  }

  if (entry.category === "rules") {
    // A rule's copySnippet is the rule; its body is the page about the rule.
    // An entry without its own snippet inherits the whole body as one, so fall
    // back to the body without its editorial sections.
    const snippet = String(entry.copySnippet || "").trim();
    return (
      (snippet !== body && snippet) ||
      reusableBody(body) ||
      snippet ||
      entry.usageSnippet ||
      entry.description
    );
  }

  if (entry.category === "hooks") {
    const lines = [];
    appendLabeledBlock(lines, "Trigger", entry.trigger);
    appendLabeledBlock(lines, "Install", entry.installCommand);
    appendLabeledBlock(lines, "Claude config", entry.configSnippet);
    appendLabeledBlock(
      lines,
      "Hook script",
      entry.scriptBody || entry.copySnippet,
    );
    if (body) appendLabeledBlock(lines, "Reference", body);
    return lines.join("\n");
  }

  if (entry.category === "mcp") {
    const lines = [];
    appendLabeledBlock(
      lines,
      "Install",
      entry.installCommand || entry.commandSyntax,
    );
    appendLabeledBlock(lines, "Config", entry.configSnippet);
    appendLabeledBlock(
      lines,
      "Usage",
      entry.copySnippet || entry.usageSnippet || body,
    );
    return (
      lines.join("\n") || entry.documentationUrl || entry.repoUrl || entry.title
    );
  }

  if (entry.category === "skills" || entry.category === "statuslines") {
    const lines = [];
    appendLabeledBlock(lines, "Install", entry.installCommand);
    appendLabeledBlock(lines, "Claude config", entry.configSnippet);
    appendLabeledBlock(lines, "Usage", entry.usageSnippet);
    appendLabeledBlock(
      lines,
      "Asset",
      entry.scriptBody || entry.copySnippet || body,
    );
    return lines.join("\n");
  }

  if (entry.category === "commands") {
    const file = buildCommandFile(entry);
    if (file) return file;
    const lines = [];
    appendLabeledBlock(lines, "Command", entry.commandSyntax);
    appendLabeledBlock(lines, "Usage", entry.copySnippet || entry.usageSnippet);
    if (body) appendLabeledBlock(lines, "Reference", body);
    return lines.join("\n") || entry.description;
  }

  if (entry.category === "collections") {
    const lines = [];
    appendLabeledBlock(lines, "Quick start", entry.usageSnippet);
    if (Array.isArray(entry.items) && entry.items.length) {
      appendLabeledBlock(
        lines,
        "Included items",
        entry.items.map((item) => `${item.category}/${item.slug}`).join("\n"),
      );
    }
    if (body) appendLabeledBlock(lines, "Reference", body);
    return lines.join("\n") || entry.description;
  }

  if (entry.category === "guides") {
    return body || entry.copySnippet || entry.usageSnippet || entry.description;
  }

  if (entry.copySnippet) return entry.copySnippet;
  if (entry.installCommand) return entry.installCommand;
  if (entry.usageSnippet) return entry.usageSnippet;
  const firstCodeBlock = entry.codeBlocks?.[0]?.code?.trim();
  if (firstCodeBlock) return firstCodeBlock;
  if (body) return body;
  if (entry.documentationUrl) return entry.documentationUrl;
  if (entry.githubUrl) return entry.githubUrl;
  return `${entry.title}\nhttps://heyclau.de/entry/${entry.category}/${entry.slug}`;
}

export function getDistributionBadges(entry) {
  const badges = [
    {
      label: "Raycast",
      title: "Available in the HeyClaude Raycast feed",
    },
  ];

  if (entry.downloadUrl) {
    badges.push({
      label: entry.category === "skills" ? "ZIP" : "MCPB",
      title:
        entry.downloadTrust === "first-party"
          ? "First-party downloadable package"
          : "External downloadable package",
    });
  }

  if (!entry.downloadUrl && !entry.installCommand && !entry.configSnippet) {
    badges.push({
      label: "copy-only",
      title: "Use this entry by copying the asset text",
    });
  }

  if (entry.documentationUrl) {
    badges.push({
      label: "docs",
      title: "Documentation link available",
    });
  }

  if (hasRealSourceUrl(entry)) {
    badges.push({
      label: "source",
      title: "Source or repository link available",
    });
  }

  if (entry.brandDomain || entry.brandIconUrl) {
    badges.push({
      label: "brand",
      title: "Reviewed brand metadata or logo available",
    });
  }

  if (entry.trustSignals?.checksumPresent) {
    badges.push({
      label: "checksum",
      title: "Package checksum available",
    });
  }

  if (entry.trustSignals?.adapterGenerated) {
    badges.push({
      label: "adapter",
      title: "Generated platform adapter available",
    });
  }

  if (Array.isArray(entry.safetyNotes) && entry.safetyNotes.length) {
    badges.push({
      label: "safety notes",
      title: "Entry includes structured execution or permission safety notes",
    });
  }

  if (Array.isArray(entry.privacyNotes) && entry.privacyNotes.length) {
    badges.push({
      label: "privacy notes",
      title: "Entry includes structured data access or privacy notes",
    });
  }

  if (entry.reviewedBy || entry.claimStatus === "verified") {
    badges.push({
      label: entry.claimStatus === "verified" ? "claimed" : "reviewed",
      title:
        entry.claimStatus === "verified"
          ? "Maintainer claim verified"
          : "Imported or reviewed by a HeyClaude maintainer",
    });
  }

  return badges;
}

export function getEntryAccessSummary(entry) {
  const source = entry || {};
  const hasInstall = Boolean(source.installCommand || source.commandSyntax);
  const hasConfig = Boolean(source.configSnippet);
  const hasDownload = Boolean(source.downloadUrl);
  const hasDocs = Boolean(source.documentationUrl);
  const hasSource = hasRealSourceUrl(source);
  const hasSafetyNotes =
    Array.isArray(source.safetyNotes) && source.safetyNotes.length > 0;
  const hasPrivacyNotes =
    Array.isArray(source.privacyNotes) && source.privacyNotes.length > 0;
  const hasPrerequisites =
    Array.isArray(source.prerequisites) && source.prerequisites.length > 0;

  return {
    hasInstall,
    hasConfig,
    hasDownload,
    hasDocs,
    hasSource,
    hasSafetyNotes,
    hasPrivacyNotes,
    hasPrerequisites,
    copyOnly: !hasInstall && !hasConfig && !hasDownload,
  };
}
