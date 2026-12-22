// What the weekly server check starts for an MCP listing: a web address to
// call, or a command and the image to run it in. Pure, so it can be tested.
import { parseMcpServers } from "../../packages/registry/src/mcp-harness-variants-lib.js";
import { entryPackages } from "../lib/entry-packages.mjs";

const NODE_IMAGE = "node:24-bookworm";
const PYTHON_IMAGE = "ghcr.io/astral-sh/uv:python3.13-bookworm";

// Values that the reader replaces: ${KEY}, <key>, {org}, YOUR_KEY, /path/to/x,
// /Users/you/x and names in capitals that stand for a value.
const EXAMPLE =
  /\$\{|<[^>]+>|\{[a-z][\w-]*\}|\byour\b|your[_-]|xxx|\.\.\.|…|\bpath[/_]to[/_]/i;
const EXAMPLE_HOME = /\/(?:Users|home)\/(?:you|me|user(?:name)?)\b/;
const NAME_AS_VALUE = /^[A-Z][A-Z\d]*(?:_[A-Z\d]+)+$/;
const EXAMPLE_PATH = /^(?:\/|~|\.{1,2}\/|[A-Z]:\\)|\bpath[/_]|_(?:PATH|DIR)$/i;

/** A value of the kind that a setting wants, which opens nothing anywhere. */
function standIn(name) {
  const [kind] =
    /(?:^|[_-])(?:ur[il]|host|endpoint|path|dir|directory|file|folder|home|root|port|region|level|headers)$/i.exec(
      name,
    ) ?? [];
  switch (kind?.replace(/^[_-]/, "").toLowerCase()) {
    case undefined:
      return "not-a-real-value-0123456789abcdef";
    case "url":
    case "uri":
    case "host":
    case "endpoint":
      return "https://example.com";
    case "port":
      return "8080";
    case "region":
      return "us-east-1";
    case "level":
      return "ERROR";
    case "headers":
      return "{}";
    default:
      return "/tmp";
  }
}

const isExample = (value) =>
  [EXAMPLE, EXAMPLE_HOME, NAME_AS_VALUE].some((form) => form.test(value));

const argument = (value) => {
  if (!isExample(value)) return value;
  if (EXAMPLE_PATH.test(value)) return "/tmp";
  const [, option] = /^(--?[\w-]+=)/.exec(value) ?? [];
  return option ? option + standIn(option.slice(0, -1)) : standIn(value);
};

/** The settings to start with, without those that a server does without. */
const settings = (env) =>
  Object.fromEntries(
    Object.entries(env)
      .filter(
        ([name, value]) =>
          value &&
          !/optional/i.test(value) &&
          // The name of a login on the reader's computer.
          !/^AWS_.*PROFILES?$/.test(name),
      )
      .map(([name, value]) => [name, isExample(value) ? standIn(name) : value]),
  );

/** An image and its command from the arguments of `docker run`. */
function dockerPlan(args, env) {
  const more = {};
  for (let index = 1; index < args.length; index++) {
    const [flag, inline] = args[index].split(/=(.*)/s);
    // An image without a namespace is one that the reader builds.
    if (!flag.startsWith("-"))
      return args[index].includes("/")
        ? {
            image: args[index],
            command: args.slice(index + 1).map(argument),
            env: { ...settings(more), ...env },
          }
        : undefined;
    if (/^(?:-[itd]+|--rm|--init|--interactive|--tty)$/.test(flag)) continue;
    const value = inline ?? args[++index] ?? "";
    if (!["-e", "--env"].includes(flag)) continue;
    const [name, set] = value.split(/=(.*)/s);
    more[name] = set ?? `<${name}>`;
  }
  return undefined;
}

/** The image and the command for a program that an app starts itself. */
function programPlan(entry, { command, args, env }) {
  const program = command
    .split(/[\\/]/)
    .pop()
    .replace(/\.(?:cmd|exe)$/i, "");
  const words = args.map(argument);
  const values = settings(env);
  const node = (rest) => ({
    image: NODE_IMAGE,
    command: ["npx", "-y", ...rest],
    env: values,
  });
  const python = (rest) => ({
    image: PYTHON_IMAGE,
    command: ["uvx", ...rest],
    env: values,
  });
  if (["npx", "bunx", "pnpx"].includes(program))
    return node(words.filter((word) => !["-y", "--yes"].includes(word)));
  if (["npm", "pnpm", "yarn"].includes(program))
    return { image: NODE_IMAGE, command: [program, ...words], env: values };
  if (program === "uvx") return python(words);
  if (program === "pipx" && words[0] === "run") return python(words.slice(1));
  // Without --with, uv runs a checkout that is not here.
  if (program === "uv")
    return words.includes("--with")
      ? { image: PYTHON_IMAGE, command: ["uv", ...words], env: values }
      : undefined;
  if (program === "docker" && args[0] === "run")
    return dockerPlan(args, values);
  // A program that the install command puts there first. One with a path is
  // elsewhere on the reader's computer, and so is a script for Python.
  const [installed, another] = entryPackages(entry);
  if (
    !installed ||
    another ||
    !/^[\w.-]+$/.test(command) ||
    (/^python[\d.]*$/.test(program) && !args.includes("-m"))
  )
    return undefined;
  const name = installed.replace(/^\w+:/, "");
  // As the command has it, name[extra]==1.0: a server can need the extra.
  const spec =
    String(entry.installCommand ?? "")
      .split(/[\s"'`]+/)
      .find((word) => word.replace(/[[=<>~!].*$/, "").toLowerCase() === name) ??
    name;
  return installed.startsWith("npm:")
    ? program === "node"
      ? undefined
      : node(["-p", name, program, ...words])
    : python(["--from", spec, program, ...words]);
}

/** The web address behind `mcp-remote`, which only passes everything on. */
function remoteAddress({ command, args = [] }) {
  const at = args.findIndex((arg) => /^mcp-remote(?:@|$)/.test(arg));
  return /(?:^|[\\/])npx(?:\.cmd)?$/.test(command ?? "") && at >= 0
    ? args[at + 1]
    : undefined;
}

/** Whether anybody can call this address, as it stands in the listing. */
function isPublicAddress(address) {
  let url;
  try {
    url = new URL(address);
  } catch {
    return false;
  }
  return (
    /^https?:$/.test(url.protocol) &&
    !EXAMPLE.test(address.replace(/^https?:\/\//, "")) &&
    !/^(?:localhost|[\d.]+|\[.*\]|.*\.(?:local|internal)|(?:.*\.)?example\.\w+)$/.test(
      url.hostname,
    ) &&
    url.hostname.includes(".")
  );
}

/**
 * How to start the server of a listing: `{ url }`, or `{ image, command, env }`
 * with stand-ins for keys and paths. `undefined` when the listing's config
 * cannot be started here, such as one for an app on the reader's computer.
 */
export function startPlan(entry) {
  const [server, another] = parseMcpServers(entry.configSnippet);
  if (!server || another) return undefined;
  const url = server.url ?? remoteAddress(server);
  if (url)
    return isPublicAddress(url) && server.transport !== "sse"
      ? { url }
      : undefined;
  const plan = programPlan(entry, server);
  return plan && /^[\w./:@-]+$/.test(plan.image) ? plan : undefined;
}
