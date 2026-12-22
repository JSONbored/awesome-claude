// Which npm and PyPI packages an MCP entry runs, and what license a registry
// states for a package. Pure, so both can be unit-tested; the network part is
// in scripts/fetch-package-licenses.mjs.

// Packages that install or reach something else. Their license is not the
// listed server's.
const NOT_THE_SERVER = new Set([
  "npm:@composio/mcp",
  "npm:@posthog/wizard",
  "npm:@smithery/cli",
  "npm:add-mcp",
  "npm:cookiy-mcp",
  "npm:create-webclaw",
  "npm:demand-discovery-install",
  "npm:install-mcp",
  "npm:mcp-remote",
  "npm:skills",
  "npm:storybook",
  "npm:supergateway",
  "pypi:fastmcp",
  "pypi:mcp-proxy",
  "pypi:pip",
  "pypi:uv",
]);

const NPM_NAME = /^(?:@[a-z0-9~-][a-z0-9._~-]*\/)?[a-z0-9~-][a-z0-9._~-]*$/i;
const PYPI_NAME = /^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$/i;

/** `registry:name` for a package spec such as `@scope/name@1.2` or `name[extra]>=1`. */
function packageKey(registry, spec) {
  if (!spec || /[:/\\]/.test(spec.replace(/^@[^/]+\//, ""))) return undefined;
  const name =
    registry === "npm"
      ? spec.replace(/(?!^)@.*$/, "")
      : spec.replace(/(?:\[|[@=<>~!; ]).*$/, "").toLowerCase();
  if (!(registry === "npm" ? NPM_NAME : PYPI_NAME).test(name)) return undefined;
  if (/\.(?:txt|toml|py|js|ts|json)$/i.test(name)) return undefined;
  const key = `${registry}:${name}`;
  return NOT_THE_SERVER.has(key) ? undefined : key;
}

/** The first argument that is not a flag, or the value of a flag that names the package. */
function packageArgument(args, { naming = [], valued = [] } = {}) {
  for (let index = 0; index < args.length; index++) {
    const [flag, inline] = args[index].split(/=(.*)/s);
    if (naming.includes(flag)) return inline ?? args[index + 1];
    if (valued.includes(flag) && inline === undefined) index++;
    else if (!args[index].startsWith("-")) return args[index];
  }
  return undefined;
}

/** The package one command line runs or installs. */
function packageOfCommand(argv) {
  const start = argv.findIndex((word) =>
    /^(?:npx|bunx|pnpx|npm|pnpm|yarn|bun|uvx|uv|pipx|pip3?)(?:\.cmd|\.exe)?$/i.test(
      word.replace(/^.*[\\/]/, ""),
    ),
  );
  if (start < 0) return undefined;
  const program = argv[start]
    .replace(/^.*[\\/]/, "")
    .replace(/\.(?:cmd|exe)$/i, "")
    .toLowerCase();
  const args = argv.slice(start + 1);
  const npx = { naming: ["-p", "--package"] };
  const uvx = {
    naming: ["--from"],
    valued: ["--python", "-p", "--with", "--index-url", "--index"],
  };
  const after = (words, options) =>
    words.includes(args[0])
      ? packageArgument(args.slice(1), options)
      : undefined;
  if (["npx", "bunx", "pnpx"].includes(program))
    return packageKey("npm", packageArgument(args, npx));
  if (["npm", "pnpm", "yarn", "bun"].includes(program))
    return packageKey(
      "npm",
      after(["exec", "dlx", "x"], npx) ?? after(["install", "i", "add"]),
    );
  if (program === "uvx") return packageKey("pypi", packageArgument(args, uvx));
  if (program === "uv")
    return args[0] === "tool"
      ? packageKey("pypi", packageArgument(args.slice(2), uvx))
      : undefined;
  return packageKey("pypi", after(["install", "run"], { naming: ["--spec"] }));
}

/** Every `command` with its `args` in a JSON config, however it is nested. */
function configCommands(value, found = []) {
  if (Array.isArray(value)) {
    for (const item of value) configCommands(item, found);
  } else if (value && typeof value === "object") {
    if (typeof value.command === "string") {
      const args = Array.isArray(value.args) ? value.args.map(String) : [];
      found.push([...value.command.split(/\s+/), ...args]);
    }
    for (const item of Object.values(value)) configCommands(item, found);
  }
  return found;
}

function parseConfig(snippet) {
  const text = String(snippet ?? "");
  try {
    return JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  } catch {
    return undefined;
  }
}

/**
 * The packages an MCP entry's own server runs from, as `registry:name`. The
 * config says what runs; the install command counts only when the config names
 * no package.
 */
export function entryPackages(entry) {
  if (entry.category !== "mcp") return [];
  const configured = configCommands(parseConfig(entry.configSnippet));
  const installed = String(entry.installCommand ?? "")
    .replace(/\\\r?\n/g, " ")
    .split(/\r?\n|&&|;|\|/)
    .map((line) =>
      line
        .trim()
        .split(/\s+/)
        .map((word) => word.replace(/^["'`]+|["'`]+$/g, "")),
    );
  for (const commands of [configured, installed]) {
    const keys = commands.map(packageOfCommand).filter(Boolean);
    if (keys.length) return [...new Set(keys)];
  }
  return [];
}
