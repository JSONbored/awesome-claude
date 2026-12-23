// Tells what the command of an MCP server runs.

const setOf = (words) => new Set(words.split(/\s+/));
// The options of what starts a package: `alone` without a value, `valued` with
// one in the next word. After any other option, the next word can be a key, so
// nothing behind it is taken for a name.
const OPTIONS = {
  npm: {
    alone: setOf(`-y --yes --no -q --quiet -s --silent --verbose --offline
      --prefer-offline --prefer-online --no-install --ignore-scripts --no-audit
      --no-fund --bun`),
    valued: setOf(`--registry --cache --prefix --userconfig -w --workspace
      --loglevel --node-options`),
  },
  pypi: {
    alone: setOf(`-q --quiet -v --verbose --offline --isolated --refresh -n
      --no-cache --reinstall -U --upgrade --no-config --native-tls
      --no-progress --managed-python --no-managed-python --no-build`),
    valued: setOf(`-p --python --with --with-requirements --with-editable
      --index --index-url -i --extra-index-url --default-index --find-links -f
      --cache-dir --directory --project --config-file --env-file --constraints
      -c --exclude-newer --link-mode --prerelease --resolution`),
  },
  image: {
    alone: setOf(`-i -t -it -ti -d --interactive --tty --detach --rm --init
      --privileged --read-only -P --publish-all -q --quiet --no-healthcheck`),
    valued: setOf(`-e --env --env-file -v --volume --mount --name -p --publish
      --network --net --platform --entrypoint -w --workdir -u --user -l --label
      --add-host --pull -m --memory --cpus --gpus --cap-drop --cap-add
      --security-opt -h --hostname --tmpfs --ulimit --device --log-driver
      --restart --dns --shm-size --pids-limit`),
  },
};

export const programName = (command) =>
  command
    .split(/[\\/]/)
    .pop()
    .replace(/\.(?:exe|cmd|bat|ps1)$/i, "")
    .toLowerCase();

/** A name that can be shown, or undefined. */
export const plainName = (name) =>
  /^[\w.@+-]+$/.test(name) ? name : undefined;

/** `$( )`, where a shell puts what another line prints. It can have one inside. */
export const PRINTED = String.raw`\$\((?:[^()]|\([^()]*\))*\)`;
/** What stands between two ". The line in $( ) has quotes of its own. */
export const DOUBLE = String.raw`(?:\\.|[^"\\$]|${PRINTED}|(?!${PRINTED})\$)*`;
const WORD = new RegExp(
  String.raw`(?:"${DOUBLE}"|'[^']*'|\\.|${PRINTED}|[^\s"'\\;|&<>()])+`,
  "g",
);
const QUOTED = new RegExp(
  String.raw`"(${DOUBLE})"|'([^']*)'|\\(.)|${PRINTED}`,
  "g",
);

/** The words of a shell command. `"$DIR"/a.sh` is one word. */
export const shellWords = (command) =>
  [...command.matchAll(WORD)].map(([part]) =>
    part.replace(
      QUOTED,
      (all, double, single, one) => double ?? single ?? one ?? all,
    ),
  );

/** Whether a shell line is one command, without a test, a `cd` or a pipe. */
export function isPlainCommand(line) {
  const bare = line.trim().replace(/"(?:\\.|[^"\\])*"|'[^']*'/g, '""');
  return (
    !/[;|&`\n]|\$\(/.test(bare) &&
    !/^(?:\[|\.\s|(?:source|cd|export|eval|test|if|for|while|set)\b)/.test(bare)
  );
}

// What cmd does itself, without a program.
const CMD_OWN = /^(?:cd|chdir|pushd|set|call|start|if|for|echo|type)$/i;

/** The words of a line for cmd, where a backslash is a part of a path. */
const cmdWords = (line) =>
  [...line.matchAll(/(?:"[^"]*"|[^\s"])+/g)].map(([word]) =>
    word.replaceAll('"', ""),
  );

/** The words without a wrapper: `cmd /c`, `env A=b`, `A=b` or `sh -c "..."`. */
export function unwrap(words) {
  const command = words.findIndex((word) => !/^\w+=/.test(word));
  if (command > 0) return unwrap(words.slice(command));
  const [first = "", second = "", third] = words;
  const name = programName(first);
  if (name === "cmd" && /^\/[a-z]$/i.test(second)) {
    const line = words.slice(1).filter((word) => !/^\/[a-z]$/i.test(word));
    const own = line.length === 1 ? cmdWords(line[0]) : line;
    return /[&|]/.test(line.join(" ")) || CMD_OWN.test(own[0] ?? "cd")
      ? [first]
      : unwrap(own);
  }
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

/** The first word that is no option, or the value of one that `names` it. */
function mainArgument(args, { alone, valued }, names = []) {
  for (let i = 0; i < args.length; i++) {
    const [option, value] = args[i].split(/=(.*)/s);
    if (names.includes(option)) return value ?? args[i + 1];
    if (option === "--") return args[i + 1];
    if (!option.startsWith("-")) return args[i];
    if (value || alone.has(option)) continue;
    // Also after "--key=" with a space behind it.
    if (value === "" || !valued.has(option)) return "";
    i++;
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
      ? mainArgument(line.slice(npm), OPTIONS.npm, ["-p", "--package"])
      : mainArgument(line.slice(python), OPTIONS.pypi, ["--from", "--spec"]);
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
        fixed:
          /^[\da-f]{7,40}$/.test(commit || tag) ||
          /\/[\da-f]{40}(?:\.|$)/.test(address ?? ""),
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
    // Without a slash, the word can also be a key that somebody put there.
    const [, name, tag, digest] =
      /^([\w.-]+(?::\d+)?(?:\/[\w.-]+)+)(?::([\w.-]+))?(?:@(sha256:\w+))?$/.exec(
        mainArgument(line.slice(docker), OPTIONS.image),
      ) ?? [];
    // "main" and "latest" move on.
    const fixed = Boolean(digest) || /\d/.test(tag ?? "");
    return runs("image", name, name ? { fixed } : {});
  }
  const module = /^python/.test(program) && line[line.indexOf("-m") + 1];
  if (module && line.includes("-m"))
    return runs("module", /^[\w.]+$/.test(module) ? module : undefined);
  if (/^(?:node|deno|bun|tsx|python[\d.]*|ruby|php|java)$/.test(program)) {
    // No option, and no whole line in one word.
    const file = line.find(
      (word) =>
        /^[^-].*\.(?:[cm]?[jt]s|py|rb|php|jar)$/.test(word) &&
        !/\s-/.test(word),
    );
    if (file)
      return runs("file", plainName(file.split(/[\\/]/).pop()), { file });
  }
  return runs("program", plainName(program));
}
