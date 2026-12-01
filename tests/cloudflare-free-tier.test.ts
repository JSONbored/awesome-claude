// Every Cloudflare config in this repo must run on Workers Free and add no charge.
//
// heyclau.de runs on the Workers Free plan, and the account stays there with nothing billed. Removing the
// submission gate (#5944) deleted the last config here that bound a billed object, its R2 buckets; nothing
// stopped the next config from declaring one again. This test is that stop. The required validate-web lane runs
// it, and a change to any Wrangler config in the repo routes a PR to that lane (scripts/ci/classify-pr-changes.mjs);
// the coverage job runs it with the rest of the suite on every code change.
//
// WHAT IT READS (its reach, as a floor). Every wrangler.json, wrangler.jsonc and wrangler.toml git tracks or
// would track, including named variants, and every Wrangler config a workflow under .github/ writes from a
// `cat > ...wrangler*.json <<TAG` heredoc. Each is parsed by the reader of the wrangler that deploys apps/web, so
// this sees what `wrangler deploy` would. Inside a config it checks the top level, every `env.<name>` block and
// every `previews` block. A config assembled any other way at run time is not read.
//
// WHAT IT REFUSES is REFUSED below, each entry with the reason Cloudflare's docs give. What it deliberately
// keeps: D1, KV, Queues, Vectorize, Hyperdrive, Browser Run, Workers AI, Workflows, rate limiting,
// SQLite-backed Durable Objects and Smart Placement all carry a Workers Free allowance, and on Free a request
// past it fails rather than being billed.
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";

import { describe, expect, it } from "vitest";

import { repoRoot } from "./helpers/registry-fixtures";

type Scope = Record<string, unknown>;
type Refusal = {
  file: string;
  environment: string;
  key: string;
  reason: string;
};
type WranglerConfig = { file: string; config: unknown };
type Rule = {
  key: string;
  reason: string;
  refuses: (scope: Scope) => string[];
};

// wrangler's raw reader: the parse `wrangler deploy --config <file>` starts from, with wrangler's own TOML and
// JSONC parsers. wrangler is apps/web's dependency, so it is resolved from there.
const { experimental_readRawConfig: readRawConfig } = createRequire(
  join(repoRoot, "apps/web/package.json"),
)("wrangler") as {
  experimental_readRawConfig: (args: { config: string }) => {
    rawConfig: unknown;
  };
};

const WRANGLER_CONFIG = /^wrangler(?:\.[\w-]+)*\.(?:json|jsonc|toml)$/;
const GITHUB_YAML = /^\.github\/.+\.ya?ml$/;
/** `cat > "<path>/wrangler*.json" <<'TAG'` ... `TAG`, quoted or bare target, as a workflow `run:` block writes it. */
const HEREDOC_CONFIG =
  /cat\s*>\s*(?:"([^"\n]*wrangler[^"\n/]*\.(?:json|jsonc|toml))"|([^\s"]*wrangler[^\s"/]*\.(?:json|jsonc|toml)))\s*<<-?\s*(['"]?)(\w+)\3[^\n]*\n([\s\S]*?)\n[ \t]*\4[ \t]*(?=\n|$)/g;

const KV_DURABLE_OBJECT =
  "A key-value-backed Durable Object needs Workers Paid; Workers Free runs SQLite-backed ones only, declared with " +
  "new_sqlite_classes (developers.cloudflare.com/durable-objects/platform/pricing/).";
const TAIL_WORKERS =
  "Tail Workers are available on Workers Paid and Enterprise only (developers.cloudflare.com/workers/observability/logs/tail-workers/).";

function isRecord(value: unknown): value is Scope {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Declared with something in it: an empty list or block creates nothing. */
function declared(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0;
  if (isRecord(value)) return Object.keys(value).length > 0;
  return value !== undefined && value !== null && value !== false;
}

function bindingRule(key: string, reason: string): Rule {
  return {
    key,
    reason,
    refuses: (scope) => (declared(scope[key]) ? [key] : []),
  };
}

/** Each Workers Paid-only or billed setting, with the reason from Cloudflare's docs. */
const REFUSED: readonly Rule[] = [
  bindingRule(
    "containers",
    "Containers run on Workers Paid only; Workers Free has no Containers allowance (developers.cloudflare.com/containers/platform/pricing/).",
  ),
  {
    key: "migrations[].new_classes",
    reason: KV_DURABLE_OBJECT,
    refuses: (scope) =>
      Array.isArray(scope.migrations)
        ? scope.migrations.flatMap((migration: unknown, index) =>
            isRecord(migration) && declared(migration.new_classes)
              ? [`migrations[${index}].new_classes`]
              : [],
          )
        : [],
  },
  {
    // The declarative form of the same choice: `exports.<Class>.storage` replaces the migrations array.
    key: "exports.<class>.storage",
    reason: KV_DURABLE_OBJECT,
    refuses: (scope) =>
      isRecord(scope.exports)
        ? Object.entries(scope.exports).flatMap(([name, entry]) =>
            isRecord(entry) && entry.storage === "legacy-kv"
              ? [`exports.${name}.storage`]
              : [],
          )
        : [],
  },
  bindingRule(
    "r2_buckets",
    "R2 bills storage and operations past its monthly free allowance on every Workers plan and needs a payment method on file (developers.cloudflare.com/r2/pricing/).",
  ),
  bindingRule("tail_consumers", TAIL_WORKERS),
  bindingRule("streaming_tail_consumers", TAIL_WORKERS),
  {
    key: "logpush",
    reason:
      "Workers Trace Events Logpush is available on Workers Paid only and billed per request (developers.cloudflare.com/workers/platform/pricing/).",
    refuses: (scope) => (scope.logpush === true ? ["logpush"] : []),
  },
  {
    key: "limits.cpu_ms",
    reason:
      "A CPU limit is a Standard usage model setting, which is Workers Paid; Workers Free has a fixed 10 ms (developers.cloudflare.com/workers/wrangler/configuration/#limits).",
    refuses: (scope) =>
      isRecord(scope.limits) && scope.limits.cpu_ms !== undefined
        ? ["limits.cpu_ms"]
        : [],
  },
  {
    key: "limits.subrequests",
    reason:
      "Workers Free allows at most 50 subrequests per invocation; a higher limit needs Workers Paid (developers.cloudflare.com/workers/wrangler/configuration/#limits).",
    refuses: (scope) =>
      isRecord(scope.limits) &&
      typeof scope.limits.subrequests === "number" &&
      scope.limits.subrequests > 50
        ? ["limits.subrequests"]
        : [],
  },
  bindingRule(
    "dispatch_namespaces",
    "Dispatch namespaces are Workers for Platforms, a paid plan, and are not available on Workers Free (developers.cloudflare.com/cloudflare-for-platforms/workers-for-platforms/reference/pricing/).",
  ),
  bindingRule(
    "worker_loaders",
    "Dynamic Workers are available on Workers Paid only (developers.cloudflare.com/dynamic-workers/pricing/).",
  ),
  bindingRule(
    "artifacts",
    "Artifacts are available on Workers Paid only (developers.cloudflare.com/artifacts/platform/pricing/).",
  ),
];

/** The top level, every `env.<name>` block, and the `previews` block of each, labelled as Wrangler names them. */
function configScopes(config: unknown): Array<[string, Scope]> {
  if (!isRecord(config)) return [];
  const scopes: Array<[string, Scope]> = [];
  const add = (environment: string, scope: Scope): void => {
    scopes.push([environment, scope]);
    if (isRecord(scope.previews)) {
      scopes.push([
        environment === "top level" ? "previews" : `${environment}.previews`,
        scope.previews,
      ]);
    }
  };
  add("top level", config);
  if (isRecord(config.env)) {
    for (const [name, block] of Object.entries(config.env)) {
      if (isRecord(block)) add(`env.${name}`, block);
    }
  }
  return scopes;
}

/** Every refused setting in one parsed config. */
function findRefusals({ file, config }: WranglerConfig): Refusal[] {
  return configScopes(config).flatMap(([environment, scope]) =>
    REFUSED.flatMap((rule) =>
      rule
        .refuses(scope)
        .map((key) => ({ file, environment, key, reason: rule.reason })),
    ),
  );
}

/** Read a Wrangler config file the way wrangler does. Throws wrangler's ParseError on a config it cannot read. */
function readWranglerConfig(path: string): unknown {
  return readRawConfig({ config: path }).rawConfig;
}

/** Every Wrangler config a workflow file writes from a heredoc, as its target path and body. */
function heredocConfigs(text: string): Array<{ target: string; body: string }> {
  return [...text.matchAll(HEREDOC_CONFIG)].map((match) => ({
    target: (match[1] ?? match[2])!,
    body: match[5]!,
  }));
}

/** Parse a heredoc body with wrangler's reader for its target's format, through a scratch file. */
function readHeredocConfig(target: string, body: string): unknown {
  const dir = mkdtempSync(join(tmpdir(), "cloudflare-free-tier-"));
  try {
    const path = join(dir, `wrangler${target.slice(target.lastIndexOf("."))}`);
    writeFileSync(path, body);
    return readWranglerConfig(path);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Every Wrangler config under `root`: the files git tracks or would track, then the heredocs under .github/. */
function collectWranglerConfigs(root: string): WranglerConfig[] {
  const files = execFileSync(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    { cwd: root, encoding: "utf8" },
  )
    .split("\0")
    .filter((file) => file !== "" && existsSync(join(root, file)));
  const configs: WranglerConfig[] = files
    .filter((file) => WRANGLER_CONFIG.test(basename(file)))
    .map((file) => ({ file, config: readWranglerConfig(join(root, file)) }));
  for (const file of files.filter((path) => GITHUB_YAML.test(path))) {
    for (const { target, body } of heredocConfigs(
      readFileSync(join(root, file), "utf8"),
    )) {
      configs.push({
        file: `${file} (writes ${target})`,
        config: readHeredocConfig(target, body),
      });
    }
  }
  return configs;
}

const keys = (config: unknown) =>
  findRefusals({ file: "fixture", config }).map(
    ({ environment, key }) => `${environment}: ${key}`,
  );

function scratch(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "cloudflare-free-tier-test-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}

// A green run is no evidence a check can fail, so every refusal is proved on a fixture before the repo is read.
describe("Cloudflare free-tier guard", () => {
  it("refuses a containers block", () => {
    expect(
      findRefusals({
        file: "apps/box/wrangler.jsonc",
        config: {
          name: "box",
          containers: [{ class_name: "Box", image: "./Dockerfile" }],
        },
      }),
    ).toEqual([
      {
        file: "apps/box/wrangler.jsonc",
        environment: "top level",
        key: "containers",
        reason: expect.stringContaining("Workers Paid only"),
      },
    ]);
  });

  it("refuses a key-value-backed Durable Object and keeps the SQLite-backed one", () => {
    const durableObjects = {
      bindings: [{ name: "LOCK", class_name: "SubmissionLock" }],
    };
    expect(
      keys({
        durable_objects: durableObjects,
        migrations: [
          { tag: "v1", new_sqlite_classes: ["Ok"] },
          { tag: "v2", new_classes: ["SubmissionLock"] },
        ],
      }),
    ).toEqual(["top level: migrations[1].new_classes"]);
    expect(
      keys({
        durable_objects: durableObjects,
        migrations: [{ tag: "v1", new_sqlite_classes: ["SubmissionLock"] }],
      }),
    ).toEqual([]);
    // The declarative `exports` form makes the same choice through `storage`.
    expect(
      keys({
        exports: {
          SubmissionLock: { type: "durable-object", storage: "legacy-kv" },
          Ok: { type: "durable-object", storage: "sqlite" },
        },
      }),
    ).toEqual(["top level: exports.SubmissionLock.storage"]);
  });

  it("each rule refuses its own setting and nothing else", () => {
    // rule key -> a config that trips it, and the key the refusal names.
    const fixtures: Record<string, [Record<string, unknown>, string]> = {
      containers: [{ containers: [{ class_name: "Box" }] }, "containers"],
      "migrations[].new_classes": [
        { migrations: [{ tag: "v1", new_classes: ["Lock"] }] },
        "migrations[0].new_classes",
      ],
      "exports.<class>.storage": [
        { exports: { Lock: { type: "durable-object", storage: "legacy-kv" } } },
        "exports.Lock.storage",
      ],
      r2_buckets: [
        { r2_buckets: [{ binding: "B", bucket_name: "b" }] },
        "r2_buckets",
      ],
      tail_consumers: [
        { tail_consumers: [{ service: "tail" }] },
        "tail_consumers",
      ],
      streaming_tail_consumers: [
        { streaming_tail_consumers: [{ service: "tail" }] },
        "streaming_tail_consumers",
      ],
      logpush: [{ logpush: true }, "logpush"],
      "limits.cpu_ms": [{ limits: { cpu_ms: 50 } }, "limits.cpu_ms"],
      "limits.subrequests": [
        { limits: { subrequests: 51 } },
        "limits.subrequests",
      ],
      dispatch_namespaces: [
        { dispatch_namespaces: [{ binding: "D", namespace: "n" }] },
        "dispatch_namespaces",
      ],
      worker_loaders: [
        { worker_loaders: [{ binding: "LOADER" }] },
        "worker_loaders",
      ],
      artifacts: [
        { artifacts: [{ binding: "A", namespace: "default" }] },
        "artifacts",
      ],
    };
    // Held as a set against the rule table, so a rule added without a fixture fails here instead of going unproved.
    expect(Object.keys(fixtures).sort()).toEqual(
      REFUSED.map((rule) => rule.key).sort(),
    );
    for (const [ruleKey, [config, refusedKey]] of Object.entries(fixtures)) {
      expect(keys(config), ruleKey).toEqual([`top level: ${refusedKey}`]);
    }
  });

  it("keeps everything Workers Free covers without a charge", () => {
    expect(
      keys({
        name: "free",
        main: "dist/server/index.mjs",
        d1_databases: [
          { binding: "SITE_DB", database_name: "d", database_id: "id" },
        ],
        kv_namespaces: [{ binding: "KV", id: "id" }],
        queues: {
          producers: [{ queue: "q", binding: "Q" }],
          consumers: [{ queue: "q" }],
        },
        vectorize: [{ binding: "V", index_name: "i" }],
        hyperdrive: [{ binding: "H", id: "id" }],
        browser: { binding: "BROWSER" },
        ai: { binding: "AI" },
        workflows: [{ name: "w", binding: "W", class_name: "W" }],
        ratelimits: [
          {
            name: "RL",
            namespace_id: "1",
            simple: { limit: 60, period: 60 },
          },
        ],
        durable_objects: {
          bindings: [{ name: "RL", class_name: "RateLimiter" }],
        },
        migrations: [{ tag: "v1", new_sqlite_classes: ["RateLimiter"] }],
        placement: { mode: "smart" },
        logpush: false,
        limits: { subrequests: 50 },
        containers: [],
        r2_buckets: [],
      }),
    ).toEqual([]);
  });

  it("checks every env.<name> block and every previews block, naming where it found the setting", () => {
    const config = {
      name: "x",
      previews: { tail_consumers: [{ service: "t" }] },
      env: {
        staging: {
          r2_buckets: [{ binding: "B", bucket_name: "b" }],
          previews: { logpush: true },
        },
        production: { name: "x" },
      },
    };
    expect(configScopes(config).map(([environment]) => environment)).toEqual([
      "top level",
      "previews",
      "env.staging",
      "env.staging.previews",
      "env.production",
    ]);
    expect(keys(config)).toEqual([
      "previews: tail_consumers",
      "env.staging: r2_buckets",
      "env.staging.previews: logpush",
    ]);
  });

  it("reads JSONC with comments and trailing commas, and TOML environments, the way wrangler does", () => {
    const dir = scratch({
      "a/wrangler.jsonc":
        '{\n  // a comment\n  "name": "a",\n  "containers": [{ "class_name": "Box", },],\n}\n',
      "b/wrangler.toml":
        'name = "b"\n\n[[env.prod.tail_consumers]]\nservice = "tail"\n',
    });
    try {
      expect(keys(readWranglerConfig(join(dir, "a/wrangler.jsonc")))).toEqual([
        "top level: containers",
      ]);
      expect(keys(readWranglerConfig(join(dir, "b/wrangler.toml")))).toEqual([
        "env.prod: tail_consumers",
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("finds a Wrangler config a workflow writes from a heredoc, quoted or bare, and nothing else", () => {
    const workflow = [
      "      run: |",
      "        cat > \"${{ runner.temp }}/wrangler.preview.json\" <<'JSON'",
      '        { "name": "p", "containers": [{ "class_name": "Box" }] }',
      "        JSON",
      "        cat > dist/wrangler.toml <<EOF",
      '        name = "q"',
      "        EOF",
      "        cat > notes.json <<'JSON'",
      "        {}",
      "        JSON",
    ].join("\n");
    expect(heredocConfigs(workflow)).toEqual([
      {
        target: "${{ runner.temp }}/wrangler.preview.json",
        body: '        { "name": "p", "containers": [{ "class_name": "Box" }] }',
      },
      { target: "dist/wrangler.toml", body: '        name = "q"' },
    ]);
  });

  it("fails a repository with a containers config and a key-value Durable Object, naming file, environment and key", () => {
    const dir = scratch({
      "apps/box/wrangler.jsonc": JSON.stringify({
        name: "box",
        containers: [{ class_name: "Box", image: "./Dockerfile" }],
      }),
      "apps/submission-gate/wrangler.jsonc": JSON.stringify({
        name: "gate",
        env: {
          production: {
            durable_objects: {
              bindings: [{ name: "L", class_name: "SubmissionLock" }],
            },
            migrations: [{ tag: "v1", new_classes: ["SubmissionLock"] }],
          },
        },
      }),
    });
    try {
      execFileSync("git", ["init", "--quiet"], { cwd: dir });
      expect(
        collectWranglerConfigs(dir)
          .flatMap(findRefusals)
          .map(
            ({ file, environment, key }) => `${file} [${environment}] ${key}`,
          ),
      ).toEqual([
        "apps/box/wrangler.jsonc [top level] containers",
        "apps/submission-gate/wrangler.jsonc [env.production] migrations[0].new_classes",
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("passes this repo's own Cloudflare configs, and its reach still includes the deployed one", () => {
    const configs = collectWranglerConfigs(repoRoot);
    // A floor, held as a name: if apps/web's config stops being read, this says so rather than going green over
    // a smaller set.
    expect(configs.map(({ file }) => file)).toContain(
      "apps/web/wrangler.jsonc",
    );
    const refusals = configs.flatMap(findRefusals);
    expect(
      refusals,
      refusals
        .map(
          ({ file, environment, key, reason }) =>
            `${file} [${environment}] ${key}: ${reason}`,
        )
        .join("\n"),
    ).toEqual([]);
  });
});
