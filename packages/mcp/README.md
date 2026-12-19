# HeyClaude MCP Server

<p align="center">
  <a href="https://heyclau.de">
    <img src="https://heyclau.de/heyclaude-wordmark.svg" alt="HeyClaude" width="300">
  </a>
</p>

<p align="center">
  <a href="https://heyclau.de">Website</a> •
  <a href="https://github.com/JSONbored/awesome-claude">GitHub</a> •
  <a href="https://www.npmjs.com/package/@heyclaude/mcp">npm</a> •
  <a href="https://heyclau.de/api/mcp">MCP endpoint</a> •
  <a href="https://github.com/JSONbored/awesome-claude/releases/tag/mcp-v0.19.0">Package release</a><!-- x-release-please-version -->
</p>

Read-only Model Context Protocol server for the HeyClaude registry.

It exposes the same public registry surface used by the website and Raycast:
search, entry details, platform compatibility, install guidance, generated
adapters, feed discovery, and safe submission-draft helpers. It does not create
GitHub issues, open pull requests, write local files, publish content, host
packages, or manage accounts.

No API key is required for the public endpoint. Abuse controls are handled with
strict request validation, a 64 KiB body limit, and a dedicated Cloudflare
`API_MCP_RATE_LIMIT` binding capped at 60 requests/minute/IP in production.

## Tools

- `registry.search` - search public registry entries by query, category, and
  platform.
- `registry.recommend` - answer "what should I use to do X" in one call: returns
  the best-match entries for a plain-language task, each with why it fits, a
  trust summary, safety/privacy notes, and an inline install block, plus a
  `topPick` and consolidated `installPlan`.
- `registry.info` - fetch package version, registry generation, tool list,
  public access policy, and rate-limit metadata.
- `registry.plan` - assemble a workflow toolbox for a stated goal, returning
  the entries that fit it with a consolidated install plan.
- `registry.list` - browse entries with bounded pagination and optional
  category, platform, tag, and query filters.
- `registry.updates` - list recently added or upstream-updated entries from
  generated registry metadata, optionally filtered with `since`.
- `entry.related` - find related entries based on category, tags,
  platforms, keywords, and source metadata.
- `entry.detail` - fetch an entry detail payload by category and slug.
  Defaults to a token-efficient body excerpt (reporting `bodyChars`,
  `bodyTruncated`, and any `omittedFields`); pass `bodyMode: "full"` for the
  complete content or `"none"` to drop the body. Omitted copyable fields are
  available via `entry.asset`.
- `entry.asset` - fetch the category-aware copy/install asset for an
  entry, such as full prompt text, config snippets, commands, scripts, or
  collection items. Pass `assetType` (e.g. `install_command`) to return only
  that asset and skip the large `full_content`/`script` payloads.
- `entry.compare` - compare 2-5 entries by fit, category, platform support,
  install complexity, and source metadata.
- `registry.stats` - fetch aggregate counts, freshness metadata, and real
  source-signal coverage without implying popularity when stats are absent.
- `install.setup` - fetch tested setup snippets for Codex, Claude Desktop,
  Cursor, Windsurf, and raw Streamable HTTP clients.
- `install.compatibility` - fetch skill platform compatibility metadata.
- `install.guidance` - fetch install commands, config, package, and platform
  guidance.
- `install.adapter` - fetch generated adapter content, currently Cursor
  rule adapters for skill packages.
- `install.plan` - return the exact files one entry needs for one client
  (Claude Code, Codex, Cursor, Windsurf or Gemini CLI), the secrets to supply
  and whether the client must be restarted. It writes nothing.
- `registry.feeds` - discover public JSON, RSS, Atom, and platform
  feeds.
- `submission.schema` - fetch category submission fields for PR-first
  intake.
- `submission.validate` - validate a content submission draft locally.
- `submission.duplicates` - check generated registry artifacts for likely
  duplicates before opening a submission.
- `submission.urls` - build prefilled HeyClaude submit and review URLs for human
  review.
- `submission.guidance` - fetch category-specific contribution
  guidance and required fields.
- `submission.prepare` - normalize and validate fields, then return a
  canonical PR draft plus prefilled submit URL.
- `submission.examples` - fetch category-specific example fields and
  templates for more complete submissions.
- `submission.review` - review schema errors, duplicate risk, and
  maintainer checklist items before a submission PR is opened.
- `submission.policy` - fetch the read-only submission, artifact, import,
  and maintainer-review policy.
- `entry.trust` - explain source, package, safety, privacy, and review
  metadata signals for one entry. This is a metadata review only and does not
  provide malware scanning, automatic safety guarantees, or installation approval.
- `entry.safety` - compare 1-5 entries for source, package, safety, and
  privacy metadata fit before install or recommendation. This is a metadata review
  only and does not provide malware scanning, automatic safety guarantees, or
  installation approval.
- `entry.coverage` - compare 2-5 entries side by side and rank them by how
  much trust metadata they disclose (source, package, safety, privacy, and review
  provenance). This measures disclosed-metadata completeness only; it is not a
  malware scan, a safety verdict, or installation approval, and a higher score
  does not mean an entry is safe.

## Resources and Prompts

The server also exposes read-only MCP resources:

- `heyclaude://registry/recent`
- `heyclaude://registry/trending`
- `heyclaude://jobs/active`
- `heyclaude://category/{category}`
- `heyclaude://entry/{category}/{slug}`

Workflow prompts are available for common client flows:

- `asset.find`
- `submission.prepare`
- `submission.review`
- `install.asset`

## Local Stdio

The published package defaults to the live HeyClaude MCP endpoint. In this
remote-bridge mode, draft-content helpers that accept private submission fields
(`submission.validate`, `submission.urls`, `submission.prepare`,
and `submission.review`) are intentionally not exposed or forwarded; use
local artifact mode for those helpers before entering private draft content.

```json
{
  "mcpServers": {
    "heyclaude": {
      "command": "npx",
      "args": ["-y", "@heyclaude/mcp"]
    }
  }
}
```

Use a custom endpoint when testing another deployment:

```json
{
  "mcpServers": {
    "heyclaude": {
      "command": "npx",
      "args": [
        "-y",
        "@heyclaude/mcp",
        "--url",
        "https://your-deployment.example/api/mcp"
      ]
    }
  }
}
```

Local artifact mode is explicit and intended for development:

```bash
pnpm --filter @heyclaude/mcp start:local
```

Set `HEYCLAUDE_DATA_DIR=/absolute/path/to/data`, or pass
`--local --data-dir /absolute/path/to/data`, to point at a generated data
directory.

Example local MCP client config:

```json
{
  "mcpServers": {
    "heyclaude": {
      "command": "pnpm",
      "args": ["--filter", "@heyclaude/mcp", "start:local"]
    }
  }
}
```

## Remote HTTP

The web app also exposes a Streamable HTTP endpoint:

- production: `https://heyclau.de/api/mcp`

Validate a deployed endpoint with the SDK-level contract check:

```bash
MCP_ENDPOINT_URL=https://heyclau.de/api/mcp pnpm validate:mcp-endpoint
```

This check connects with an MCP client, lists tools, calls representative
registry and submission-helper tools, verifies strict argument validation, and
checks the HTTP guards used by the remote route.

## Install Command

`heyclaude-mcp install` writes the files an entry needs for a coding agent. It
is a separate command from the MCP server and runs only when you call it.

```bash
npx -y @heyclaude/mcp install agents/api-builder-agent
npx -y @heyclaude/mcp install mcp/github-mcp-server --client cursor --write
```

Without `--write` it prints each file and its content and changes nothing.

| Option            | Effect                                                             |
| ----------------- | ------------------------------------------------------------------ |
| `--client <id>`   | `claude-code` (default), `codex`, `cursor`, `windsurf` or `gemini` |
| `--write`         | Write the files                                                    |
| `--global`        | Use the per-user location under your home directory                |
| `--dir <path>`    | Project directory; default is the current directory                |
| `--force`         | Replace a file or server entry that exists with different content  |
| `--allow-scripts` | Install hooks and statuslines without being asked first            |
| `--json`          | Print the result as JSON                                           |

What it writes, by category:

- Agents: `.claude/agents/<slug>.md`, or `.codex/agents/<slug>.toml`.
- Commands: `.claude/commands/<name>.md`.
- Rules: `.claude/rules/<slug>.md`, `.cursor/rules/<slug>.mdc`,
  `.devin/rules/<slug>.md`, or a block appended to `AGENTS.md` for Codex.
- MCP servers: merged into `.mcp.json`, `.cursor/mcp.json` or
  `.gemini/settings.json`, or appended to `.codex/config.toml`.

- Hooks (Claude Code): the script as an executable file under
  `.claude/hooks/`, and its registration added to `hooks` in
  `.claude/settings.json`.
- Statuslines (Claude Code): the script as an executable file under
  `.claude/statuslines/`, and `statusLine` set in `.claude/settings.json`.

Skills ship several files; the command points to the entry page for those. So
does it for a hook or statusline that is not one script plus its settings.

Safeguards:

- The plan comes from `https://heyclau.de/api/registry/entries/<category>/<slug>/install`.
  The command refuses any path outside the folders listed above.
- An existing file with different content, or a server already defined with
  different settings, is left alone unless you pass `--force`.
- An entry is written only when all of its files can be; a conflict never
  leaves it half installed.
- A hook or statusline is a script your coding agent runs on its own. With
  `--write` the command prints the script and asks before installing it; in a
  script or CI, where it cannot ask, it installs nothing unless you pass
  `--allow-scripts`.
- In `.claude/settings.json` the command only adds a hook or sets the status
  line. It never writes permissions, environment or any other key, and it
  never removes or reorders a hook that is already there.
- An MCP server config can start a local command when your agent loads it.
  Read the printed plan and the entry's safety notes before using `--write`,
  and replace placeholder credentials yourself.

### List and update

With `--write`, the command records what it installed in
`.heyclaude/installed.json` in the project (in your home directory with
`--global`): each entry, the client, the files it touched and a hash of what
it wrote. Commit the file if you want your team to see the same list.

```bash
npx -y @heyclaude/mcp list
npx -y @heyclaude/mcp update
npx -y @heyclaude/mcp update agents/api-builder-agent --write
```

- `list` prints the recorded entries and their files, and marks a file that
  was changed or removed since. It reads only the record and those files.
- `update` fetches the current plan of each recorded entry, or of the entries
  you name, and prints what would change. With `--write` it makes the changes.
- A file you have not edited since it was installed is replaced by the newer
  version. A file you changed is left alone unless you pass `--force`.
- A changed hook or statusline script is shown and confirmed again before it
  is written, as on install.
- The record is checked like a plan: an entry in it that names a file outside
  the folders listed above is reported and never read.

## Security Boundary

- Read-only registry artifacts only.
- Submission helpers generate URLs and validation reports only.
- No GitHub OAuth, tokens, issue creation, PR creation, or repo writes.
- The MCP server makes no local project-file writes or config mutations. The
  separate `install` and `update` commands write files only when run with
  `--write`.
- Remote endpoint requires JSON POST bodies, rejects payloads above 64 KiB, and
  uses the dedicated `API_MCP_RATE_LIMIT` Cloudflare binding at
  60 requests/minute/IP in production.
- Submission tools prepare review drafts only; the MCP server does not perform
  GitHub writes or publish submitted content.
- The npm stdio remote bridge does not forward local draft-helper calls that
  carry submission fields; run local artifact mode before entering private draft
  content.
- Maintainers review every entry. Free and paid tools are eligible on the same
  [editorial criteria](https://heyclau.de/submit#editorial-policy). Include a
  working example and disclose costs, permissions and data handling. Sponsorship
  has no effect on acceptance, ranking or trust badges.
- Community ZIP/MCPB artifacts are review/quarantine material only. Public
  HeyClaude-hosted downloads are maintainer-built package artifacts.

## npm Release Prep

MCP releases are package-scoped. Website/catalog changes do not create repo-wide
semver releases. The initial public package version is `0.1.0`, and GitHub
release tags use `mcp-vX.Y.Z`.

The npm package artifact is hosted on npmjs.com. GitHub Releases track the
matching package-scoped source tag and release notes, such as `mcp-v0.1.2`.

Do not publish until the web branch has shipped, the production endpoint has
been verified, and the package smoke test passes. The release checklist is:

```bash
MCP_ENDPOINT_REQUIRE_SAFETY_METADATA=1 pnpm validate:mcp-endpoint -- --url https://heyclau.de/api/mcp --strict-tools
pnpm --filter @heyclaude/mcp test
pnpm --filter @heyclaude/mcp pack --dry-run
MCP_PACKAGE_REQUIRE_SAFETY_METADATA=1 MCP_PACKAGE_REMOTE_SMOKE_URL=https://heyclau.de/api/mcp pnpm validate:mcp-package
```

Publishing should happen through the manual `Publish MCP Package` GitHub
workflow with npm trusted publishing/provenance enabled for `@heyclaude/mcp`.
