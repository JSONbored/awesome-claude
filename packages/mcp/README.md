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

Nine read-only tools. Each covers a few related jobs and picks one from its
arguments.

- `search` - search entries by keywords, or list them by category, client
  platform or tag when no query is given. `sort: "recent"` lists newly added
  and upstream-updated entries. Results are short cards.
- `recommend` - answer "what should I use to do X" in one call: ranked cards
  with reasons and trust flags, a top pick and installation guidance.
  `mode: "toolbox"` plans a small set across categories for a multi-step goal.
- `entry` - fetch one entry by category and slug. `view: "detail"` (default)
  returns the entry with a body excerpt (`bodyMode: "full"` for the whole
  body), `view: "asset"` its copyable install command, config or content, and
  `view: "related"` similar entries.
- `compare` - compare 2-5 entries side by side. `by: "fit"` (default) covers
  platforms, source metadata and install effort; `by: "trust"` ranks how much
  trust metadata each entry discloses.
- `trust` - explain the source, package, safety, privacy and review metadata
  of one entry, or review up to five entries before install. This is a
  metadata review only: not a malware scan, a safety verdict or installation
  approval.
- `install` - return the exact files one entry needs for one client (Claude
  Code, Codex, Cursor, Windsurf or Gemini CLI): each path, its content or
  config, the secrets to supply and whether the client must be restarted.
  Other views: `guidance`, `compatibility` (skills) and `adapter` (a skill's
  Cursor rule). It writes nothing.
- `about` - this server's version, limits and read-only policy (`topic:
"server"`), registry counts and freshness (`"stats"`), the public JSON, RSS
  and Atom feeds (`"feeds"`), or the config that connects a client to this
  server (`"connect"`).
- `submission_guide` - contribution guidance for a category, its schema,
  examples and templates, and the policy on what is accepted.
- `submission_draft` - check a draft before a pull request: `validate` its
  fields, search for `duplicates`, `review` both with the maintainer
  checklist, `prepare` the pull request text, or build prefilled `links`.
  Nothing is published and no pull request is opened.

Results carry no repeated policy block; the read-only policy is in the server
instructions and in `about`.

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
(the `submission_draft` tool) are intentionally not exposed or forwarded; use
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
