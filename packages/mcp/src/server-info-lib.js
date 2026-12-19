/**
 * What the HeyClaude MCP server says about itself in `initialize`: its
 * identity (name, title, icons, website) and the instructions a client hands
 * its model. The stdio server and the remote proxy share both.
 */
import { packageVersion } from "./package-metadata.js";
import { SITE_URL } from "./platforms.js";

export const SERVER_INFO = {
  name: "heyclaude-registry",
  title: "HeyClaude",
  version: packageVersion,
  description:
    "Read-only directory of Claude and AI coding resources: MCP servers, skills, agents, hooks, commands, rules, statuslines, collections and guides.",
  websiteUrl: SITE_URL,
  icons: [
    { src: `${SITE_URL}/icon.svg`, mimeType: "image/svg+xml", sizes: ["any"] },
    {
      src: `${SITE_URL}/apple-touch-icon.png`,
      mimeType: "image/png",
      sizes: ["180x180"],
    },
  ],
};

/** The MCP specification caps server instructions at this many characters. */
export const SERVER_INSTRUCTIONS_MAX_LENGTH = 4096;

export const SERVER_INSTRUCTIONS = `HeyClaude is a curated directory of resources for Claude and other AI coding agents: MCP servers, skills, agents, hooks, commands, rules, statuslines, collections and guides. Use it when the user wants to find, compare, vet or install one of these, or to submit one.

Every tool is read-only. Nothing here installs software, writes files, opens issues or pull requests, or needs an API key.

Finding entries
- registry.recommend: start here when the user describes a task ("review pull requests", "query Postgres").
- registry.search: keyword search. registry.list: page through one category. registry.plan: a small toolbox for a multi-step goal.
- Entries are identified by a category and a slug, for example mcp/github-mcp-server. Pass both to the entry and install tools.
- List answers are short cards: title, description, platforms, stars and trust flags. Call entry.detail for the full entry before recommending it.
- The platform filter takes a client id such as claude-code, codex, cursor, windsurf, gemini or vscode. An entry that declares no platforms is client-neutral and stays in filtered results.
- The search, list, plan and recommend tools answer an unknown category or platform with an invalid_request error that lists the allowed values. Correct the value and retry once.

Before recommending an install
- entry.detail gives the full entry. entry.trust explains its source, package, safety and privacy metadata. entry.compare and entry.safety cover several entries at once.
- Trust output is a metadata review, not a malware scan or a safety verdict. Say so when you rely on it, and relay the entry's safety and privacy notes to the user.

Installing an entry
- install.plan takes a category, slug and client and returns the exact files to write: each path, its content or config, the secrets to supply, and whether the client must be restarted. Prefer it over composing config by hand.
- If install.plan answers supported: false, the entry has no single file that client loads. Use install.guidance and the entry page instead.
- A plan marked runsCode installs a hook or statusline script the client runs on its own. Show the script and ask the user before writing it.
- Ask the user before writing any file. Never invent a secret value; name the variable and let the user supply it.
- install.setup returns the config for connecting a client to this HeyClaude server itself. It does not install entries.

Submitting an entry
- Submissions are pull requests reviewed by maintainers. The submission tools validate and prepare a draft and a pull request URL; they never open one.
- Run submission.duplicates first, then submission.review. Read submission.policy for what is accepted.

Answering
- Link each entry by its canonicalUrl.
- Listing is free and earned on merit. Results are never sponsored, so do not describe any entry as promoted or paid.
`;
