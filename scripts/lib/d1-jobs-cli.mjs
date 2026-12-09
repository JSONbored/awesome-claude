// Pure argument/credential resolution behind scripts/manage-d1-jobs.mjs: parsing
// the CLI argv into a command + flag map, and resolving the admin token and base
// URL from flags/environment. Split out - with env injected - so they can be
// unit-tested without the network request layer or a live process environment.

/**
 * Parse `[command, --flag value, --bool]` argv into `{ command, ...flags }`.
 * A flag followed by a non-flag token takes that token as its value and
 * consumes it; a flag at the end or before another flag is set to "1".
 */
export function parseArgs(argv) {
  const [command = ""] = argv;
  const args = { command };
  for (let index = 1; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    const next = argv[index + 1];
    args[key] = next && !next.startsWith("--") ? next : "1";
    if (args[key] === next) index += 1;
  }
  return args;
}

/** Resolve the admin API token from the accepted environment variables. */
export function getToken(env = process.env) {
  return String(
    env.ADMIN_API_TOKEN ||
      env.JOBS_ADMIN_API_TOKEN ||
      env.LEADS_ADMIN_TOKEN ||
      env.ADMIN_LEADS_TOKEN ||
      "",
  ).trim();
}

/**
 * Resolve the admin base URL from --base-url or the accepted environment
 * variables, stripping a trailing slash. Throws when none is set.
 */
export function getBaseUrl(args, env = process.env) {
  const baseUrl = String(
    args["base-url"] ||
      env.HEYCLAUDE_ADMIN_BASE_URL ||
      env.HEYCLAUDE_BASE_URL ||
      "",
  ).trim();
  if (!baseUrl) {
    throw new Error("Missing --base-url or HEYCLAUDE_ADMIN_BASE_URL.");
  }
  return baseUrl.replace(/\/$/, "");
}

const CURATED_PUBLIC_FIELDS = new Set([
  "slug",
  "title",
  "companyName",
  "companyUrl",
  "locationText",
  "summary",
  "descriptionMd",
  "employmentType",
  "compensationSummary",
  "equitySummary",
  "bonusSummary",
  "benefits",
  "responsibilities",
  "requirements",
  "applyUrl",
  "sourceUrl",
  "firstSeenAt",
  "postedAt",
  "sourceCheckedAt",
  "expiresAt",
  "isRemote",
  "isWorldwide",
]);

/** Build the admin payload for a reviewed, free role from an employer's public posting. */
export function parseCuratedJob(value) {
  let job;
  try {
    job = JSON.parse(value ?? "");
  } catch {
    throw new Error("Provide one curated listing as a JSON object.");
  }
  if (!job || typeof job !== "object" || Array.isArray(job)) {
    throw new Error("Provide one curated listing as a JSON object.");
  }
  if (Object.keys(job).some((key) => !CURATED_PUBLIC_FIELDS.has(key))) {
    throw new Error("Curated listings accept only public job fields.");
  }
  if (
    typeof job.slug !== "string" ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(job.slug)
  ) {
    throw new Error("Provide a valid listing slug.");
  }
  if (
    typeof job.isRemote !== "boolean" ||
    (job.isWorldwide === true && !job.isRemote)
  ) {
    throw new Error("Describe the role's remote eligibility explicitly.");
  }
  if (
    typeof job.sourceUrl !== "string" ||
    !URL.canParse(job.sourceUrl) ||
    new URL(job.sourceUrl).protocol !== "https:" ||
    typeof job.sourceCheckedAt !== "string" ||
    !Number.isFinite(Date.parse(job.sourceCheckedAt))
  ) {
    throw new Error("Provide the employer posting and its verification date.");
  }
  return {
    ...job,
    tier: "free",
    status: "active",
    source: "curated",
    sourceKind: "official_ats",
    lastCheckedAt: job.sourceCheckedAt,
  };
}
