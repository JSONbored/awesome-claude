import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import type { RegistryArtifactLoaders } from "./registry.js";

export function createHeyClaudeMcpServer(
  options?: RegistryArtifactLoaders & {
    hostedAnalytics?: boolean;
    ignoreAnalyticsFields?: boolean;
    onMcpFailure?: (requestId: string | number, error: unknown) => void;
  },
): Server;

export function runStdioServer(
  options?: RegistryArtifactLoaders,
): Promise<void>;
