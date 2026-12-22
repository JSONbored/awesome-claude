// Tells what the command of an MCP server runs.

import path from "node:path";

// Options that take the next word as their value.
const TAKES_VALUE = new Set(
  `-e --env --env-file -v --volume --mount --name -p --publish --network --net
  --platform --entrypoint -w --workdir -u --user -l --label --add-host --pull
  --python --with --index --index-url --extra-index-url --default-index
  --registry --cache --userconfig --directory --project --cwd -m --memory
  --cpus --gpus --cap-drop --cap-add --security-opt`.split(/\s+/),
);

export const programName = (command) =>
  command
    .split(/[\\/]/)
    .pop()
    .replace(/\.(?:exe|cmd|bat|ps1)$/i, "")
    .toLowerCase();

/** The words without a wrapper: `cmd /c`, `env A=b` or `sh -c "..."`. */
function unwrap(words) {
  const [first = "", second = "", third] = words;
  const name = programName(first);
  if (name === "cmd" && second.toLowerCase() === "/c")
    return unwrap(words.slice(2));
  if (name === "env") {
    const command = words.findIndex((word, i) => i && !/^-|=/.test(word));
    return command > 0 ? unwrap(words.slice(command)) : words;
  }
  if (/^(?:ba|z|da)?sh$/.test(name) && /^-\w*c$/.test(second) && third)
    return unwrap(
      third
        .trim()
        .replace(/^exec\s+/, "")
        .split(/\s+/),
    );
  return words;
}

/** The first word that is no option, or the value of one of `options`. */
function mainArgument(args, options = []) {
  for (let i = 0; i < args.length; i++) {
    const [option, value] = args[i].split(/=(.*)/s);
    if (options.includes(option)) return value ?? args[i + 1];
    if (!args[i].startsWith("-")) return args[i];
    if (TAKES_VALUE.has(args[i])) i++;
  }
  return undefined;
}

// What starts a package that it downloads first, and how many words that takes.
const NPM = [
  /^(?:npx|bunx|pnpx)$/,
  /^(?:pnpm|yarn) dlx$/,
  /^(?:npm exec|npm x|bun x)$/,
];
const PYTHON = [/^uvx$/, /^pipx run$/, /^uv tool run$/];
const launcher = (forms, words) =>
  [1, 2, 3].find((count) =>
    forms.some((form) => form.test(words.slice(0, count).join(" "))),
  );

/**
 * `{ command, kind, name, fixed, file }` for a server's command. `kind` is npm,
 * pypi, git, image, file or program, and `name` the package or image. `fixed`
 * says whether the command names one version. `file` is the script it runs.
 */
export function whatItRuns(command, args) {
  const words = unwrap(
    args.length ? [command, ...args] : command.trim().split(/\s+(?=[-@\w])/),
  );
  const program = programName(words[0] ?? "");
  const plain = [program, ...words.slice(1)];
  const runs = (kind, name, rest) => ({
    command: words[0],
    kind,
    name,
    ...rest,
  });

  const npm = launcher(NPM, plain);
  const python = launcher(PYTHON, plain);
  if (npm) {
    const spec = mainArgument(plain.slice(npm), ["-p", "--package"]) ?? "";
    // A path or a Git address is no package of the registry.
    if (/^(?:[./~]|\w+:)/.test(spec)) return runs("file", "a local package");
    const [, name, version = ""] = /^(@?[^@]+)(?:@(.*))?$/.exec(spec) ?? [];
    if (name)
      return runs("npm", name, { fixed: /^\d+\.\d+\.\d+/.test(version) });
  } else if (python) {
    const spec = mainArgument(plain.slice(python), ["--from", "--spec"]) ?? "";
    const git = /^git\+\w+:\/\/(?:[^/@]*@)?([^?#@]+)(?:@([^@/]+))?/.exec(spec);
    if (git)
      return runs("git", git[1], {
        fixed: /^[\da-f]{7,40}$/.test(git[2] ?? ""),
      });
    const [, name, version = ""] =
      /^([\w.-]+)(?:\[[^\]]*\])?(?:(?:==|@)(.*))?/.exec(spec) ?? [];
    if (name)
      return runs("pypi", name, { fixed: /^\d+(?:\.\d+)+/.test(version) });
  } else if (
    /^(?:docker|podman|nerdctl)$/.test(program) &&
    plain.includes("run")
  ) {
    const image = mainArgument(plain.slice(plain.indexOf("run") + 1)) ?? "";
    const [, name, tag, digest] =
      /^(.+?)(?::([\w.-]+))?(?:@(sha256:\w+))?$/.exec(image) ?? [];
    if (name)
      return runs("image", name, {
        fixed: Boolean(digest) || (Boolean(tag) && tag !== "latest"),
      });
  } else if (
    /^(?:node|deno|bun|tsx|python[\d.]*|ruby|php|java)$/.test(program)
  ) {
    const file = plain.find((word) =>
      /\.(?:[cm]?[jt]s|py|rb|php|jar)$/.test(word),
    );
    if (file)
      return runs("file", path.posix.basename(file.replaceAll("\\", "/")), {
        file,
      });
  }
  return runs("program", program);
}
