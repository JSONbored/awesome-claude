import { describe, expect, it } from "vitest";

import {
  FRESHNESS_ISSUE_TITLE,
  ENDPOINT_PROBE,
  classifyPackage,
  classifyReadme,
  classifyResponse,
  endNotice,
  entryTargets,
  isCheckableUrl,
  isImplausible,
  renderFreshnessReport,
  saysGone,
  summarizeFreshness,
  targetUrl,
} from "../scripts/lib/entry-freshness.mjs";

const config = (mcpServers: unknown) => JSON.stringify({ mcpServers });

describe("isCheckableUrl", () => {
  it.each([
    "https://example.dev/docs",
    "https://sub.example.dev:8443/a?b=c",
    "https://8.8.8.8/",
  ])("accepts %s", (url) => expect(isCheckableUrl(url)).toBe(true));

  it.each([
    "",
    "not a url",
    "http://example.dev",
    "https://user:pass@example.dev",
    "https://localhost/mcp",
    "https://intranet/mcp",
    "https://printer.local",
    "https://svc.internal/x",
    "https://[::1]/",
    "https://127.0.0.1/",
    "https://10.1.2.3/",
    "https://0.0.0.0/",
    "https://169.254.169.254/latest",
    "https://172.20.0.1/",
    "https://192.168.1.1/",
    "https://example.com/mcp",
    "https://api.vendor.dev/<your-id>",
    "https://api.vendor.dev/{id}",
    "https://api.vendor.dev/YOUR_KEY",
    "https://api.vendor.dev/${TOKEN}",
    "https://ACCOUNT.snowflakecomputing.com/api/v2/mcp-servers/x",
    "https://mcp.vendor.dev/mcp/CONNECTION_ID",
    "https://api.vendor.dev/v1/SERVER_NAME/mcp",
    "https://TENANT/mcp",
    "/downloads/skill.zip",
  ])("refuses %s", (url) => expect(isCheckableUrl(url)).toBe(false));
});

describe("entryTargets", () => {
  it("collects links, the install package and remote endpoints once each", () => {
    const targets = entryTargets({
      category: "mcp",
      repoUrl: "https://github.com/acme/server",
      documentationUrl: " https://docs.acme.dev/mcp ",
      websiteUrl: "http://acme.dev",
      downloadUrl: "/downloads/acme.zip",
      installCommand: "claude mcp add acme -- npx -y @acme/server@1.2.3",
      configSnippet: config({
        local: { command: "npx", args: ["-y", "@acme/server@1.2.3"] },
        remote: { type: "http", url: "https://mcp.acme.dev/mcp" },
        loop: { type: "http", url: "http://127.0.0.1:8080/mcp" },
        junk: "nope",
      }),
    });
    expect(targets).toEqual([
      { kind: "link", field: "repoUrl", url: "https://github.com/acme/server" },
      {
        kind: "link",
        field: "documentationUrl",
        url: "https://docs.acme.dev/mcp",
      },
      {
        kind: "npm",
        field: "configSnippet",
        name: "@acme/server",
        version: "1.2.3",
      },
      {
        kind: "endpoint",
        field: "configSnippet",
        url: "https://mcp.acme.dev/mcp",
      },
      {
        kind: "readme",
        field: "repoUrl",
        url: "https://raw.githubusercontent.com/acme/server/HEAD/README.md",
      },
    ]);
  });

  it("asks a project for its end only where an entry lists it and says nothing", () => {
    const readme = (entry: object) =>
      entryTargets({
        category: "mcp",
        repoUrl: "https://github.com/acme/server/tree/main/a",
        ...entry,
      }).filter(({ kind }: { kind: string }) => kind === "readme").length;
    expect(readme({})).toBe(1);
    expect(readme({ category: "agents" })).toBe(0);
    expect(readme({ repoUrl: undefined })).toBe(0);
    expect(readme({ description: "No longer maintained since 2026." })).toBe(0);
    expect(readme({ body: "The local server\nis deprecated." })).toBe(0);
    expect(readme({ body: "The repository is not archived." })).toBe(1);
    expect(readme({ body: "It lists deprecated APIs." })).toBe(1);
    expect(readme({ body: "Acme has deprecated that package." })).toBe(0);
  });

  it("reads uvx packages, package flags and unpinned specs", () => {
    const pkg = (installCommand: string) =>
      entryTargets({ category: "skills", installCommand });
    expect(pkg("uvx acme-mcp==2.0.1")).toEqual([
      {
        kind: "pypi",
        field: "installCommand",
        name: "acme-mcp",
        version: "2.0.1",
      },
    ]);
    expect(pkg("uvx --from acme-mcp[cli]@0.3 acme")[0]).toMatchObject({
      name: "acme-mcp",
      version: "0.3",
    });
    expect(pkg("npx -y acme-mcp@latest")[0]).toMatchObject({
      kind: "npm",
      name: "acme-mcp",
      version: "",
    });
    expect(pkg("npx -y acme-mcp -- --flag")[0]).toMatchObject({ version: "" });
    expect(pkg("npx -y -p acme-tools acme")[0]).toMatchObject({
      name: "acme-tools",
    });
    expect(pkg("npx -- acme-mcp@1.0.0-beta.1")[0]).toMatchObject({
      version: "1.0.0-beta.1",
    });
  });

  it("skips what it cannot name as a registry package", () => {
    const pkg = (installCommand: string) =>
      entryTargets({ category: "skills", installCommand }).filter(
        (target) => target.kind !== "link",
      );
    for (const command of [
      "",
      "pip install acme",
      "npx",
      "npx -y",
      "npx -y github:acme/server",
      "npx -y https://acme.dev/server.tgz",
      "npx -y ./local",
      "npx -y Bad_Name!",
      "uvx bad!name",
      "uvx --from",
    ])
      expect(pkg(command)).toEqual([]);
    expect(
      entryTargets({
        category: "mcp",
        configSnippet: config({ a: { command: "node", args: ["server.js"] } }),
      }),
    ).toEqual([]);
    expect(
      entryTargets({ category: "mcp", configSnippet: config(["x"]) }),
    ).toEqual([]);
    expect(entryTargets({ category: "mcp", configSnippet: "prose" })).toEqual(
      [],
    );
    // A remote URL in a hook's config is not an MCP endpoint.
    expect(
      entryTargets({
        category: "hooks",
        configSnippet: config({ a: { url: "https://mcp.acme.dev/mcp" } }),
      }),
    ).toEqual([]);
  });
});

describe("the repositories in commands", () => {
  const repos = (fields: Record<string, unknown>) =>
    entryTargets({ category: "mcp", slug: "demo", ...fields })
      .filter((target) => target.kind === "link")
      .map((target) => target.url);

  it.each([
    "git clone https://github.com/acme/tool.git && cd tool && npm install",
    "git clone git@github.com:acme/tool.git",
    "npx -y github:acme/tool",
    "uvx --from git+https://github.com/acme/tool@v1.2.0 tool",
    "curl -fsSL https://raw.githubusercontent.com/acme/tool/main/install.sh | sh",
    "npx skills add acme/tool --skill demo",
    "claude plugin install demo --marketplace acme/tool",
    "/plugin marketplace add acme/tool",
  ])("finds the one in %s", (installCommand) => {
    expect(repos({ installCommand })).toEqual(["https://github.com/acme/tool"]);
  });

  it.each([
    ["brew install acme/kit/tool", "acme/homebrew-kit"],
    ["brew install --cask acme/kit/tool", "acme/homebrew-kit"],
    ["brew tap acme/kit && brew install tool", "acme/homebrew-kit"],
    ["brew tap acme/homebrew-kit", "acme/homebrew-kit"],
    // An address of its own takes the place of the usual name.
    ["brew tap acme/kit https://github.com/acme/tool.git", "acme/tool"],
  ])("finds the Homebrew tap in %s", (installCommand, repo) => {
    expect(repos({ installCommand })).toEqual([`https://github.com/${repo}`]);
  });

  it("leaves a formula of Homebrew itself alone", () => {
    expect(repos({ installCommand: "brew install jq" })).toEqual([]);
  });

  it("reads what a reader has to install first", () => {
    const prerequisites = [
      "The tool, from `brew install acme/kit/tool`, `brew tap acme/more`.",
      "A clone of https://github.com/acme/data.",
      "A bucket (`scoop bucket add acme https://github.com/acme/bucket`), www.github.com/acme/web, too.",
      "Rights as in https://docs.github.com/en/actions and https://api.github.com/repos/x",
    ];
    expect(repos({ prerequisites })).toEqual([
      "https://github.com/acme/data",
      "https://github.com/acme/bucket",
      "https://github.com/acme/web",
      "https://github.com/acme/homebrew-kit",
      "https://github.com/acme/homebrew-more",
    ]);
  });

  it("looks into configs too, and leaves other addresses alone", () => {
    const configSnippet =
      '{ "command": "uvx", "args": ["--from", "git+https://github.com/acme/tool", "tool"] }';
    expect(repos({ configSnippet })).toEqual(["https://github.com/acme/tool"]);
    expect(
      repos({
        installCommand:
          "npx skills add https://heyclau.de/entry/skills/demo && npx -y @acme/tool",
      }),
    ).toEqual([]);
  });

  it("asks for the people behind an entry", () => {
    expect(
      repos({
        authorProfileUrl: "https://github.com/ann",
        submittedByUrl: "https://github.com/bob",
      }),
    ).toEqual(["https://github.com/ann", "https://github.com/bob"]);
  });
});

describe("targetUrl", () => {
  it("builds registry URLs and passes links through", () => {
    expect(targetUrl({ kind: "npm", name: "@acme/server" })).toBe(
      "https://registry.npmjs.org/@acme%2Fserver",
    );
    expect(targetUrl({ kind: "pypi", name: "acme-mcp" })).toBe(
      "https://pypi.org/pypi/acme-mcp/json",
    );
    expect(targetUrl({ kind: "link", url: "https://acme.dev" })).toBe(
      "https://acme.dev",
    );
  });
});

describe("placeholders and real capitals", () => {
  it.each([
    "https://github.com/acme/tool/blob/main/LICENSE",
    "https://github.com/acme/tool/blob/main/README.md",
    "https://github.com/wgpsec/ENScan_GO",
    "https://github.com/acme/tool/blob/main/docs/MCP_SETUP.md",
    "https://docs.vendor.dev/API",
  ])("still checks %s", (url) => expect(isCheckableUrl(url)).toBe(true));
});

describe("runner flags that take a value", () => {
  const pkg = (installCommand: string) =>
    entryTargets({ category: "mcp", installCommand }).filter(
      (target) => target.kind !== "link",
    );

  it("does not read a flag's value as the package", () => {
    expect(pkg("uvx --python 3.13 acme-mcp")[0]).toMatchObject({
      kind: "pypi",
      name: "acme-mcp",
    });
    expect(pkg("uvx -p 3.12 --with httpx acme-mcp==1.2.0")[0]).toMatchObject({
      name: "acme-mcp",
      version: "1.2.0",
    });
    expect(pkg("npx --registry https://r.acme.dev acme-mcp")[0]).toMatchObject({
      kind: "npm",
      name: "acme-mcp",
    });
    // A git source is not a registry package, whatever precedes it.
    expect(
      pkg("uvx --python 3.13 --from git+https://github.com/acme/tool@abc tool"),
    ).toEqual([]);
    expect(pkg("uvx --python")).toEqual([]);
  });
});

describe("saysGone and the endpoint probe", () => {
  it("is true only for answers that mean gone", () => {
    expect(saysGone({ status: 404 })).toBe(true);
    expect(saysGone({ status: 410 })).toBe(true);
    expect(saysGone({ errorCode: "ENOTFOUND" })).toBe(true);
    expect(saysGone({ status: 405 })).toBe(false);
    expect(saysGone({ errorCode: "TimeoutError" })).toBe(false);
    expect(saysGone()).toBe(false);
  });

  it("asks an endpoint the protocol's first message", () => {
    expect(ENDPOINT_PROBE.method).toBe("POST");
    expect(ENDPOINT_PROBE.headers.accept).toBe(
      "application/json, text/event-stream",
    );
    expect(JSON.parse(ENDPOINT_PROBE.body)).toMatchObject({
      jsonrpc: "2.0",
      method: "initialize",
    });
  });
});

describe("classifyResponse", () => {
  const link = { kind: "link" };
  const endpoint = { kind: "endpoint" };

  it("calls only gone resources broken", () => {
    expect(classifyResponse(link, { status: 404 })).toEqual({
      state: "broken",
      detail: "HTTP 404",
    });
    expect(classifyResponse(endpoint, { status: 410 }).state).toBe("broken");
    expect(classifyResponse(link, { errorCode: "ENOTFOUND" })).toEqual({
      state: "broken",
      detail: "host does not resolve",
    });
  });

  it("treats blocks, limits, timeouts and server errors as unknown", () => {
    for (const status of [401, 403, 429, 500, 503, 530])
      expect(classifyResponse(link, { status })).toEqual({
        state: "unknown",
        detail: `HTTP ${status}`,
      });
    expect(classifyResponse(link, { errorCode: "TimeoutError" })).toEqual({
      state: "unknown",
      detail: "TimeoutError",
    });
    expect(classifyResponse(link)).toEqual({
      state: "unknown",
      detail: "no response",
    });
    expect(classifyResponse(endpoint, { status: 500 }).state).toBe("unknown");
  });

  it("accepts success, and sign-in or method refusals from an endpoint", () => {
    expect(classifyResponse(link, { status: 200 }).state).toBe("ok");
    expect(classifyResponse(link, { status: 304 }).state).toBe("ok");
    for (const status of [400, 401, 403, 405, 406, 415, 422])
      expect(classifyResponse(endpoint, { status }).state).toBe("ok");
    expect(classifyResponse(endpoint, { status: 429 }).state).toBe("unknown");
  });
});

describe("the page of an npm package", () => {
  const targets = (packageUrl: string, more = {}) =>
    entryTargets({ category: "mcp", slug: "demo", packageUrl, ...more });

  it("is asked at the registry, because the site refuses programs", () => {
    for (const [page, name] of [
      ["https://www.npmjs.com/package/acme", "acme"],
      ["https://npmjs.com/package/@acme/server/", "@acme/server"],
    ])
      expect(targets(page)).toEqual([
        { kind: "npm", field: "packageUrl", name, version: "" },
      ]);
    expect(targets("https://pypi.org/project/acme/")).toEqual([
      {
        kind: "link",
        field: "packageUrl",
        url: "https://pypi.org/project/acme/",
      },
    ]);
  });

  it("is asked once if the setup runs the same package", () => {
    const installCommand = "npx -y acme";
    expect(
      targets("https://www.npmjs.com/package/acme", { installCommand }),
    ).toHaveLength(1);
  });
});

describe("a repository that has moved", () => {
  const state = (from: string, to: string) =>
    classifyResponse(
      { kind: "link", field: "repoUrl", url: from },
      { status: 200, url: to },
    );

  it("is broken under its old owner, because the name can go to somebody else", () => {
    expect(
      state(
        "https://github.com/old/tool/tree/main/server",
        "https://github.com/new/tool/tree/main/server",
      ),
    ).toEqual({
      state: "broken",
      detail:
        "moved to new/tool, and the old owner's name can go to somebody else",
    });
  });

  it.each([
    ["https://github.com/acme/tool", "https://github.com/Acme/tool"],
    // The owner has renamed it, and still holds the old name.
    ["https://github.com/acme/tool", "https://github.com/acme/new-tool"],
    ["https://github.com/acme/tool", "https://acme.example/tool"],
    ["https://github.com/ann", "https://github.com/ann"],
    ["https://docs.example.org/a/b", "https://docs.example.org/c/d"],
  ])("is fine from %s to %s", (from, to) => {
    expect(state(from, to).state).toBe("ok");
  });
});

describe("the README of a project", () => {
  it("has a notice at its top if the project has ended or moved", () => {
    for (const line of [
      "> **This repository is deprecated.** Use [ours](https://a.dev).",
      "> This local (stdio) server is no longer maintained. Use the remote one.",
      "This project has been archived and is no longer actively maintained.",
      "> This repository has moved to [a/b](https://github.com/a/b).",
      "# [DEPRECATED] Acme MCP Server",
      "**Subject:** Deprecation Notice: Acme is moving",
      "Status: deprecated",
      "This project moved to a/b.",
      "It is no longer recommended for new development.",
    ])
      expect(endNotice(`# Acme\n\n${line}\n`), line).toBeTruthy();
    for (const line of [
      "This repo is **not** being deprecated.",
      "- `old_tool`: *(deprecated, use `new_tool`)*",
      "- **Deprecated: `?profile=`.** It still works.",
      "> Installation via npm is deprecated. Use the installer.",
      "This repo is a community fork of the archived Acme repo.",
      "The classic framework has moved to a/b. It is still maintained.",
      "### Archived",
      "This MCP server lets you search archived messages.",
      "This plugin finds deprecated APIs in your code.",
      "This server supports the deprecated SSE transport.",
    ])
      expect(endNotice(line), line).toBeUndefined();
    expect(
      endNotice(`${"text\n".repeat(80)}This project is deprecated.`),
    ).toBeUndefined();
  });

  it("is a finding with the words of the notice", () => {
    const text = "> This server is deprecated. Ask [@a](https://a.dev).";
    expect(classifyReadme({ status: 200, text })).toEqual({
      state: "ended",
      detail: "This server is deprecated. Ask @a.",
    });
    expect(classifyReadme({ status: 200, text: "# A" }).state).toBe("ok");
    // Some projects have it under another name.
    expect(classifyReadme({ status: 404 }).state).toBe("ok");
    expect(classifyReadme({ status: 503 }).state).toBe("unknown");
    expect(classifyReadme().state).toBe("unknown");

    const target = {
      kind: "readme",
      field: "repoUrl",
      url: "https://raw.githubusercontent.com/a/b/HEAD/README.md",
    };
    const summary = summarizeFreshness([
      {
        category: "mcp",
        slug: "a",
        target,
        ...classifyReadme({ status: 200, text }),
      },
    ]);
    expect(summary.counts.ended).toBe(1);
    expect(renderFreshnessReport(summary)).toMatch(
      /## The project says that it has ended[^]*`mcp\/a`[^]*`This server is deprecated\. Ask @a\.`/,
    );
  });
});

describe("classifyPackage", () => {
  const npm = (version: string) => ({ kind: "npm", name: "acme", version });
  const record = {
    versions: { "1.0.0": {}, "1.1.0": {} },
    "dist-tags": { latest: "1.1.0" },
  };

  it("checks an npm pin against the published versions", () => {
    expect(classifyPackage(npm("1.1.0"), record)).toEqual({
      state: "ok",
      detail: "",
      latest: "1.1.0",
    });
    expect(classifyPackage(npm("1.0.0"), record)).toEqual({
      state: "outdated",
      detail: "latest is 1.1.0",
      latest: "1.1.0",
    });
    expect(classifyPackage(npm("9.9.9"), record)).toEqual({
      state: "broken",
      detail: "version 9.9.9 is not published",
      latest: "1.1.0",
    });
    expect(classifyPackage(npm(""), record).state).toBe("ok");
    expect(
      classifyPackage(npm("1.0.0"), { versions: { "1.0.0": {} } }).state,
    ).toBe("ok");
  });

  it("keeps quiet about a pin that stays on purpose until something changes", () => {
    const pin = { kind: "npm", name: "bb-browser", version: "0.11.6" };
    const state = (latest: string, own: object | null = {}, target = pin) =>
      classifyPackage(target, {
        versions: {
          "0.11.5": {},
          ...(own && { "0.11.6": own }),
          [latest]: {},
        },
        "dist-tags": { latest },
      }).state;
    expect(state("0.14.2")).toBe("ok");
    expect(state("0.15.0")).toBe("outdated");
    expect(state("0.14.2", { deprecated: "Do not use." })).toBe("outdated");
    expect(state("0.14.2", null)).toBe("broken");
    expect(state("0.14.2", {}, { ...pin, version: "0.11.5" })).toBe("outdated");
  });

  it("checks a PyPI pin and gives up on an empty record", () => {
    const pypi = { kind: "pypi", name: "acme", version: "2.0.0" };
    expect(
      classifyPackage(pypi, {
        releases: { "2.0.0": [], "2.1.0": [] },
        info: { version: "2.1.0" },
      }).state,
    ).toBe("outdated");
    expect(classifyPackage(pypi, { releases: { "2.0.0": [] } }).state).toBe(
      "ok",
    );
    for (const empty of [null, {}, { releases: {} }])
      expect(classifyPackage(pypi, empty)).toEqual({
        state: "unknown",
        detail: "registry record has no versions",
      });
    expect(classifyPackage(npm("1.0.0"), undefined).state).toBe("unknown");
  });
});

describe("summarizeFreshness and renderFreshnessReport", () => {
  const result = (
    slug: string,
    state: string,
    target: object,
    detail = "",
  ) => ({
    category: "mcp",
    slug,
    target,
    state,
    detail,
  });
  const results = [
    result(
      "b",
      "broken",
      { kind: "link", field: "repoUrl", url: "https://b.dev" },
      "HTTP 404",
    ),
    result(
      "a",
      "broken",
      { kind: "npm", field: "installCommand", name: "a|pkg", version: "1.0.0" },
      "version 1.0.0 is not published",
    ),
    result(
      "a",
      "outdated",
      { kind: "pypi", field: "configSnippet", name: "a", version: "" },
      "latest is 2",
    ),
    result(
      "a",
      "unknown",
      { kind: "endpoint", field: "configSnippet", url: "https://a.dev/mcp" },
      "HTTP 503",
    ),
    result("c", "ok", {
      kind: "link",
      field: "websiteUrl",
      url: "https://c.dev",
    }),
  ];

  it("counts states and sorts findings by entry", () => {
    const summary = summarizeFreshness(results);
    expect(summary).toMatchObject({
      entries: 3,
      checked: 5,
      counts: { ok: 1, broken: 2, outdated: 1, unknown: 1 },
    });
    expect(summary.broken.map((row) => row.entry)).toEqual(["mcp/a", "mcp/b"]);
    expect(summary.broken[0].what).toBe("npm a|pkg@1.0.0");
    expect(summary.outdated[0].what).toBe("pypi a");
    expect(summary.unknown[0].what).toBe("https://a.dev/mcp");
  });

  it("names the people last, because one of them can be behind many entries", () => {
    const profile = (slug: string) =>
      result(
        slug,
        "broken",
        {
          kind: "link",
          field: "submittedByUrl",
          url: "https://github.com/gone",
        },
        "HTTP 404",
      );
    const summary = summarizeFreshness([profile("a"), ...results]);
    expect(summary.broken.map((row) => row.field)).toEqual([
      "installCommand",
      "repoUrl",
      "submittedByUrl",
    ]);
  });

  it("renders both sections, escapes pipes and truncates long tables", () => {
    const summary = summarizeFreshness(results);
    const report = renderFreshnessReport(summary, { date: "2026-12-16" });
    expect(report).toContain(
      "Checked 5 resources across 3 entries on 2026-12-16.",
    );
    expect(report).toContain("- Broken: 2");
    expect(report).toContain("## Broken");
    expect(report).toContain("## Pinned to an older version");
    expect(report).toContain("npm a\\|pkg@1.0.0");
    expect(report).not.toContain("https://a.dev/mcp");
    expect(renderFreshnessReport(summary, { limit: 1 })).toContain(
      "…and 1 more in the JSON report.",
    );
    const clean = renderFreshnessReport(summarizeFreshness([results[4]]));
    expect(clean).toContain("Checked 1 resources across 1 entries.");
    expect(clean).not.toContain("##");
    expect(FRESHNESS_ISSUE_TITLE).toBe("Entry freshness report");
  });

  it("flags a run where the runner, not the entries, is broken", () => {
    const run = (broken: number, checked: number) =>
      isImplausible({ checked, counts: { broken } } as never);
    expect(run(5, 20)).toBe(true);
    expect(run(4, 20)).toBe(false);
    expect(run(10, 19)).toBe(false);
  });
});
