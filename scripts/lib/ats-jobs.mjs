// Pure helpers behind scripts/discover-ats-jobs.mjs: turn the public job-board
// APIs of reviewed employers (Greenhouse, Ashby, Lever) into free HeyClaude job
// listings. Nothing here touches the network or the clock; the runner injects
// both, so every rule below is unit-tested with recorded payloads.
//
// The maintainer curates at the employer level: scripts/data/job-boards.json
// names each company, its public board and the role families that belong on a
// board about Claude, MCP and agent work. Each imported listing carries an
// IMPORTED_NOTE_PREFIX curation note so the site labels it as coming from the
// employer's job board rather than as an individually reviewed role.

export const IMPORTED_NOTE_PREFIX = "imported:";

/** Role families that belong on the board when a company sets no filter of its own. */
export const DEFAULT_ROLE_PATTERN =
  "\\b(agents?|agentic|mcp|claude|applied ai|ai engineer|forward[- ]deployed|llm|evals?|developer experience|developer relations|devrel)\\b";

/** Titles that never belong, whatever the company filter says. */
export const EXCLUDED_ROLE_PATTERN =
  "\\b(intern|internship|recruiter|recruiting|sales development|account executive|executive assistant|paralegal|counsel)\\b";

export const DEFAULT_PER_COMPANY_CAP = 6;
export const DEFAULT_TOTAL_CAP = 160;
const SUMMARY_MAX = 320;
const DETAIL_MAX = 1600;

export const BOARD_URLS = {
  greenhouse: (board) =>
    `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board)}/jobs?content=true&pay_transparency=true`,
  ashby: (board) =>
    `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(board)}?includeCompensation=true`,
  lever: (board) =>
    `https://api.lever.co/v0/postings/${encodeURIComponent(board)}?mode=json`,
};

const ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  "#39": "'",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  bull: "•",
};

export function decodeEntities(text) {
  return String(text ?? "").replace(
    /&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi,
    (match, name) => {
      const key = name.toLowerCase();
      if (key.startsWith("#x")) {
        const code = Number.parseInt(key.slice(2), 16);
        return Number.isFinite(code) ? String.fromCodePoint(code) : match;
      }
      if (key.startsWith("#") && key !== "#39") {
        const code = Number.parseInt(key.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : match;
      }
      return ENTITIES[key] ?? match;
    },
  );
}

/** Plain text from posting HTML: block tags become line breaks, everything else is dropped. */
export function htmlToText(html) {
  // Greenhouse escapes its HTML once more, so decode before and after stripping tags.
  const source = decodeEntities(String(html ?? ""));
  const text = source
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<li[^>]*>/gi, "\n• ")
    .replace(/<\/(p|div|li|ul|ol|h[1-6]|section)>|<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  return decodeEntities(text)
    .split("\n")
    .map((line) =>
      line
        .replace(/[ \t\u00a0]+/g, " ")
        .replace(/ ([,.;:!?])(?=\s|$)/g, "$1")
        .trim(),
    )
    .filter(Boolean)
    .join("\n");
}

export function clip(text, max) {
  const value = String(text ?? "").trim();
  if (value.length <= max) return value;
  const cut = value.slice(0, max);
  const boundary = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("\n"));
  const trimmed =
    boundary > max * 0.5
      ? cut.slice(0, boundary + 1)
      : cut.replace(/\s+\S*$/, "");
  return `${trimmed.trim()}…`;
}

const ROLE_HEADING =
  /^(about (the|this) (role|team|position|job|opportunity)|the role|role overview|the opportunity|the position|position overview|job (summary|description)|what you('|’)ll (do|be doing|work on)|what you will do|your role|in this role|the team|the work|mission|overview|responsibilities)\b/i;
const COMPANY_HEADING =
  /^(about (us|the company)|who we are|our (company|mission|story))\b/i;

function isHeading(line) {
  return line.length <= 70 && !/[.!?]$/.test(line);
}

/**
 * The part of a posting that describes the role. Employers open with company
 * boilerplate ("About us", "Acme's mission is…"); a summary built from that says
 * nothing about the job, so start at the role's own heading when there is one,
 * and otherwise drop the paragraphs that introduce the company.
 */
export function roleText(text, companyName = "") {
  const lines = String(text ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const start = lines.findIndex(
    (line, index) =>
      index > 0 &&
      isHeading(line) &&
      ROLE_HEADING.test(line.replace(/^#+\s*/, "")),
  );
  if (start > 0 && lines.slice(start + 1).join(" ").length >= 240) {
    return lines.slice(start + 1).join("\n");
  }
  const name = String(companyName).trim().toLowerCase();
  const out = [];
  let inCompanySection = false;
  for (const line of lines) {
    if (isHeading(line)) {
      inCompanySection =
        COMPANY_HEADING.test(line) ||
        (name && line.toLowerCase() === `about ${name}`);
      if (inCompanySection) continue;
    }
    if (inCompanySection) continue;
    const lower = line.toLowerCase();
    const introducesCompany =
      name &&
      (lower.startsWith(`${name} is `) ||
        lower.startsWith(`${name}’s mission`) ||
        lower.startsWith(`${name}'s mission`) ||
        lower.startsWith(`at ${name},`));
    if (introducesCompany && out.length === 0) continue;
    out.push(line);
  }
  const kept = out.join("\n");
  return kept.length >= 240 ? kept : lines.join("\n");
}

/** The first paragraph or two that describe the role, skipping short heading lines. */
export function summarize(text) {
  const paragraphs = String(text ?? "")
    .split("\n")
    .map((line) => line.replace(/^(?:[•*·–-]\s*)+/, "").trim())
    .filter((line) => line.length >= 40 && !isHeading(line));
  let summary = "";
  for (const paragraph of paragraphs) {
    summary = summary ? `${summary} ${paragraph}` : paragraph;
    if (summary.length >= 160) break;
  }
  return clip(summary, SUMMARY_MAX);
}

export function slugify(value) {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}

export function listingSlug(company, title, externalId) {
  const suffix = slugify(String(externalId ?? ""))
    .replace(/-/g, "")
    .slice(-8);
  return [slugify(company.slug || company.name), slugify(title), suffix]
    .filter(Boolean)
    .join("-");
}

function cleanTitle(value) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

/** One key per role, so location variants ("[Seoul] X", "X - US", "X (UK)") take one slot. */
export function roleKey(title) {
  return cleanTitle(title)
    .toLowerCase()
    .replace(/\[[^\]]*\]|\([^)]*\)/g, " ")
    .replace(/\s[-–—|]\s.*$/, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function isoDate(value) {
  if (value === null || value === undefined || value === "") return "";
  const time = typeof value === "number" ? value : Date.parse(String(value));
  return Number.isFinite(time) ? new Date(time).toISOString() : "";
}

/** "$150,000–$200,000" for USD, "120,000–160,000 EUR" otherwise. */
export function formatRange(min, max, currency, suffix = "") {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return "";
  const code = String(currency ?? "").toUpperCase();
  const amount = (value) =>
    `${code === "USD" ? "$" : ""}${Math.round(value).toLocaleString("en-US")}`;
  const unit = code && code !== "USD" ? ` ${code}` : "";
  return `${amount(min)}–${amount(max)}${unit}${suffix ? ` ${suffix}` : ""}`;
}

function remoteFrom(text, explicit) {
  if (typeof explicit === "boolean") return explicit;
  return /\bremote\b/i.test(String(text ?? ""));
}

const EMPLOYMENT_TYPES = {
  fulltime: "Full-time",
  "full-time": "Full-time",
  "full time": "Full-time",
  parttime: "Part-time",
  "part-time": "Part-time",
  "part time": "Part-time",
  contract: "Contract",
  contractor: "Contract",
  temporary: "Temporary",
  intern: "Internship",
  internship: "Internship",
};

export function employmentType(value) {
  const key = String(value ?? "")
    .trim()
    .toLowerCase();
  return (
    EMPLOYMENT_TYPES[key] || EMPLOYMENT_TYPES[key.replace(/[\s_]/g, "")] || ""
  );
}

/** Normalize one Greenhouse job (content=true, pay_transparency=true). */
export function fromGreenhouse(job) {
  const text = htmlToText(job?.content);
  const range = Array.isArray(job?.pay_input_ranges)
    ? job.pay_input_ranges[0]
    : null;
  const compensation = range
    ? formatRange(
        range.min_cents / 100,
        range.max_cents / 100,
        range.currency_type,
      )
    : "";
  const location = String(job?.location?.name ?? "").trim();
  return {
    externalId: String(job?.id ?? ""),
    title: cleanTitle(job?.title),
    location,
    isRemote: remoteFrom(location),
    employmentType: "",
    postedAt: isoDate(job?.first_published || job?.updated_at),
    url: String(job?.absolute_url ?? ""),
    applyUrl: String(job?.absolute_url ?? ""),
    text,
    compensation,
  };
}

/** Normalize one Ashby posting (includeCompensation=true). */
export function fromAshby(job) {
  if (job?.isListed === false) return null;
  const location = [
    job?.location,
    ...(job?.secondaryLocations ?? []).map((item) => item?.location),
  ]
    .map((item) => String(item ?? "").trim())
    .filter(Boolean)
    .join(" / ");
  return {
    externalId: String(job?.id ?? ""),
    title: cleanTitle(job?.title),
    location,
    isRemote: remoteFrom(
      `${location} ${job?.workplaceType ?? ""}`,
      job?.isRemote === true ? true : undefined,
    ),
    employmentType: employmentType(job?.employmentType),
    postedAt: isoDate(job?.publishedAt),
    url: String(job?.jobUrl ?? ""),
    applyUrl: String(job?.applyUrl || job?.jobUrl || ""),
    text: job?.descriptionPlain
      ? String(job.descriptionPlain).trim()
      : htmlToText(job?.descriptionHtml),
    compensation: String(
      job?.compensation?.scrapeableCompensationSalarySummary ||
        job?.compensation?.compensationTierSummary ||
        "",
    ).trim(),
  };
}

/** Normalize one Lever posting (mode=json). */
export function fromLever(job) {
  const location = String(job?.categories?.location ?? "").trim();
  const lists = (job?.lists ?? [])
    .map((list) => `${list?.text ?? ""}\n${htmlToText(list?.content)}`)
    .join("\n");
  const salary = job?.salaryRange;
  const compensation = salary
    ? formatRange(
        salary.min,
        salary.max,
        salary.currency,
        String(salary.interval ?? "").replace(/-/g, " "),
      )
    : "";
  return {
    externalId: String(job?.id ?? ""),
    title: cleanTitle(job?.text),
    location,
    isRemote: remoteFrom(`${location} ${job?.workplaceType ?? ""}`),
    employmentType: employmentType(job?.categories?.commitment),
    postedAt: isoDate(job?.createdAt),
    url: String(job?.hostedUrl ?? ""),
    applyUrl: String(job?.applyUrl || job?.hostedUrl || ""),
    text: [job?.descriptionPlain, lists, job?.additionalPlain]
      .filter(Boolean)
      .join("\n")
      .trim(),
    compensation,
  };
}

export function parseBoard(provider, payload) {
  if (provider === "greenhouse")
    return (payload?.jobs ?? []).map(fromGreenhouse);
  if (provider === "ashby")
    return (payload?.jobs ?? []).map(fromAshby).filter(Boolean);
  if (provider === "lever") {
    // Lever returns a bare array of postings; anything else is an error body.
    if (!Array.isArray(payload)) return [];
    return payload.map(fromLever);
  }
  throw new Error(`Unknown job board provider: ${provider}`);
}

export function validateBoardsConfig(config) {
  const errors = [];
  const companies = Array.isArray(config?.companies) ? config.companies : [];
  if (companies.length === 0) errors.push("job-boards.json lists no companies");
  const seen = new Set();
  for (const company of companies) {
    const label = company?.slug || company?.name || "(unnamed)";
    if (!company?.name || !company?.slug)
      errors.push(`${label}: name and slug are required`);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(company?.slug ?? ""))) {
      errors.push(`${label}: slug must be kebab-case`);
    }
    if (seen.has(company?.slug)) errors.push(`${label}: duplicate slug`);
    seen.add(company?.slug);
    if (!Object.hasOwn(BOARD_URLS, company?.provider))
      errors.push(`${label}: unknown provider`);
    if (!company?.board) errors.push(`${label}: board is required`);
    if (!String(company?.url ?? "").startsWith("https://"))
      errors.push(`${label}: url must be https`);
    for (const field of ["include", "exclude"]) {
      if (!company?.[field]) continue;
      try {
        new RegExp(company[field], "i");
      } catch {
        errors.push(`${label}: ${field} is not a valid pattern`);
      }
    }
  }
  return errors;
}

export function isRelevant(posting, company) {
  const include = new RegExp(company.include || DEFAULT_ROLE_PATTERN, "i");
  const excluded = [EXCLUDED_ROLE_PATTERN, company.exclude].filter(Boolean);
  return (
    include.test(posting.title) &&
    !excluded.some((pattern) => new RegExp(pattern, "i").test(posting.title))
  );
}

/**
 * Map a normalized posting to the admin upsert payload, or return the reasons it
 * cannot be published. The public exposure gate needs a 120+ character summary
 * and 240+ characters of detail, so thin postings are skipped, not padded.
 */
export function toListing(posting, company, checkedAt) {
  const reasons = [];
  const body = roleText(posting.text, company.name);
  const summary = summarize(body);
  const detail = clip(body, DETAIL_MAX);
  if (!posting.title) reasons.push("missing title");
  if (!posting.externalId) reasons.push("missing posting id");
  for (const [field, value] of [
    ["posting", posting.url],
    ["apply", posting.applyUrl],
  ]) {
    if (!URL.canParse(value) || new URL(value).protocol !== "https:") {
      reasons.push(`${field} url is not https`);
    }
  }
  if (summary.length < 120) reasons.push("summary under 120 characters");
  if (detail.length < 240) reasons.push("detail under 240 characters");
  if (reasons.length) return { ok: false, reasons };
  const via = { greenhouse: "Greenhouse", ashby: "Ashby", lever: "Lever" }[
    company.provider
  ];
  return {
    ok: true,
    listing: {
      slug: listingSlug(company, posting.title, posting.externalId),
      title: posting.title,
      companyName: company.name,
      companyUrl: company.url,
      locationText: posting.location || (posting.isRemote ? "Remote" : ""),
      summary,
      descriptionMd: `${detail}\n\nFull posting: ${posting.url}`,
      ...(posting.employmentType
        ? { employmentType: posting.employmentType }
        : {}),
      ...(posting.compensation
        ? { compensationSummary: posting.compensation }
        : {}),
      applyUrl: posting.applyUrl,
      sourceUrl: posting.url,
      tier: "free",
      status: "active",
      source: "curated",
      sourceKind: "official_ats",
      curationNote: `${IMPORTED_NOTE_PREFIX}${company.provider}:${company.board}:${posting.externalId} — from ${company.name}'s ${via} job board`,
      firstSeenAt: checkedAt,
      ...(posting.postedAt ? { postedAt: posting.postedAt } : {}),
      sourceCheckedAt: checkedAt,
      lastCheckedAt: checkedAt,
      isRemote: Boolean(posting.isRemote),
      isWorldwide:
        Boolean(posting.isRemote) &&
        /\b(global|worldwide|anywhere)\b/i.test(posting.location),
    },
  };
}

/** Parse an imported listing's curation note back to its board and posting id. */
export function importedRef(curationNote) {
  const note = String(curationNote ?? "");
  if (!note.startsWith(IMPORTED_NOTE_PREFIX)) return null;
  const [provider, board, externalId] = note
    .slice(IMPORTED_NOTE_PREFIX.length)
    .split(" ")[0]
    .split(":");
  if (!provider || !board || !externalId) return null;
  return { provider, board, externalId };
}

/**
 * Decide what to publish and what to close from fetched boards and the current
 * D1 listings. A posting is new when no listing (in any status) has its slug, so
 * a role the source check closed is not silently reopened. An active or stale
 * imported listing is closed only when its board was read successfully and no
 * longer lists the posting; a board that failed to load closes nothing.
 */
export function planImport({
  boards,
  existing,
  checkedAt,
  totalCap = DEFAULT_TOTAL_CAP,
}) {
  const known = new Set(existing.map((job) => job.slug));
  const publish = [];
  const skipped = [];
  const listedByBoard = new Map();
  for (const { company, postings, error } of boards) {
    if (error) continue;
    const key = `${company.provider}:${company.board}`;
    listedByBoard.set(
      key,
      new Set(postings.map((posting) => posting.externalId)),
    );
    const cap =
      Number.isInteger(company.cap) && company.cap > 0
        ? company.cap
        : DEFAULT_PER_COMPANY_CAP;
    const relevant = postings
      .filter((posting) => isRelevant(posting, company))
      .sort((a, b) => String(b.postedAt).localeCompare(String(a.postedAt)));
    const activeForCompany = existing.filter(
      (job) =>
        (job.status === "active" || job.status === "stale_pending_review") &&
        importedRef(job.curationNote)?.board === company.board,
    ).length;
    let room = Math.max(0, cap - activeForCompany);
    const seenTitles = new Set();
    for (const posting of relevant) {
      const titleKey = roleKey(posting.title);
      if (seenTitles.has(titleKey)) continue;
      seenTitles.add(titleKey);
      const mapped = toListing(posting, company, checkedAt);
      if (!mapped.ok) {
        skipped.push({
          company: company.slug,
          title: posting.title,
          reasons: mapped.reasons,
        });
        continue;
      }
      if (known.has(mapped.listing.slug)) continue;
      if (room <= 0) break;
      room -= 1;
      known.add(mapped.listing.slug);
      publish.push(mapped.listing);
    }
  }
  const activeTotal = existing.filter((job) => job.status === "active").length;
  const budget = Math.max(0, totalCap - activeTotal);
  // The board is the source of truth for an imported role: still listed means
  // verified today (and a stale one comes back); gone means closed. A board
  // that failed to load, or a company removed from the list, changes nothing
  // here; the removed company's roles are closed by `retired`.
  const configured = new Set(
    boards.map(({ company }) => `${company.provider}:${company.board}`),
  );
  const close = [];
  const revalidate = [];
  const reactivate = [];
  const retired = [];
  for (const job of existing) {
    if (job.status !== "active" && job.status !== "stale_pending_review")
      continue;
    const ref = importedRef(job.curationNote);
    if (!ref) continue;
    const key = `${ref.provider}:${ref.board}`;
    if (!configured.has(key)) {
      retired.push(job.slug);
      continue;
    }
    const listed = listedByBoard.get(key);
    if (!listed) continue;
    if (!listed.has(ref.externalId)) close.push(job.slug);
    else if (job.status === "active") revalidate.push(job.slug);
    else reactivate.push(job.slug);
  }
  return {
    publish: publish.slice(0, budget),
    close,
    revalidate,
    reactivate,
    retired,
    skipped,
  };
}
