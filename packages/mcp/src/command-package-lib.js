/**
 * What a command line starts or installs: `npx -y @scope/name@latest`,
 * `uvx --from name[extra] tool`, `docker run -i --rm owner/image`. The build
 * reads the listings with it, and the search reads what somebody typed. Pure.
 */

// Packages that install or reach the servers of everybody.
const FOR_ANY_SERVER = new Set([
  "npm:@smithery/cli",
  "npm:add-mcp",
  "npm:install-mcp",
  "npm:mcp-remote",
  "npm:skills",
  "npm:storybook",
  "npm:supergateway",
  "pypi:fastmcp",
  "pypi:mcp",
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
  return FOR_ANY_SERVER.has(key) ? undefined : key;
}

/** The value of an option, given as `--name value` or `--name=value`. */
function optionValue(args, name) {
  const at = args.findIndex(
    (arg) => arg === name || arg.startsWith(`${name}=`),
  );
  return at < 0
    ? undefined
    : args[at] === name
      ? args[at + 1]
      : args[at].slice(name.length + 1);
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

/**
 * The package that a command line runs or installs, as `npm:name` or
 * `pypi:name`. Nothing for a package that only reaches or installs another.
 */
export function packageOfCommand(argv) {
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
  if (program === "uv") {
    const at = ["tool", "pip"].includes(args[0]) ? 2 : 1;
    return args[0] === "run"
      ? packageKey("pypi", optionValue(args, "--with"))
      : /^(?:run|install|add)$/.test(args[at - 1] ?? "")
        ? packageKey("pypi", packageArgument(args.slice(at), uvx))
        : undefined;
  }
  return packageKey("pypi", after(["install", "run"], { naming: ["--spec"] }));
}

const IMAGE =
  /^(?:[a-z\d-]+(?:\.[a-z\d-]+)+(?::\d+)?\/)?[a-z\d][\w.-]*(?:\/[a-z\d][\w.-]*)+(?::[\w.-]+)?(?:@sha256:[\da-f]+)?$/;

/** The image that `docker run` or `docker pull` gets, if it has a namespace. */
export function imageOfCommand(argv) {
  const start = argv.findIndex(
    (word, index) =>
      /^(?:run|pull)$/.test(word) &&
      /^(?:docker|podman)$/.test(argv[index - 1] ?? ""),
  );
  return start < 0
    ? undefined
    : argv.slice(start + 1).find((word) => IMAGE.test(word));
}

/** Where `skills add` gets a skill from: an address, or a repository on GitHub. */
export function skillSourceOfCommand(argv) {
  const start = argv.findIndex(
    (word, index) =>
      word === "add" && /^skills(?:@|$)/.test(argv[index - 1] ?? ""),
  );
  const source =
    start < 0
      ? undefined
      : argv.slice(start + 1).find((word) => !word.startsWith("-"));
  // owner/repo, or owner/repo@skill for one of its skills.
  const [, repo] = /^([\w.-]+\/[\w.-]+)(?:@[\w.-]+)?$/.exec(source ?? "") ?? [];
  return repo ? `https://github.com/${repo}` : source;
}
