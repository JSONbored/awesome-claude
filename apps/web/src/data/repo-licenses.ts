/**
 * Licenses of source repositories that GitHub reports as custom or missing,
 * read from each repository's own license file, README or package file on
 * 2026-12-21. Keys are lowercase `owner/repo`. A repository that states no
 * license anywhere has no entry. A license GitHub names itself always wins.
 */
export const REPO_LICENSES: Record<string, string> = {
  "activepieces/activepieces": "MIT, except its ee/ directories",
  "agenta-ai/agenta": "MIT, except its ee/ and web/website/ directories",
  "airbytehq/airbyte": "Elastic-2.0",
  "alainsvrd/borealhost-mcp": "proprietary, all rights reserved",
  "anthropics/claude-code":
    "all rights reserved, use under Anthropic's Commercial Terms of Service",
  "anthropics/skills": "each skill has its own license file, many are Apache-2.0",
  "archestra-ai/archestra": "AGPL-3.0, with parts under the Archestra Enterprise License",
  "arize-ai/phoenix": "Elastic-2.0",
  "beehiveinnovations/pal-mcp-server": "Apache-2.0",
  "berriai/litellm": "MIT, except its enterprise directory",
  "browserless/browserless": "SSPL-1.0 or a commercial license",
  "charmbracelet/crush": "FSL-1.1-MIT",
  "circleci-public/mcp-server-circleci": "Apache-2.0",
  "codacy/codacy-mcp-server": "Apache-2.0",
  "daytonaio/daytona": "AGPL-3.0 for its last public version, v0.190.0",
  "demand-discovery-ai/mcp": "proprietary, no license granted",
  "elastic/kibana":
    "AGPL-3.0, SSPL-1.0 or Elastic-2.0, with some x-pack code only under Elastic-2.0",
  "fizzious1/tvwizard-mcp": "MIT for its documentation, Apache-2.0 for the app it distributes",
  "formulahendry/mcp-server-mcp-registry": "MIT",
  "frumu-ai/tandem": "MIT or Apache-2.0 for some parts, BUSL-1.1 for the engine",
  "full-vibe/calendarmcp-public":
    "MIT for its documentation and examples, the hosted service is not open source",
  "get-convex/convex-backend": "FSL-1.1-ALv2",
  "git/git": "GPL-2.0",
  "inference-sh/grid": "BUSL-1.1",
  "influxdata/influxdb3_mcp_server": "Apache-2.0 or MIT",
  "inngest/inngest": "SSPL-1.0, which later becomes Apache-2.0",
  "jamubc/gemini-mcp-tool": "MIT text limited to non-commercial use",
  "jgravelle/jcodemunch-mcp":
    "free for non-commercial use, a paid license is required for commercial use",
  "langfuse/langfuse": "MIT, except its ee/ directories",
  "langgenius/dify": "Apache-2.0 with added limits on multi-tenant use and branding",
  "lobehub/lobehub": "LobeHub Community License: Apache-2.0 with limits on derivative works",
  "mastra-ai/mastra": "Apache-2.0, except its ee/ directories",
  "matlab/matlab-mcp-server": "BSD-style text limited to use with MathWorks products",
  "mksglu/context-mode": "Elastic-2.0",
  "modelcontextprotocol/csharp-sdk": "Apache-2.0, with older contributions still under MIT",
  "modelcontextprotocol/go-sdk": "Apache-2.0, with older contributions still under MIT",
  "modelcontextprotocol/inspector": "Apache-2.0, with older contributions still under MIT",
  "modelcontextprotocol/kotlin-sdk": "Apache-2.0, with older contributions still under MIT",
  "modelcontextprotocol/modelcontextprotocol":
    "Apache-2.0, with older contributions still under MIT",
  "modelcontextprotocol/php-sdk": "Apache-2.0, with older contributions still under MIT",
  "modelcontextprotocol/registry": "Apache-2.0, with older contributions still under MIT",
  "modelcontextprotocol/ruby-sdk": "Apache-2.0, with older contributions still under MIT",
  "modelcontextprotocol/rust-sdk": "Apache-2.0, with older contributions still under MIT",
  "modelcontextprotocol/servers": "Apache-2.0, with older contributions still under MIT",
  "modelcontextprotocol/swift-sdk": "Apache-2.0, with older contributions still under MIT",
  "modelcontextprotocol/typescript-sdk": "Apache-2.0, with older contributions still under MIT",
  "mozilla/firefox-devtools-mcp": "MIT or Apache-2.0",
  "n8n-io/n8n": "Sustainable Use License 1.0, with .ee files under the n8n Enterprise License",
  "neo4j/mcp": "GPL-3.0",
  "nousresearch/hermes-agent": "MIT",
  "npm/cli": "Artistic-2.0",
  "open-webui/open-webui": "Open WebUI License: BSD-3-Clause with a branding clause",
  "openai/evals": "MIT, with datasets under their own licenses",
  "openai/skills": "each skill has its own license file",
  "oraios/serena": "GPL-3.0-or-later, with its SolidLSP part under MIT",
  "owasp/www-project-top-10-for-large-language-model-applications": "CC-BY-SA-4.0",
  "pact-foundation/pact-js": "MIT",
  "posthog/posthog": "MIT, except its ee/ directory",
  "posthog/posthog-js": "Apache-2.0, with some bundled code under MIT",
  "powerline/powerline": "MIT",
  "skydoves/android-skills-mcp": "Apache-2.0",
  "slsa-framework/slsa": "Community Specification License 1.0",
  "snyk/cli": "Apache-2.0",
  "sonarsource/sonarqube-mcp-server": "SONAR Source-Available License 1.0",
  "speakeasy-api/speakeasy": "Elastic-2.0",
  "unleash/unleash-mcp": "MIT",
  "vercel-labs/agent-skills": "MIT",
  "vercel/ai": "Apache-2.0",
  "vostride/agent-qa": "FSL-1.1-ALv2",
  "weaviate/weaviate": "BSD-3-Clause, except its wl/ directory",
  "webiny/webiny-js": "MIT, except its enterprise/ directories",
  "withastro/astro": "MIT",
  "wordpress/agent-skills": "GPL-2.0-or-later",
  "zed-industries/zed": "GPL-3.0-or-later, with some Apache-2.0 components",
};

/**
 * What a repository's license leaves out although GitHub names it, where the
 * entry installs that part. Read from the repository on 2026-12-21.
 */
export const REPO_LICENSE_NOTES: Record<string, string> = {
  "maxbaluev/accreted-intelligence": "the engine binary it installs is proprietary",
};
