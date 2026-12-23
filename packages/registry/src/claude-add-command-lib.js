/**
 * The command that adds a server to Claude Code, from the config of its entry.
 *
 * Many projects only say how to start their server, as in `npx -y some-mcp`, or
 * how to install it. In a terminal, the one starts a server that waits for
 * nobody, and the other leaves the config to the reader. So the first gives way
 * to `claude mcp add`, and the second gets it as a second line.
 * https://code.claude.com/docs/en/mcp
 */

import {
  lostSettings,
  parseMcpServers,
  shellQuote,
} from "./mcp-harness-variants-lib.js";

/** `claude mcp add` for one server. A variable in it is Claude Code's to fill in. */
function addCommand({ name, transport, url, headers, command, args, env }) {
  // Claude Code takes no other characters in a name.
  const own = name.replace(/[^\w-]+/g, "-");
  const words =
    transport === "stdio"
      ? [
          own,
          ...Object.entries(env).flatMap(([key, value]) => [
            "--env",
            `${key}=${value}`,
          ]),
          "--",
          command,
          ...args,
        ]
      : [
          "--transport",
          transport,
          own,
          url,
          ...Object.entries(headers).flatMap(([key, value]) => [
            "--header",
            `${key}: ${value}`,
          ]),
        ];
  return ["claude mcp add", ...words.map(shellQuote)].join(" ");
}

// What a command does that starts no server.
const SETS_UP =
  /(?:^|\s)(?:add|build|configure|init|install|login|pull|setup|wizard)(?:-\w+)?(?=\s|$)/;
const ONLY_INSTALLS =
  /^(?:npm (?:i|install) (?:-g|--global)|pip3? install|pipx install|uv tool install|(?:go|cargo|brew|gem) install|dotnet tool install|docker pull)\s[^;&|\n]+$/;
// Words that many servers have in their command.
const COMMON = /^(?:mcp|run|serve|server|start|stdio)$/i;

/** The packages, images and files that a command names, without their versions. */
const namesIn = (words) =>
  words
    .filter((word) => /^@?[\w./:+-]*[a-z][\w./:@=<>*+-]*$/i.test(word))
    .map((word) => word.replace(/(?<=\w)(?:@|==|:)[^@/]*$/, ""))
    .filter((word) => !word.startsWith("-") && !COMMON.test(word));

/** Whether a command starts one of the servers, and does nothing else. */
function onlyStarts(command, servers) {
  if (SETS_UP.test(command) || /[;&|\n]/.test(command)) return false;
  const [program, ...words] = command
    .replace(/["']/g, "")
    .split(/\s+/)
    // `API_KEY=abc npx some-mcp`
    .filter((word, i, all) => i > 0 || !/^\w+=/.test(all[0]));
  const names = namesIn(words);
  return servers.some(
    (server) =>
      server.command === program &&
      (server.args.join(" ") === words.join(" ") ||
        namesIn(server.args).some((name) => names.includes(name))),
  );
}

/** What puts the servers of an entry into Claude Code, or the command that it has. */
export function claudeInstallCommand(command, configSnippet) {
  const own = String(command ?? "").trim();
  const servers = parseMcpServers(configSnippet);
  // A command has no option for every setting.
  if (!servers.length || lostSettings(configSnippet).length) return own;
  const added = servers.map(addCommand).join("\n");
  if (!own || onlyStarts(own, servers)) return added;
  // What it installs is what the config starts.
  const isStarted = servers.every(({ transport }) => transport === "stdio");
  return ONLY_INSTALLS.test(own) && isStarted ? `${own}\n${added}` : own;
}
