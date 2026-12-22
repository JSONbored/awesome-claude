// Tells what the command of an MCP server runs.

// Options that take the next word as their value.
const TAKES_VALUE = new Set(
  `-e --env --env-file -v --volume --mount --name -p --publish --network --net
  --platform --entrypoint -w --workdir -u --user -l --label --add-host --pull
  --python --with --index --index-url --extra-index-url --default-index
  --registry --cache --prefix --userconfig --directory --project --cwd -m
  --memory --cpus --gpus --cap-drop --cap-add --security-opt`.split(/\s+/),
);

export const programName = (command) =>
  command
    .split(/[\\/]/)
    .pop()
    .replace(/\.(?:exe|cmd|bat|ps1)$/i, "")
    .toLowerCase();

/** The words of a shell command. `"$DIR"/a.sh` is one word. */
export function shellWords(command) {
  const word = /(?:"(?:\\.|[^"\\])*"|'[^']*'|\\.|[^\s"'\\;|&<>()])+/g;
  const quoted = /"((?:\\.|[^"\\])*)"|'([^']*)'|\\(.)/g;
  return [...command.matchAll(word)].map(([part]) =>
    part.replace(
      quoted,
      (_all, double, single, one) => double ?? single ?? one,
    ),
  );
}

/** Whether a shell line is one command, without a test, a `cd` or a pipe. */
export function isPlainCommand(line) {
  const bare = line.trim().replace(/"(?:\\.|[^"\\])*"|'[^']*'/g, '""');
  return (
    !/[;|&`\n]|\$\(/.test(bare) &&
    !/^(?:\[|\.\s|(?:source|cd|export|eval|test|if|for|while|set)\b)/.test(bare)
  );
}

/** The words without a wrapper: `cmd /c`, `env A=b`, `A=b` or `sh -c "..."`. */
export function unwrap(words) {
  const command = words.findIndex((word) => !/^\w+=/.test(word));
  if (command > 0) return unwrap(words.slice(command));
  const [first = "", second = "", third] = words;
  const name = programName(first);
  if (name === "cmd" && second.toLowerCase() === "/c")
    return unwrap(words.length === 3 ? shellWords(third) : words.slice(2));
  if (name === "env") {
    const start = words.findIndex((word, i) => i && !/^-|=/.test(word));
    return start > 0 ? unwrap(words.slice(start)) : words;
  }
  if (/^(?:ba|z|da)?sh$/.test(name) && /^-\w*c$/.test(second) && third)
    // More than one command is the shell's own business.
    return isPlainCommand(third)
      ? unwrap(shellWords(third.replace(/^\s*exec\s+/, "")))
      : [first];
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
  return "";
}

// What starts a package that it downloads first, and how many words that takes.
const NPM = [
  /^(?:npx|bunx|pnpx)$/,
  /^(?:pnpm|yarn) dlx$/,
  /^(?:npm exec|npm x|bun x)$/,
];
const PYTHON = [/^uvx$/, /^pipx run$/, /^uv tool run$/];
const DOCKER = [/^(?:docker|podman|nerdctl)(?: container)? run$/];
const launcher = (forms, words) =>
  [1, 2, 3].find((count) =>
    forms.some((form) => form.test(words.slice(0, count).join(" "))),
  );

/**
 * `{ command, kind, name, fixed, file }` for a server's words. `kind` is npm,
 * pypi, git, image, file or program, and `name` the package or image, or
 * undefined when it has no plain name. `fixed` says whether the words name one
 * version. `file` is the script it runs.
 */
export function whatItRuns(words) {
  const plain = unwrap(words);
  const program = programName(plain[0] ?? "");
  const line = [program, ...plain.slice(1)];
  const runs = (kind, name, rest) => ({
    command: plain[0],
    kind,
    name,
    ...rest,
  });

  const npm = launcher(NPM, line);
  const python = launcher(PYTHON, line);
  const docker = launcher(DOCKER, line);
  if (npm || python) {
    const spec = npm
      ? mainArgument(line.slice(npm), ["-p", "--package"])
      : mainArgument(line.slice(python), ["--from", "--spec"]);
    // A Git address, without the login that it can hold.
    const [, address, commit = ""] =
      /^(?:git\+)?\w+:\/\/(?:[^/@]*@)?([\w.-]+(?:\/[\w.-]+)+)(?:[@#]([^@/]+))?/.exec(
        spec,
      ) ?? [];
    const [, short, tag = ""] =
      (npm && /^(?:github:)?([\w-][\w.-]*\/[\w.-]+)(?:#(.+))?$/.exec(spec)) ||
      [];
    if (address || short)
      return runs("git", address ?? `github.com/${short}`, {
        fixed: /^[\da-f]{7,40}$/.test(commit || tag),
      });
    const [, name, version = ""] =
      (npm
        ? /^((?:@[\w.~-]+\/)?[\w.~-]+)(?:@([^/]*))?$/
        : /^([\w.-]+)(?:\[[^\]]*\])?(?:(?:==|@)(.*))?$/
      ).exec(spec) ?? [];
    if (!name || /^[.~]/.test(name)) return runs(npm ? "npm" : "pypi");
    const fixed = (npm ? /^\d+\.\d+\.\d+/ : /^\d+(?:\.\d+)+/).test(version);
    return runs(npm ? "npm" : "pypi", name, { fixed });
  }
  if (docker) {
    const [, name, tag, digest] =
      /^([\w.-]+(?::\d+)?(?:\/[\w.-]+)*)(?::([\w.-]+))?(?:@(sha256:\w+))?$/.exec(
        mainArgument(line.slice(docker)),
      ) ?? [];
    // "main" and "latest" move on.
    const fixed = Boolean(digest) || /\d/.test(tag ?? "");
    return runs("image", name, name ? { fixed } : {});
  }
  const module = /^python/.test(program) && line[line.indexOf("-m") + 1];
  if (module && line.includes("-m"))
    return runs("module", /^[\w.]+$/.test(module) ? module : undefined);
  if (/^(?:node|deno|bun|tsx|python[\d.]*|ruby|php|java)$/.test(program)) {
    const file = line.find((word) =>
      /\.(?:[cm]?[jt]s|py|rb|php|jar)$/.test(word),
    );
    if (file) return runs("file", file.split(/[\\/]/).pop(), { file });
  }
  return runs("program", /^[\w.+-]+$/.test(program) ? program : undefined);
}
