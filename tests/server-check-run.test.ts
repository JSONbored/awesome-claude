import { execFile } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

import { askForTools, reasonFor } from "../scripts/server-check/session.mjs";
import { startPlan } from "../scripts/server-check/start-plan.mjs";
import { repoRoot } from "./helpers/registry-fixtures";

const run = promisify(execFile);
const script = (name: string) =>
  path.join(repoRoot, "scripts/server-check", name);
const plan = (server: object, more: object = {}) =>
  startPlan({
    category: "mcp",
    slug: "a",
    configSnippet: JSON.stringify({ mcpServers: { a: server } }),
    ...more,
  });

describe("startPlan", () => {
  it("runs a package as the listing's config does, with stand-ins", () => {
    expect(
      plan({
        command: "npx",
        args: ["-y", "@acme/mcp@latest", "--root", "/path/to/project"],
        env: {
          ACME_API_KEY: "${ACME_API_KEY}",
          ACME_URL: "<your-url>",
          AWS_REGION: "YOUR_REGION",
          MODE: "read-only",
          LOG_LEVEL: "ERROR",
          EXTRA: "",
          AWS_PROFILE: "default",
          HEADERS: "<json>",
          PROXY: "YOUR_PROXY (optional)",
        },
      }),
    ).toEqual({
      image: "node:24-bookworm",
      command: ["npx", "-y", "@acme/mcp@latest", "--root", "/tmp"],
      env: {
        ACME_API_KEY: "not-a-real-value-0123456789abcdef",
        ACME_URL: "https://example.com",
        AWS_REGION: "us-east-1",
        MODE: "read-only",
        LOG_LEVEL: "ERROR",
        HEADERS: "{}",
      },
    });
    expect(
      plan({
        command: "uvx",
        args: [
          ...["--with", "mcp<2", "--from", "acme[mcp]", "acme_mcp_server"],
          ...["--key=<api-key>", "--allow-dir=/Users/you/Documents"],
        ],
      })?.command,
    ).toEqual([
      ...["uvx", "--with", "mcp<2", "--from", "acme[mcp]", "acme_mcp_server"],
      "--key=not-a-real-value-0123456789abcdef",
      "--allow-dir=/tmp",
    ]);
  });

  it("runs an image without the listing's own Docker options", () => {
    expect(
      plan({
        command: "docker",
        args: [
          "run",
          "-i",
          "--rm",
          "-v",
          "/:/host",
          "--privileged=true",
          "-e",
          "ACME_TOKEN",
          "--env=MODE=dev",
          "ghcr.io/acme/mcp:1",
          "stdio",
        ],
      }),
    ).toEqual({
      image: "ghcr.io/acme/mcp:1",
      command: ["stdio"],
      env: {
        ACME_TOKEN: "not-a-real-value-0123456789abcdef",
        MODE: "dev",
      },
    });
    // The reader builds this one.
    expect(
      plan({ command: "docker", args: ["run", "-i", "acme:latest"] }),
    ).toBeUndefined();
  });

  it("takes the package of the install command for a bare program", () => {
    const acme = { command: "acme-mcp", args: ["serve"] };
    expect(plan(acme, { installCommand: "npm i -g acme" })?.command).toEqual([
      "npx",
      "-y",
      "-p",
      "acme",
      "acme-mcp",
      "serve",
    ]);
    expect(
      plan(acme, { installCommand: 'pip install "acme[mcp]==1.0"' })?.command,
    ).toEqual(["uvx", "--from", "acme[mcp]==1.0", "acme-mcp", "serve"]);
    expect(
      plan(
        { command: "python", args: ["-u", "-m", "acme"] },
        { installCommand: "pip install acme" },
      )?.command,
    ).toEqual(["uvx", "--from", "acme", "python", "-u", "-m", "acme"]);
    expect(plan(acme)).toBeUndefined();
  });

  it("calls an address that anybody can reach, also behind mcp-remote", () => {
    const url = "https://mcp.acme.dev/users/me/mcp";
    expect(plan({ type: "http", url })).toEqual({ url });
    expect(
      plan({ command: "npx", args: ["-y", "mcp-remote@latest", url] }),
    ).toEqual({ url });
    for (const other of [
      "http://localhost:3000/mcp",
      "http://127.0.0.1/mcp",
      "http://[::1]/mcp",
      "https://nas.local/mcp",
      "https://mcp.example.com/mcp",
      "https://<team>.acme.dev/mcp",
      "https://mcp.acme.dev/${TEAM}/mcp",
      "https://mcp.acme.dev/YOUR_TEAM/mcp",
      "ACME_MCP_URL",
    ])
      expect(plan({ type: "http", url: other }), other).toBeUndefined();
  });

  it("leaves out what needs the reader's own computer", () => {
    for (const server of [
      { command: "uv", args: ["--directory", "/path/to/acme", "run", "x.py"] },
      { command: "python", args: ["server.py"] },
      { command: "/Applications/Acme.app/mcp" },
      { command: "<project>/Library/acme-server" },
    ])
      for (const installCommand of [undefined, "pip install acme"])
        expect(
          plan(server, { installCommand }),
          JSON.stringify(server),
        ).toBeUndefined();
    expect(startPlan({ configSnippet: "Manual setup: ..." })).toBeUndefined();
  });

  it("knows how to start most of the listed servers", async () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "plans-"));
    const file = path.join(folder, "plans.json");
    await run("node", [script("plan.mjs"), file], { cwd: repoRoot });
    const plans = JSON.parse(fs.readFileSync(file, "utf8"));
    const listed = fs.readdirSync(path.join(repoRoot, "content/mcp")).length;
    expect(plans.length).toBeGreaterThan(listed / 2);
    for (const { slug, setup, url, image, command } of plans) {
      expect(setup, slug).toMatch(/^[0-9a-f]{12}$/);
      expect(Boolean(url), slug).toBe(!image);
      if (!url)
        expect(command.join(" "), slug).not.toMatch(/\$\{|<[^>]+>|YOUR_/);
    }
    fs.rmSync(folder, { recursive: true });
  });
});

describe("askForTools", () => {
  const session =
    (answers: Record<string, unknown[]>) => async (method: string) =>
      answers[method]?.shift();

  it("reads every page of tools and keeps only their names", async () => {
    const hello = { result: { serverInfo: { version: "1.2.0" } } };
    const [first, second] = [
      { name: "get_x", description: "Gets x.", inputSchema: {}, icons: ["i"] },
      { name: "list y" },
    ];
    expect(
      await askForTools(
        session({
          initialize: [hello],
          "tools/list": [
            { result: { tools: [first, second], nextCursor: "2" } },
            { result: { tools: [{ name: "get_x" }, { name: "z.z" }] } },
          ],
        }),
      ),
    ).toEqual({
      status: "ok",
      tools: ["get_x", "z.z"],
      size:
        '[["get_x","Gets x.",{}],["list y",null,null]]'.length +
        '[["get_x",null,null],["z.z",null,null]]'.length,
      version: "1.2.0",
    });
  });

  it("tells a server without tools and one that refuses", async () => {
    for (const answer of [
      { result: { tools: [] } },
      { error: { code: -32601, message: "Method not found" } },
    ])
      expect(
        await askForTools(
          session({ initialize: [{ result: {} }], "tools/list": [answer] }),
        ),
      ).toEqual({ status: "starts" });
    // Half a list is none.
    expect(
      await askForTools(
        session({
          initialize: [{ result: {} }],
          "tools/list": [
            { result: { tools: [{ name: "a" }], nextCursor: "2" } },
            { error: { code: -32000, message: "Sign in" } },
          ],
        }),
      ),
    ).toEqual({ status: "failed", reason: "refused", words: "Sign in" });
    expect(
      await askForTools(session({ initialize: [{ error: { message: "x" } }] })),
    ).toEqual({ status: "failed", reason: "refused", words: "x" });
  });

  it("takes a reason from the last words of a program", () => {
    for (const [words, reason] of [
      ["npm error code E404", "no such package"],
      ["getaddrinfo EAI_AGAIN registry.npmjs.org", "no network"],
      [
        "Error: ACME_API_KEY environment variable is required",
        "wants a real key",
      ],
      ["usage: acme [-h] --path PATH", "wants an argument"],
      ["npm warn deprecated @secretlint/rule: old\nKilled", "stopped"],
      ["ModuleNotFoundError: No module named 'mcp.token'", "broken package"],
      [`Downloaded tokenizers${"\n".repeat(700)}Killed`, "stopped"],
      ["Segmentation fault", "stopped"],
    ])
      expect(reasonFor(words), words).toBe(reason);
  });
});

// A server that speaks over stdin and stdout, one that calls a web address, and
// a `docker` that starts the program without a container.
const SERVER = `
const answer = (id, result) => console.log(JSON.stringify({ jsonrpc: "2.0", id, result }));
console.log("Server is ready");
require("node:readline").createInterface({ input: process.stdin }).on("line", (line) => {
  const { id, method } = JSON.parse(line);
  if (method === "initialize") answer(id, { serverInfo: { version: process.env.VERSION } });
  if (method === "tools/list") answer(id, { tools: [{ name: "get_x" }] });
});`;
const DOCKER = `#!/usr/bin/env node
const { appendFileSync } = require("node:fs");
const { spawn } = require("node:child_process");
const args = process.argv.slice(2);
appendFileSync(process.env.CALLS, JSON.stringify(args) + "\\n");
if (args[0] === "pull") process.exit(args.at(-1) === "acme/gone" ? 1 : 0);
if (args[0] !== "run" || args.includes("-e")) { if (args.includes("server-check-network")) new Function(args.at(-1)); process.exit(0); }
const image = args.findIndex((arg) => arg === "acme/mcp");
const env = Object.fromEntries(args.flatMap((arg, at) => (args[at - 1] === "--env" ? [arg.split(/=(.*)/s).slice(0, 2)] : [])));
if (env.VERSION === "none") { console.error("::error::set ACME_API_KEY\\n"); process.exit(1); }
spawn(process.execPath, args.slice(image + 1), { stdio: "inherit", env: { ...process.env, ...env } });
`;

describe("check.mjs", () => {
  it("asks programs and addresses, and writes down only what it needs", async () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "check-"));
    const at = (name: string) => path.join(folder, name);
    fs.writeFileSync(at("docker"), DOCKER, { mode: 0o755 });
    fs.writeFileSync(at("server.cjs"), SERVER);
    const site = http
      .createServer((request, response) => {
        if (request.url === "/private") return response.writeHead(401).end();
        if (request.url === "/blocked") return response.writeHead(403).end();
        let body = "";
        request.on("data", (part) => (body += part));
        request.on("end", () => {
          const { id, method } = JSON.parse(body);
          if (id === undefined) return response.writeHead(202).end();
          const session = { "mcp-session-id": "s1" };
          if (method === "initialize")
            return response
              .writeHead(200, {
                "content-type": "application/json",
                ...session,
              })
              .end(JSON.stringify({ jsonrpc: "2.0", id, result: {} }));
          if (request.headers["mcp-session-id"] !== "s1")
            return response.writeHead(400).end();
          // An answer in a stream that stays open.
          response
            .writeHead(200, { "content-type": "text/event-stream" })
            .write(
              `: hello\n\nevent: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id, result: { tools: [{ name: "web_x" }] } })}\n\n`,
            );
        });
      })
      .listen(0, "127.0.0.1");
    await new Promise((resolve) => site.once("listening", resolve));
    const web = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
    const program = { image: "acme/mcp", command: [at("server.cjs")] };
    fs.writeFileSync(
      at("plans.json"),
      JSON.stringify([
        { slug: "works", setup: "a", ...program, env: { VERSION: "1.0.0" } },
        { slug: "stops", setup: "b", ...program, env: { VERSION: "none" } },
        { slug: "open", setup: "c", url: `${web}/mcp` },
        { slug: "private", setup: "d", url: `${web}/private` },
        { slug: "blocked", setup: "e", url: `${web}/blocked` },
      ]),
    );
    const { stdout } = await run(
      "node",
      [script("check.mjs"), at("plans.json"), "0", "1", at("results.json")],
      {
        env: {
          ...process.env,
          PATH: `${folder}:${process.env.PATH}`,
          CALLS: at("calls"),
        },
      },
    );
    site.closeAllConnections();
    site.close();
    const results = JSON.parse(fs.readFileSync(at("results.json"), "utf8")).map(
      ({ at, ...result }: { at: string; setup: string }) => {
        expect(Date.now() - Date.parse(at)).toBeLessThan(60_000);
        return result;
      },
    );
    expect(
      results.sort((a: { setup: string }, b: { setup: string }) =>
        a.setup.localeCompare(b.setup),
      ),
    ).toEqual([
      {
        slug: "works",
        setup: "a",
        status: "ok",
        tools: ["get_x"],
        size: '[["get_x",null,null]]'.length,
        version: "1.0.0",
      },
      {
        slug: "stops",
        setup: "b",
        status: "failed",
        reason: "wants a real key",
      },
      {
        slug: "open",
        setup: "c",
        status: "ok",
        tools: ["web_x"],
        size: '[["web_x",null,null]]'.length,
      },
      { slug: "private", setup: "d", status: "sign-in" },
      { slug: "blocked", setup: "e", status: "failed", reason: "HTTP 403" },
    ]);
    // What a program prints cannot give the job a command.
    expect(stdout).toContain("set ACME_API_KEY");
    expect(stdout).not.toContain("::");
    // Every container has all limits.
    const starts = fs
      .readFileSync(at("calls"), "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line).join(" "))
      .filter((call) => call.startsWith("run "));
    // Two test the network.
    expect(starts).toHaveLength(4);
    for (const call of starts)
      for (const limit of [
        "--rm",
        "--network server-check",
        "--memory 1500m",
        "--pids-limit 300",
        "--cap-drop ALL",
        "--security-opt no-new-privileges",
        "--user 1000:1000",
      ])
        expect(call).toContain(limit);
    fs.rmSync(folder, { recursive: true });
  });
});

it("gives the job that runs other people's programs no right and no secret", () => {
  const file = path.join(
    repoRoot,
    ".github/workflows/scheduled-server-checks.yml",
  );
  const workflow = parse(fs.readFileSync(file, "utf8"));
  expect(Object.keys(workflow.on)).toEqual(["schedule", "workflow_dispatch"]);
  const { check, ...others } = workflow.jobs;
  expect(check.permissions).toEqual({});
  expect(JSON.stringify(check)).not.toMatch(/secrets|github\.token|cache":"/);
  for (const job of Object.values(others))
    expect(JSON.stringify(job)).not.toContain("check.mjs");
  for (const [name, { steps }] of Object.entries<{
    steps: { uses?: string; with?: Record<string, unknown> }[];
  }>(workflow.jobs))
    for (const step of steps)
      if (step.uses?.startsWith("actions/checkout@"))
        expect(step.with?.["persist-credentials"], name).toBe(false);
});
