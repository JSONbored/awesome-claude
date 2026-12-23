// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, nitro (build-only using cloudflare as a default target),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import type { tanstackStart } from "@tanstack/react-start/plugin/vite";
import type { Plugin } from "vite";
import { browserRoute } from "./scripts/browser-routes";

const SERVER_ONLY_STUBS: Record<string, string> = {
  "\0heyclaude-content-server-client-stub": `
    const fail = () => { throw new Error("Server-only content helpers cannot run in the browser."); };
    export const getRegistryManifest = fail;
    export const getCategorySummaries = fail;
    export const getRegistryChangelog = fail;
    export const getSearchIndex = fail;
    export const applySearchSourceRepoSignals = fail;
    export const getEntryLlmsText = fail;
    export const isSafeContentPathPart = () => false;
    export const getEntry = fail;
    export const loadJsonDataFile = fail;
    export const loadTextDataFile = fail;
    export const getDirectoryEntries = fail;
    export const getDirectoryEntriesByCategory = fail;
    export const getAllEntries = fail;
  `,
  "\0heyclaude-cloudflare-env-client-stub": `
    const fail = () => { throw new Error("Cloudflare runtime bindings cannot run in the browser."); };
    export const getCloudflareBinding = fail;
    export const getCloudflareEnv = fail;
    export const getCloudflareRuntime = fail;
    export const getEnvString = fail;
    export const runWithCloudflareRuntime = fail;
  `,
  "\0heyclaude-download-assets-client-stub": `
    export const readDownloadAsset = () => {
      throw new Error("Download asset readers cannot run in the browser.");
    };
  `,
  "\0heyclaude-mcp-analytics-client-stub": `
    const fail = () => { throw new Error("Hosted MCP analytics cannot run in the browser."); };
    export const MCP_ANALYTICS_EVENT_LIMIT = 0;
    export const mcpAnalyticsEvents = fail;
    export const mcpRejectedEvent = fail;
    export const sendMcpAnalytics = fail;
  `,
  "\0heyclaude-mcp-server-client-stub": `
    export const createHeyClaudeMcpServer = () => {
      throw new Error("MCP server creation cannot run in the browser.");
    };
  `,
  "\0heyclaude-mcp-transport-client-stub": `
    export class WebStandardStreamableHTTPServerTransport {
      constructor() {
        throw new Error("MCP HTTP transport cannot run in the browser.");
      }
    }
  `,
  "\0heyclaude-submission-risk-client-stub": `
    export const analyzeSubmissionDraftRisk = () => {
      throw new Error("Submission risk analysis cannot run in the browser.");
    };
  `,
  "\0heyclaude-og-render-client-stub": `
    export const renderOgPng = () => {
      throw new Error("Social card rendering requires Node.");
    };
  `,
  "\0heyclaude-submission-client-stub": `
    const fail = () => { throw new Error("Submission intake helpers cannot run in the browser."); };
    export const buildSubmissionPrDraft = fail;
    export const validateSubmission = fail;
    export const normalizeSubmissionPayloadFields = fail;
    export const normalizeCategory = fail;
    export const looksLikeSubmissionPrDraft = fail;
    export const parseSubmissionPrBody = fail;
    export const slugify = fail;
    export const submissionActivityState = fail;
  `,
};

function serverOnlyClientStubs(): Plugin {
  return {
    name: "heyclaude-server-only-client-stubs",
    enforce: "pre",
    resolveId(source, _importer, options) {
      if (options?.ssr) return null;
      if (source.endsWith("content.server")) return "\0heyclaude-content-server-client-stub";
      if (source.endsWith("cloudflare-env.server")) {
        return "\0heyclaude-cloudflare-env-client-stub";
      }
      if (source.endsWith("download-assets.server")) {
        return "\0heyclaude-download-assets-client-stub";
      }
      if (source.endsWith("og-render.server")) {
        return "\0heyclaude-og-render-client-stub";
      }
      if (source.endsWith("/lib/mcp-posthog-lib")) return "\0heyclaude-mcp-analytics-client-stub";
      if (source === "@heyclaude/mcp/server") return "\0heyclaude-mcp-server-client-stub";
      if (source === "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js") {
        return "\0heyclaude-mcp-transport-client-stub";
      }
      if (source === "@heyclaude/registry/submission") {
        return "\0heyclaude-submission-client-stub";
      }
      if (source === "@heyclaude/registry/submission-risk") {
        return "\0heyclaude-submission-risk-client-stub";
      }
      return null;
    },
    load(id, options) {
      if (!options?.ssr && id.endsWith("/src/data/browse-source.ts")) {
        return 'export * from "./browse-source.client";';
      }
      return SERVER_ONLY_STUBS[id] ?? null;
    },
    transform(code, id, options) {
      if (options?.ssr || !id.includes("/src/routes/")) return null;
      const route = browserRoute(code);
      return route && { code: route, map: null };
    },
  };
}

// @lovable.dev/vite-tanstack-config keeps the public nitro option type narrow,
// but it forwards unknown Nitro options at runtime. This registers the Cloudflare
// scheduled Worker plugin without changing the wrapper package.
// All scheduled Worker plugins must be listed explicitly — Nitro does NOT
// auto-discover plugins/**, so an unlisted plugin silently never runs. The
// registry-wide jobs run in GitHub Actions (.github/workflows/scheduled-jobs.yml);
// warm-ssr.ts evaluates the SSR modules while the Worker starts.
//
// The preset, output directories and Cloudflare flags are stated here because the wrapper applies
// them only inside a Lovable sandbox since 2.x; outside one, Nitro would write to .output/ for its
// own default target. CI, the prerender and the deploy read dist/server/wrangler.json and dist/client.
const nitroOptions = {
  preset: "cloudflare-module",
  output: { dir: "dist", serverDir: "dist/server", publicDir: "dist/client" },
  cloudflare: { nodeCompat: true, deployConfig: true },
  plugins: [
    "./plugins/warm-ssr.ts",
    "./plugins/newsletter-digest-scheduled.ts",
    "./plugins/status-probe-scheduled.ts",
  ],
} as unknown as true;

const tanstackStartOptions = {
  autoCodeSplitting: true,
  router: {
    codeSplittingOptions: {
      defaultBehavior: [
        ["loader"],
        ["component"],
        ["pendingComponent"],
        ["errorComponent"],
        ["notFoundComponent"],
      ],
    },
  } satisfies NonNullable<Parameters<typeof tanstackStart>[0]>["router"],
  // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
  // nitro/vite builds from this
  server: { entry: "server" },
};

export default defineConfig({
  plugins: [serverOnlyClientStubs()],
  nitro: nitroOptions,
  tanstackStart: tanstackStartOptions,
});
