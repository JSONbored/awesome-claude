// What an entry's linked repository is to the entry: the software itself, the
// clients of a hosted service, or a project that it only refers to.
import { parseGitHubRepoUrl } from "./source-repo-lib.js";

// Where a config or install command points the client: a "url" field, the
// address after `--transport http`, or the one mcp-remote bridges to.
const SERVER_HOST = [
  /"(?:url|serverUrl|httpUrl)":\s*"https?:\/\/([^"/:?]+)/gi,
  /(?:--transport|-t)[= ](?:http|sse)\b[^\n]*?\s["']?https?:\/\/([^\s"'/:?]+)/gi,
  /\bmcp-remote(?:@[\w.-]+)?["',\s[\]]+https?:\/\/([^\s"'/:?]+)/gi,
];
// The reader's own machine or network, or a placeholder for it.
const OWN_HOST =
  /^(?:localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)|\.(?:local|localhost|internal)$|[<>{}$[\]]|^your\b|\byour-|\bexample\b/i;

// A gateway's config can register another project's server as an example.
const EXAMPLE_HOSTS = { "mcpjungle/mcpjungle": "mcp.context7.com" };

const repoKey = (entry) => {
  const repo = parseGitHubRepoUrl(entry.repoUrl || entry.repoStats?.url);
  return repo ? `${repo.owner}/${repo.repo}`.toLowerCase() : "";
};

/** The public host of the service an MCP entry connects to, if it does. */
export function hostedServiceOf(entry) {
  if (entry.category !== "mcp") return undefined;
  const example = EXAMPLE_HOSTS[repoKey(entry)];
  const text = [entry.configSnippet, entry.copySnippet, entry.installCommand]
    .filter(Boolean)
    .join("\n");
  return SERVER_HOST.flatMap((pattern) => [...text.matchAll(pattern)])
    .map(([, host]) => host.replace(/^[A-Z][A-Z_]*\./, "")) // ACCOUNT.example.com
    .find(
      (host) => host.includes(".") && !OWN_HOST.test(host) && host !== example,
    );
}

/** Whether the install command fetches the repository, not just one file. */
function installsRepo(entry) {
  const install = entry.installCommand?.toLowerCase() ?? "";
  const repo = repoKey(entry);
  return Boolean(
    repo && install.includes(repo) && !/^(?:curl|wget)\b/.test(install),
  );
}

/**
 * Whether the linked repository is the listed software, so that its license
 * says something about it. An MCP entry links its server's source, and a plugin
 * entry the plugin's. A skill counts when its install command fetches the
 * repository; a plain download can be reference material. Any other entry can
 * link a project it only refers to.
 */
export function listsRepoItself(entry) {
  return (
    entry.category === "mcp" ||
    entry.category === "plugins" ||
    (entry.category === "skills" && installsRepo(entry))
  );
}

/**
 * Whether the reader depends on the linked repository: they use the project
 * itself, or run its code. A hosted service goes on when the repository of its
 * older local server is archived.
 */
export function dependsOnRepo(entry) {
  if (["tools", "plugins"].includes(entry.category)) return true;
  if (entry.category === "mcp") return !hostedServiceOf(entry);
  return installsRepo(entry);
}
