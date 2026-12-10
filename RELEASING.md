# Releasing

How HeyClaude ships. The website/Worker and registry data are continuous. The
only human step in the MCP release path is merging one Release PR — everything
else is automated.

## Automatic — no action needed

| Surface                      | Trigger        | Mechanism                                    |
| ---------------------------- | -------------- | -------------------------------------------- |
| Worker code + bundled assets | push to `main` | `web-deploy.yml` deploys to `heyclaude-prod` |
| Generated catalog / README   | push to `main` | `readme-refresh-pr.yml` (opens a PR)         |
| Search/discovery pings       | push to `main` | `indexnow-on-publish.yml`                    |

## Versioned package + registry listings — one merge, fully automated

The full MCP release chain is driven by **release-please**:

1. Conventional-commit merges to `main` that touch `packages/mcp/**` accumulate
   into a **Release PR** that bumps the SemVer in `packages/mcp/package.json`,
   `server.json` (`version` + `packages[0].version`), and regenerates
   `packages/mcp/CHANGELOG.md`.
2. **Merge the Release PR.** That's the only human step.
3. release-please creates the `mcp-v<semver>` tag + GitHub Release, then
   dispatches **`publish-mcp-npm.yml`** (`released_by_release_please=true`).
4. `publish-mcp-npm.yml` validates, builds, and publishes `@heyclaude/mcp` to npm
   via **OIDC trusted publishing + provenance** — no `NPM_TOKEN` needed.
5. After a successful npm publish, **`publish-mcp-registry.yml`** publishes
   `server.json` to the official MCP Registry using GitHub OIDC.

A bare manual dispatch of **Publish MCP Package** (`publish-mcp-npm.yml`) is the
override path for out-of-band releases. It creates the tag and release, then
dispatches the MCP Registry publish.

> One-time GitHub setting: **Settings → Actions → General → Allow GitHub Actions
> to create and approve pull requests** must be enabled so release-please can
> open the Release PR with the default `GITHUB_TOKEN`.

The daily **MCP Release Watch** (`mcp-release-watch.yml`) still files a reminder
issue when a release looks due — it is now a secondary signal; release-please is
the primary driver.

## Raycast Store

Publish extension updates through a pull request in `raycast/extensions`.
After it merges, confirm that the
[Store API](https://www.raycast.com/api/v1/extensions/jsonbored/heyclaude)
reports the merge commit as active and listed. Then push an annotated
`raycast-store-<upstream-pr-number>` tag on the matching source commit in
this repository. Include the upstream merge SHA in the annotation.

The daily **Raycast Upstream Update Watch** compares later commits against
the latest reachable Store marker. This gives Store updates their own marker
when the extension package version stays the same. Older `raycast-v*` tags
provide the baseline until the first Store marker is published.

## MCP discovery

For a `server.json` metadata change outside a versioned release, run
**Publish MCP Registry** (`publish-mcp-registry.yml`) in GitHub Actions. The
`io.github.JSONbored` namespace authenticates through GitHub OIDC.

The direct MCP URL is [heyclau.de/api/mcp](https://heyclau.de/api/mcp).
The discovery pointer at `/.well-known/mcp.json` and the card at
`/.well-known/mcp/server-card.json` update with each Worker deployment.
The [MCP.so listing](https://mcp.so/servers/awesome-claude) describes the direct
HTTP connection and the npm package.

Smithery retired its proxy, publishing API, and API keys on October 31, 2026.
Use the direct HeyClaude URL in clients previously configured with the
Smithery relay. [Smithery transition notice](https://smithery.ai/future)
