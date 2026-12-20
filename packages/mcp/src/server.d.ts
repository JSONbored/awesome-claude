import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import type { RegistryArtifactLoaders } from "./registry.js";

export function createHeyClaudeMcpServer(
  options?: RegistryArtifactLoaders & { hostedAnalytics?: boolean },
): Server;

export function runStdioServer(
  options?: RegistryArtifactLoaders,
): Promise<void>;

export const hostedTools: Array<{
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}>;
export const packageVersion: string;
