#!/usr/bin/env node
// Starts the servers of the MCP listings and writes down what they answer:
//
//   node scripts/server-check/check.mjs <plans.json> <shard> <shards> <results.json>
//
// It runs programs that this repository does not control. Each one gets a
// container of its own, without rights, without a way to the machine or its
// network, and with stand-ins for keys. The job that runs this must hold no
// secret and no permission.
import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import { setTimeout as pause } from "node:timers/promises";
import { promisify } from "node:util";

import { askForTools, reasonFor } from "./session.mjs";

const run = promisify(execFile);

const AT_ONCE = 3;
const START_MS = 240_000;
const ANSWER_MS = 20_000;
const PULL_MS = 300_000;
const MAX_ANSWER = 5_000_000;
const AGAIN = /^(?:no (?:network|answer|such host|such package)|HTTP \d+)$/;
// The review of a submission reads what the server says about its tools.
const describe = process.env.CHECK_DESCRIBE === "1";
const NETWORK = process.env.CHECK_NETWORK || "server-check";
const LIMITS = [
  ["--network", NETWORK],
  // The machine's own name server is on a network that the containers lack.
  ["--dns", "1.1.1.1"],
  ["--dns", "8.8.8.8"],
  ["--memory", "1500m"],
  ["--memory-swap", "1500m"],
  ["--cpus", "1.5"],
  ["--pids-limit", "300"],
  ["--cap-drop", "ALL"],
  ["--security-opt", "no-new-privileges"],
  ["--user", "1000:1000"],
  ["--log-driver", "none"],
].flat();
const SETTINGS = {
  HOME: "/tmp",
  CI: "true",
  UV_CACHE_DIR: "/tmp/uv",
  npm_config_cache: "/tmp/npm",
  npm_config_update_notifier: "false",
};

const pulled = new Map();
/** Gets an image, once. */
function pull(image) {
  if (!pulled.has(image))
    pulled.set(
      image,
      run("docker", ["pull", "--quiet", image], { timeout: PULL_MS }),
    );
  return pulled.get(image);
}

const seconds = (since) => Math.round((Date.now() - since) / 1000);

/** What a server printed, fit for a log: one line, and no workflow command. */
const forLog = (words) =>
  words
    .replace(/\u001b\[[\d;]*m/g, "")
    .replace(/[^\w .,;/@'"()=-]+/g, " ")
    .trim()
    .slice(-300);

let containers = 0;
/** Starts a program in a container and speaks with it over stdin and stdout. */
async function checkProgram({ image, command, env }) {
  const name = `server-check-${++containers}`;
  await pull(image);
  const program = spawn(
    "docker",
    [
      ...["run", "--rm", "--interactive", "--name", name, ...LIMITS],
      // An image of a server has a folder of its own to start from.
      ...(/^(?:npx|uvx?|npm|pnpm|yarn)$/.test(command[0])
        ? ["--workdir", "/tmp"]
        : []),
      ...Object.entries({ ...SETTINGS, ...env }).flatMap(([key, value]) => [
        "--env",
        `${key}=${value}`,
      ]),
      image,
      ...command,
    ],
    { stdio: ["pipe", "pipe", "pipe"] },
  );
  let last = "";
  let read = 0;
  let buffer = "";
  let ids = 0;
  const waiting = new Map();
  const stopped = new Promise((_, stop) => {
    program.on("error", () => stop(new Error("docker")));
    program.on("exit", () => stop(new Error(reasonFor(last))));
    program.stdin.on("error", () => {});
    program.stderr.on("data", (data) => {
      last = (last + data).slice(-20_000);
    });
    program.stdout.on("data", (data) => {
      read += data.length;
      if (read > MAX_ANSWER) stop(new Error("too much output"));
      const lines = (buffer + data).split("\n");
      buffer = lines.pop();
      for (const line of lines) {
        try {
          const message = JSON.parse(line);
          waiting.get(message?.id)?.(message);
        } catch {
          // Some servers print other text there too.
          last = (last + line).slice(-20_000);
        }
      }
    });
  });
  // Nobody may be waiting for this when the program ends after its answer.
  stopped.catch(() => {});
  const send = (method, params) => {
    const isRequest = params !== undefined;
    const id = isRequest ? ++ids : undefined;
    program.stdin.write(
      `${JSON.stringify({ jsonrpc: "2.0", ...(isRequest ? { id } : {}), method, ...(isRequest ? { params } : {}) })}\n`,
    );
    if (!isRequest) return undefined;
    let timer;
    const answer = new Promise((resolve, reject) => {
      waiting.set(id, resolve);
      timer = setTimeout(
        () => reject(new Error("no answer")),
        method === "initialize" ? START_MS : ANSWER_MS,
      );
    });
    return Promise.race([answer, stopped]).finally(() => clearTimeout(timer));
  };
  try {
    return await askForTools(send, { describe });
  } catch (error) {
    return { status: "failed", reason: error.message, words: last };
  } finally {
    // It may have ended on its own.
    await run("docker", ["kill", name], { timeout: 20_000 }).catch(() => {});
    program.kill("SIGKILL");
  }
}

/** The message with this id in an answer, as JSON or as a stream of events. */
async function messageIn(response, id) {
  const decoder = new TextDecoder();
  const isStream = /event-stream/.test(
    response.headers.get("content-type") ?? "",
  );
  let text = "";
  for await (const part of response.body ?? []) {
    text += decoder.decode(part, { stream: true });
    if (text.length > MAX_ANSWER) break;
    if (!isStream) continue;
    const events = text.split(/\r?\n\r?\n/);
    text = events.pop();
    for (const event of events) {
      const data = event
        .split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5))
        .join("\n");
      const message = data.trim() ? JSON.parse(data) : undefined;
      // A stream can stay open after the answer.
      if (message?.id === id) return message;
    }
  }
  return isStream ? undefined : JSON.parse(text);
}

/** Calls a server at its web address. */
async function checkAddress({ url }) {
  let ids = 0;
  let session;
  const send = async (method, params) => {
    const isRequest = params !== undefined;
    const id = isRequest ? ++ids : undefined;
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "user-agent": "heyclaude-server-check (+https://heyclau.de)",
        ...(method === "initialize"
          ? {}
          : { "mcp-protocol-version": "2025-06-18" }),
        ...(session ? { "mcp-session-id": session } : {}),
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        ...(isRequest ? { id } : {}),
        method,
        ...(isRequest ? { params } : {}),
      }),
      signal: AbortSignal.timeout(ANSWER_MS),
    });
    // A firewall says 403 too, without a way to sign in.
    if (
      response.status === 401 ||
      (response.status === 403 && response.headers.has("www-authenticate"))
    )
      throw new Error("sign-in");
    if (!isRequest) return void (await response.body?.cancel());
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    session ??= response.headers.get("mcp-session-id") ?? undefined;
    return messageIn(response, id);
  };
  try {
    return await askForTools(send, { describe });
  } catch (error) {
    if (error.message === "sign-in") return { status: "sign-in" };
    const code = error.cause?.code ?? "";
    return {
      status: "failed",
      reason: /^HTTP \d{3}$/.test(error.message)
        ? error.message
        : code === "ENOTFOUND" || code === "EAI_AGAIN"
          ? "no such host"
          : /CERT|SSL|TLS/.test(code)
            ? "bad certificate"
            : error.name === "SyntaxError"
              ? "no MCP server"
              : "no answer",
    };
  }
}

/**
 * Fails when the containers have no way to the internet, since nothing they do
 * counts then, and when they have one to the machine, to the addresses of its
 * cloud or to each other.
 */
async function testNetwork(image) {
  await pull(image);
  const start = (name, script, detached = []) =>
    run(
      "docker",
      [
        ...["run", "--rm", ...detached, "--name", name, ...LIMITS],
        ...[image, "node", "-e", script],
      ],
      { timeout: 60_000 },
    );
  const listen = 'require("net").createServer().listen(8080)';
  await start("server-check-neighbour", listen, ["--detach"]);
  try {
    await start("server-check-network", `(${networkTest})()`);
  } finally {
    await run("docker", ["kill", "server-check-neighbour"]).catch(() => {});
  }
}

/** Runs in a container, on its own. */
async function networkTest() {
  const { connect } = await import("node:net");
  const { readFileSync } = await import("node:fs");
  for (const url of [
    "https://registry.npmjs.org/semver",
    "https://pypi.org/simple/pip/",
  ])
    if (!(await fetch(url)).ok) throw new Error(`No way to ${url}`);
  // The route to everywhere names the machine, as a number in hex.
  const [, , gateway] = readFileSync("/proc/net/route", "utf8")
    .split("\n")
    .map((line) => line.split("\t"))
    .find(([, destination]) => destination === "00000000");
  const machine = gateway.match(/../g).reverse();
  const closed = [
    [machine.map((byte) => Number.parseInt(byte, 16)).join("."), 22],
    ["169.254.169.254", 80],
    ["168.63.129.16", 80],
    ["server-check-neighbour", 8080],
  ];
  for (const [host, port] of closed)
    await new Promise((resolve, reject) => {
      const socket = connect({ host, port, timeout: 3000 });
      // The rules drop a packet without a word. A refusal is an answer.
      socket.on("timeout", () => resolve(socket.destroy()));
      for (const event of ["connect", "error"])
        socket.on(event, () => reject(new Error(`${host} answers`)));
    });
}

const [plansFile, shard, shards, resultsFile] = process.argv.slice(2);
if (!resultsFile) {
  console.error(
    "Usage: check.mjs <plans.json> <shard> <shards> <results.json>",
  );
  process.exit(2);
}
const plans = JSON.parse(fs.readFileSync(plansFile, "utf8")).filter(
  (_, index) => index % Number(shards) === Number(shard),
);
await testNetwork("node:24-bookworm");

const queue = [...plans];
const results = [];
async function work() {
  for (let plan = queue.shift(); plan; plan = queue.shift()) {
    const since = Date.now();
    const check = () =>
      (plan.url ? checkAddress : checkProgram)(plan).catch(() => ({
        status: "failed",
        reason: "no such package",
      }));
    let found = await check();
    // A second try, so that one bad moment of a network is no failure.
    if (
      AGAIN.test(found.reason) &&
      (plan.url || found.reason !== "no answer")
    ) {
      await pause(10_000);
      found = await check();
    }
    const { words = "", ...result } = found;
    results.push({
      slug: plan.slug,
      setup: plan.setup,
      at: new Date().toISOString(),
      ...result,
    });
    console.log(
      `${plan.slug}: ${result.status}`,
      result.tools ? `${result.tools.length} tools` : (result.reason ?? ""),
      `${seconds(since)}s`,
      forLog(words),
    );
  }
}
await Promise.all(Array.from({ length: AT_ONCE }, work));
fs.writeFileSync(resultsFile, JSON.stringify(results));
