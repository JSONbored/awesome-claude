/**
 * Which operation a tool call runs.
 *
 * A client sees nine tools. Each covers a few related operations and picks
 * one from its arguments (a view, topic, mode or action, or whether a query
 * was given). This module makes that choice and hands the operation only the
 * arguments it takes; the operation's own schema then checks them.
 */

/** Every operation a tool can run, first the one it runs by default. */
export const TOOL_OPERATIONS = {
  search: ["registry.search", "registry.list", "registry.updates"],
  recommend: ["registry.recommend", "registry.plan"],
  entry: ["entry.detail", "entry.asset", "entry.related"],
  compare: ["entry.compare", "entry.coverage"],
  trust: ["entry.trust", "entry.safety"],
  install: [
    "install.plan",
    "install.guidance",
    "install.compatibility",
    "install.adapter",
  ],
  about: ["registry.info", "registry.stats", "registry.feeds", "install.setup"],
  submission_guide: [
    "submission.guidance",
    "submission.schema",
    "submission.examples",
    "submission.policy",
  ],
  submission_draft: [
    "submission.review",
    "submission.validate",
    "submission.duplicates",
    "submission.prepare",
    "submission.urls",
  ],
};

const FILTERS = [
  "category",
  "platform",
  "tag",
  "query",
  "hasSafetyNotes",
  "hasPrivacyNotes",
  "downloadTrust",
  "claimStatus",
  "sourceStatus",
  "limit",
];

/** The given keys of `args` that carry a value. */
function pick(args, keys) {
  const picked = {};
  for (const key of keys) {
    if (args[key] !== undefined) picked[key] = args[key];
  }
  return picked;
}

const run = (operation, args) => ({ operation, args });
const refuse = (error) => ({ error });

function routeSearch(args) {
  if (args.sort === "recent" || args.since !== undefined) {
    if (args.offset !== undefined) {
      return refuse("offset does not apply with sort 'recent'; use since.");
    }
    return run("registry.updates", pick(args, [...FILTERS, "since"]));
  }
  // A ranked search has no pages. With an offset, or without a query, the
  // entries are listed in the registry's order and the query only filters.
  if (args.query && args.offset === undefined) {
    return run("registry.search", pick(args, FILTERS));
  }
  return run("registry.list", pick(args, [...FILTERS, "offset"]));
}

function routeRecommend(args) {
  const shared = pick(args, ["category", "platform", "limit"]);
  if (args.mode === "toolbox") {
    return run("registry.plan", { goal: args.task, ...shared });
  }
  if (shared.limit > 5) shared.limit = 5;
  return run("registry.recommend", { task: args.task, ...shared });
}

function routeEntry(args) {
  const ref = pick(args, ["category", "slug"]);
  if (args.view === "asset") {
    return run("entry.asset", {
      ...ref,
      ...pick(args, ["platform", "assetType"]),
    });
  }
  if (args.view === "related") {
    return run("entry.related", { ...ref, ...pick(args, ["limit"]) });
  }
  return run("entry.detail", { ...ref, ...pick(args, ["bodyMode"]) });
}

function routeCompare(args) {
  return run(
    args.by === "trust" ? "entry.coverage" : "entry.compare",
    pick(args, ["entries", "platform"]),
  );
}

function routeTrust(args) {
  const entries = args.entries || [];
  const view = args.view || (entries.length === 1 ? "explain" : "review");
  if (view === "review") {
    return run("entry.safety", pick(args, ["entries", "platform"]));
  }
  if (entries.length !== 1) {
    return refuse("view 'explain' takes exactly one entry.");
  }
  return run("entry.trust", pick(entries[0], ["category", "slug"]));
}

function routeInstall(args) {
  const ref = pick(args, ["category", "slug"]);
  const platform = args.client === undefined ? {} : { platform: args.client };
  switch (args.view) {
    case "guidance":
      return run("install.guidance", { ...ref, ...platform });
    case "compatibility":
      return run("install.compatibility", ref);
    case "adapter":
      return run("install.adapter", { slug: args.slug, ...platform });
    default:
      return run("install.plan", { ...ref, ...pick(args, ["client"]) });
  }
}

function routeAbout(args) {
  switch (args.topic) {
    case "stats":
      return run("registry.stats", {});
    case "feeds":
      return run("registry.feeds", {});
    case "connect":
      return run("install.setup", pick(args, ["client", "endpointUrl"]));
    default:
      return run("registry.info", {});
  }
}

function routeSubmissionGuide(args) {
  const category = pick(args, ["category"]);
  switch (args.topic) {
    case "schema":
      return run("submission.schema", category);
    case "examples":
      return run("submission.examples", category);
    case "policy":
      return run("submission.policy", {});
    default:
      return run("submission.guidance", category);
  }
}

const text = (value) => (typeof value === "string" ? value.trim() : "");

/** What to look for when a draft's fields are checked for an existing entry. */
export function duplicateSearchFromFields(fields = {}, limit) {
  const search = {};
  const put = (key, value) => {
    if (value) search[key] = value;
  };
  put("category", text(fields.category));
  put("slug", text(fields.slug));
  put("name", text(fields.name).slice(0, 240));
  put("title", (text(fields.title) || text(fields.name)).slice(0, 240));
  put("brandDomain", text(fields.brand_domain).slice(0, 255));
  const urls = [
    fields.github_url,
    fields.docs_url,
    fields.source_url,
    fields.download_url,
  ]
    .map(text)
    .filter((url) => url && url.length <= 500);
  if (urls.length) search.sourceUrls = urls;
  if (limit !== undefined) search.limit = limit;
  return search;
}

function routeSubmissionDraft(args) {
  const fields = pick(args, ["fields"]);
  switch (args.action) {
    case "validate":
      return run("submission.validate", fields);
    case "duplicates":
      return run(
        "submission.duplicates",
        duplicateSearchFromFields(args.fields, args.duplicateLimit),
      );
    case "prepare":
      return run("submission.prepare", fields);
    case "links":
      return run("submission.urls", {
        ...fields,
        ...pick(args, ["includePrBody"]),
      });
    default:
      return run("submission.review", {
        ...fields,
        ...pick(args, ["duplicateLimit"]),
      });
  }
}

const ROUTES = {
  search: routeSearch,
  recommend: routeRecommend,
  entry: routeEntry,
  compare: routeCompare,
  trust: routeTrust,
  install: routeInstall,
  about: routeAbout,
  submission_guide: routeSubmissionGuide,
  submission_draft: routeSubmissionDraft,
};

/**
 * The operation a tool call runs and the arguments it gets, or `{ error }`
 * when the arguments do not fit together.
 *
 * @param {string} name a tool name
 * @param {Record<string, unknown>} [args] the tool's parsed arguments
 * @returns {{ operation: string, args: Record<string, unknown> } | { error: string }}
 */
export function resolveToolOperation(name, args = {}) {
  const route = Object.hasOwn(ROUTES, name) ? ROUTES[name] : null;
  if (!route) return refuse(`Unknown HeyClaude MCP tool: ${name}`);
  return route(args || {});
}
