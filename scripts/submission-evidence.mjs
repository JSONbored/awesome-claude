#!/usr/bin/env node
// Collects what is public about the submitted entries of open pull requests, for the person or the
// agent that reviews them (.claude/skills/reviewing-submissions/SKILL.md):
//
//   node scripts/submission-evidence.mjs --out evidence [--pr 6193,6201]
//
// Without numbers it takes all open submissions. A number can also name one that is merged.
//
// For each pull request it writes a folder with the entry, evidence.json, the pages that the entry
// links to and the text files of its repository and packages, and one plans.json with the servers
// that the next job starts. It reads only. It runs nothing of a submission, sends the GitHub token
// to api.github.com alone and decides nothing. Everything it writes down is somebody else's text.
import dns from "node:dns/promises";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { gunzipSync } from "node:zlib";

import { packageOfCommand } from "../packages/mcp/src/command-package-lib.js";
import { buildContentEntryFromMdx } from "../packages/registry/src/content-builder-lib.js";
import { parseSafeFrontmatter } from "../packages/registry/src/frontmatter-lib.js";
import { entryRepositories, extractUrls } from "./lib/destination-scan.mjs";
import {
  configCommands,
  installCommands,
  parseConfig,
} from "./lib/entry-packages.mjs";
import { setupKey } from "./lib/server-checks.mjs";
import {
  daysSince,
  oneLine,
  plainFields,
  relatedEntries,
  rewardNotes,
  sourceNotes,
  tarFiles,
  wordNotes,
} from "./lib/submission-evidence.mjs";
import { startPlan } from "./server-check/start-plan.mjs";

const REPOSITORY = "JSONbored/awesome-claude";
const API = "https://api.github.com";
const ENTRY_FILE = /^content\/([a-z-]+)\/([a-z0-9][a-z0-9-]*)\.mdx$/;
const MAX_PAGES = 30;
const MAX_ARCHIVE = 60_000_000;
const MAX_WRITTEN = 3_000_000;
const PAGE_TEXT = 15_000;
const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "";

const option = (name) => {
  const at = process.argv.indexOf(name);
  return at < 0 ? "" : (process.argv[at + 1] ?? "");
};

const PRIVATE = new net.BlockList();
for (const [range, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["168.63.129.16", 32],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
])
  PRIVATE.addSubnet(range, bits, "ipv4");
for (const [range, bits] of [
  ["::", 127],
  ["fc00::", 7],
  ["fe80::", 10],
])
  PRIVATE.addSubnet(range, bits, "ipv6");

/** Fetches a public address, one redirect at a time, without credentials unless `headers` has them. */
async function get(address, { headers = {}, max = 1_500_000 } = {}) {
  const chain = [];
  let url = address;
  try {
    for (let hop = 0; hop < 6; hop += 1) {
      const { protocol, hostname } = new URL(url);
      if (!/^https?:$/.test(protocol))
        return { status: "no web address", chain };
      const found = await dns.lookup(hostname, { all: true });
      if (
        found.some(({ address: ip, family }) =>
          PRIVATE.check(ip, `ipv${family}`),
        )
      )
        return { status: "private address", chain };
      const response = await fetch(url, {
        redirect: "manual",
        headers: {
          "user-agent": "heyclaude-submission-evidence",
          accept: "*/*",
          ...headers,
        },
        signal: AbortSignal.timeout(30_000),
      });
      chain.push(`${response.status} ${url}`);
      const next = response.headers.get("location");
      if (response.status >= 300 && response.status < 400 && next) {
        await response.body?.cancel();
        const target = new URL(next, url);
        // A login that was meant for one host stays there.
        if (target.host !== new URL(url).host) headers = {};
        url = target.href;
        continue;
      }
      const parts = [];
      let size = 0;
      for await (const part of response.body ?? []) {
        parts.push(part);
        size += part.length;
        if (size > max) break;
      }
      return {
        status: response.status,
        type: response.headers.get("content-type") ?? "",
        bytes: Buffer.concat(parts),
        cut: size > max,
        chain,
        url,
      };
    }
    return { status: "too many redirects", chain };
  } catch (error) {
    return { status: error.cause?.code ?? error.code ?? error.name, chain };
  }
}

async function json(url, headers) {
  const answer = await get(url, { headers, max: 20_000_000 });
  if (answer.status !== 200) return undefined;
  try {
    return JSON.parse(answer.bytes.toString("utf8"));
  } catch {
    return undefined;
  }
}

const github = (pathname) =>
  json(`${API}${pathname}`, {
    accept: "application/vnd.github+json",
    "x-github-api-version": "2022-11-28",
    ...(TOKEN ? { authorization: `Bearer ${TOKEN}` } : {}),
  });

const plainText = (html) =>
  html
    .replace(/<(script|style|svg|noscript)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#(?:x27|39);/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

/** Writes somebody else's file as plain text: never outside `folder`, never under a name that a tool loads by itself. */
function keep(folder, name, text) {
  const safe = name
    .split("/")
    .filter((part) => part && part !== "." && part !== "..")
    .map((part) =>
      part
        .replace(/[^\w.@+ -]/g, "_")
        // An upload leaves hidden files out.
        .replace(/^\./, "dot.")
        .slice(0, 100),
    )
    .join("/");
  if (!safe) return false;
  const file = path.join(folder, `${safe}.txt`);
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
    return true;
  } catch {
    // One name is a file and a folder at once.
    return false;
  }
}

/** The files of a repository or a package: notes on all of them, and the texts in `folder`. */
async function readArchive(url, folder) {
  const answer = await get(url, { max: MAX_ARCHIVE });
  if (answer.status !== 200) return { status: answer.status };
  if (answer.cut) return { status: "too large to read" };
  let archive;
  try {
    archive = tarFiles(
      gunzipSync(answer.bytes, { maxOutputLength: 400_000_000 }),
    );
  } catch {
    return { status: "no archive" };
  }
  let written = 0;
  const left = archive.files
    .toSorted((a, b) => a.text.length - b.text.length)
    .filter(({ name, text }) => {
      written += text.length;
      return written > MAX_WRITTEN || !keep(folder, name, text);
    })
    .map(({ name }) => name);
  return {
    status: "read",
    files: archive.names.length,
    // Text that is not in the folder. A reviewer opens it at its source.
    ...(left.length || archive.skipped.length
      ? { notKept: [...left, ...archive.skipped].slice(0, 60) }
      : {}),
    ...(archive.cut ? { cut: "it has more files than were read" } : {}),
    names: archive.names.slice(0, 80),
    notes: sourceNotes(archive.files),
  };
}

async function repositoryFacts({ owner, repo }, folder) {
  const facts = await github(`/repos/${owner}/${repo}`);
  if (!facts)
    return { repository: `${owner}/${repo}`, status: "cannot be read" };
  const [account, releases, readme, people, source] = await Promise.all([
    github(`/users/${facts.owner.login}`),
    github(`/repos/${owner}/${repo}/releases?per_page=3`),
    get(`https://raw.githubusercontent.com/${owner}/${repo}/HEAD/README.md`),
    github(`/repos/${owner}/${repo}/contributors?per_page=10`),
    readArchive(
      `https://codeload.github.com/${owner}/${repo}/tar.gz/HEAD`,
      path.join(folder, "source", `${owner}--${repo}`),
    ),
  ]);
  return {
    repository: facts.full_name,
    description: oneLine(facts.description, 300),
    homepage: facts.homepage,
    createdDaysAgo: daysSince(facts.created_at),
    pushedDaysAgo: daysSince(facts.pushed_at),
    stars: facts.stargazers_count,
    openIssues: facts.open_issues_count,
    hasIssues: facts.has_issues,
    archived: facts.archived,
    fork: facts.fork,
    license: facts.license?.spdx_id ?? null,
    contributors: (people ?? []).map((person) => person.login),
    releases: (releases ?? []).map(
      (release) => `${release.tag_name} ${release.published_at?.slice(0, 10)}`,
    ),
    owner: account && {
      login: account.login,
      type: account.type,
      name: account.name,
      site: account.blog,
      createdDaysAgo: daysSince(account.created_at),
      repositories: account.public_repos,
    },
    rewards: rewardNotes(
      readme.status === 200 ? readme.bytes.toString("utf8") : "",
    ),
    source,
  };
}

async function packageFacts(key, folder) {
  const [registry, name] = key.split(/:(.*)/s);
  const place = path.join(folder, "source", key.replace(/[^\w.@-]+/g, "--"));
  if (registry === "npm") {
    const record = await json(
      `https://registry.npmjs.org/${name.replace("/", "%2f")}`,
    );
    if (!record) return { package: key, status: "not found" };
    const latest = record["dist-tags"]?.latest;
    const version = record.versions?.[latest] ?? {};
    return {
      package: key,
      latest,
      releasedDaysAgo: daysSince(record.time?.[latest]),
      createdDaysAgo: daysSince(record.time?.created),
      versions: Object.keys(record.versions ?? {}).length,
      publishers: (record.maintainers ?? []).map((person) => person.name),
      repository: record.repository?.url ?? null,
      deprecated: version.deprecated ?? null,
      license: version.license ?? null,
      dependencies: Object.keys(version.dependencies ?? {}),
      source:
        version.dist?.tarball &&
        (await readArchive(version.dist.tarball, place)),
    };
  }
  if (registry === "pypi") {
    const record = await json(`https://pypi.org/pypi/${name}/json`);
    if (!record) return { package: key, status: "not found" };
    const file = record.urls?.find(
      (one) => one.packagetype === "sdist" && one.url.endsWith(".tar.gz"),
    );
    return {
      package: key,
      latest: record.info.version,
      releasedDaysAgo: daysSince(record.urls?.[0]?.upload_time_iso_8601),
      versions: Object.keys(record.releases ?? {}).length,
      author: oneLine(record.info.author || record.info.author_email),
      repository: record.info.project_urls ?? null,
      license:
        record.info.license_expression ?? oneLine(record.info.license, 60),
      dependencies: record.info.requires_dist ?? [],
      source: file
        ? await readArchive(file.url, place)
        : { status: "has no source archive" },
    };
  }
  return { package: key, status: "read by hand" };
}

const registrations = new Map();
/** The day a domain was registered. One question at a time, since the directory of registries counts them. */
function registeredOn(domain) {
  if (!registrations.has(domain)) {
    const before = [...registrations.values()].at(-1);
    registrations.set(
      domain,
      (async () => {
        await before;
        const url = /\.(?:com|net)$/.test(domain)
          ? `https://rdap.verisign.com/${domain.split(".").at(-1)}/v1/domain/${domain}`
          : `https://rdap.org/domain/${domain}`;
        const record =
          (await json(url)) ?? (await pause(5_000), await json(url));
        return record?.events?.find(
          ({ eventAction }) => eventAction === "registration",
        )?.eventDate;
      })(),
    );
  }
  return registrations.get(domain);
}

const QUAD9 = new dns.Resolver({ timeout: 5_000, tries: 3 });
QUAD9.setServers(["9.9.9.9", "149.112.112.112"]);
/** Whether Quad9 knows an address. It says that there is none for a name that it blocks. */
async function quad9Status(host) {
  try {
    await QUAD9.resolve4(host);
    return "known";
  } catch (error) {
    return error.code === "ENOTFOUND"
      ? "none"
      : error.code === "ENODATA"
        ? "known"
        : undefined;
  }
}

/** What two resolvers that filter malware say about a name, and since when it is registered. */
async function domainFacts(host) {
  const ask = (server) =>
    json(`${server}?name=${encodeURIComponent(host)}&type=A`, {
      accept: "application/dns-json",
    });
  const [open, cloudflare, quad9] = await Promise.all([
    ask("https://cloudflare-dns.com/dns-query"),
    ask("https://security.cloudflare-dns.com/dns-query"),
    quad9Status(host),
  ]);
  const addresses = (answer) =>
    (answer?.Answer ?? [])
      .filter(({ type }) => type === 1)
      .map(({ data }) => data);
  const resolves = addresses(open).length > 0;
  let registered = null;
  const labels = host.split(".");
  for (
    let count = 2;
    count <= Math.min(3, labels.length) && !registered;
    count += 1
  )
    registered = await registeredOn(labels.slice(-count).join("."));
  return {
    host,
    resolves,
    blocked: [
      ...(addresses(cloudflare).includes("0.0.0.0") ? ["Cloudflare"] : []),
      ...(resolves && quad9 === "none" ? ["Quad9"] : []),
    ],
    ...(open && cloudflare && quad9 ? {} : { incomplete: true }),
    registeredDaysAgo: daysSince(registered),
  };
}

async function pageFacts(url, folder) {
  const answer = await get(url);
  const body = answer.bytes?.toString("utf8") ?? "";
  const isHtml =
    /html/.test(answer.type ?? "") || /^\s*<(?:!doctype|html)/i.test(body);
  const words = isHtml ? plainText(body) : body;
  const place = url
    .replace(/^https?:\/\//, "")
    .replace(/[^\w.-]+/g, "_")
    .slice(0, 90);
  if (answer.status === 200 && words)
    keep(path.join(folder, "pages"), place, words.slice(0, PAGE_TEXT));
  return {
    url,
    status: answer.status,
    ...(answer.chain.length > 1 ? { redirects: answer.chain } : {}),
    title: oneLine(
      plainText(/<title[^>]*>([^<]{0,300})/i.exec(body)?.[1] ?? ""),
    ),
    // Without its scripts a page that is made in the browser has no words.
    ...(isHtml && words.length < 200
      ? { note: "the page needs a browser" }
      : {}),
    rewards: rewardNotes(body),
  };
}

/** Runs `work` on every item, a few at a time. */
async function each(items, work, atOnce = 6) {
  const results = [];
  const queue = [...items.entries()];
  await Promise.all(
    Array.from({ length: atOnce }, async () => {
      for (let next = queue.shift(); next; next = queue.shift())
        results[next[0]] = await work(next[1]).catch((error) => ({
          error: oneLine(error?.message),
        }));
    }),
  );
  return results;
}

const contentRoot = path.resolve("content");
const listed = fs
  .readdirSync(contentRoot, { recursive: true })
  .filter((name) => name.endsWith(".mdx"))
  .map((name) => ({
    ...parseSafeFrontmatter(
      fs.readFileSync(path.join(contentRoot, name), "utf8"),
    ).data,
    key: name.replaceAll(path.sep, "/").replace(/\.mdx$/, ""),
  }));

async function submissionFacts(pull, others, out) {
  const folder = path.join(out, String(pull.number));
  const files =
    (await github(
      `/repos/${REPOSITORY}/pulls/${pull.number}/files?per_page=100`,
    )) ?? [];
  const entryFile = files.find(
    (file) => ENTRY_FILE.test(file.filename) && file.status !== "removed",
  );
  const facts = {
    number: pull.number,
    title: pull.title,
    head: pull.head.sha,
    openedDaysAgo: daysSince(pull.created_at),
    draft: pull.draft,
    files: files.map(({ filename, status, additions, deletions }) => ({
      filename,
      status,
      additions,
      deletions,
    })),
  };
  if (!entryFile) return { facts: { ...facts, problem: "has no entry" } };
  const answer = await github(
    `/repos/${REPOSITORY}/contents/${entryFile.filename}?ref=${pull.head.sha}`,
  );
  const source = Buffer.from(answer?.content ?? "", "base64").toString("utf8");
  keep(folder, "entry.mdx", source);
  const [, category, slug] = ENTRY_FILE.exec(entryFile.filename);
  const key = `${category}/${slug}`;
  let entry;
  try {
    entry = buildContentEntryFromMdx({
      category,
      fileName: `${slug}.mdx`,
      filePath: path.join(contentRoot, category, `${slug}.mdx`),
      source,
      repoRoot: path.dirname(contentRoot),
      contentRoot,
    });
  } catch (error) {
    facts.problem = `cannot be read: ${oneLine(error.message)}`;
    entry = plainFields(source);
  }
  const urls = extractUrls(source).filter(
    (url) =>
      URL.canParse(url) &&
      !/\$\{|<|YOUR_|\/\/(?:localhost|127\.|example\.)/i.test(url),
  );
  const hosts = [
    ...new Set(urls.map((url) => new URL(url).hostname.toLowerCase())),
  ].filter(
    (host) =>
      !/(?:^|\.)(?:github\.com|githubusercontent\.com|npmjs\.com|pypi\.org|shields\.io)$/.test(
        host,
      ),
  );
  const commands = [
    ...configCommands(parseConfig(entry.configSnippet)),
    ...installCommands(entry),
  ];
  const packages = [
    ...new Set(commands.map(packageOfCommand).filter(Boolean)),
  ].slice(0, 4);
  // The built entry also names this repository.
  const repositoriesNamed = entryRepositories(
    facts.problem ? entry : parseSafeFrontmatter(source).data,
  );
  const login = pull.user.login;
  const [author, history, repositories, packageList, domains, pages, registry] =
    await Promise.all([
      github(`/users/${login}`),
      github(
        `/search/issues?per_page=50&q=${encodeURIComponent(`repo:${REPOSITORY} type:pr author:${login}`)}`,
      ),
      each(
        repositoriesNamed.slice(0, 3),
        (repo) => repositoryFacts(repo, folder),
        2,
      ),
      each(packages, (name) => packageFacts(name, folder), 2),
      each(hosts.slice(0, 20), domainFacts, 4),
      each(urls.slice(0, MAX_PAGES), (url) => pageFacts(url, folder)),
      category === "mcp"
        ? json(
            `https://registry.modelcontextprotocol.io/v0.1/servers?limit=10&version=latest&search=${encodeURIComponent(slug.replace(/-(?:remote-)?mcp(?:-server)?$/, ""))}`,
          )
        : undefined,
    ]);
  const plan = category === "mcp" ? startPlan(entry) : undefined;
  return {
    plan: plan && {
      slug: String(pull.number),
      setup: setupKey(entry),
      ...plan,
    },
    facts: {
      ...facts,
      key,
      isNew: entryFile.status === "added",
      author: author && {
        login,
        name: author.name,
        site: author.blog,
        company: author.company,
        createdDaysAgo: daysSince(author.created_at),
        repositories: author.public_repos,
        pullsHere: (history?.items ?? []).map(
          (item) =>
            `#${item.number} ${item.pull_request?.merged_at ? "merged" : item.state}: ${oneLine(item.title, 90)}`,
        ),
      },
      related: relatedEntries(entry, listed, { own: key }),
      openToo: others
        .filter(
          (other) => other.number !== pull.number && other.user.login === login,
        )
        .map((other) => `#${other.number} ${oneLine(other.title, 90)}`),
      entryNotes: wordNotes(source, "entry"),
      entryRewards: rewardNotes(source),
      pullNotes: wordNotes(pull.body ?? "", "pull request"),
      repositories,
      packages: packageList,
      domains,
      pages,
      registry: (registry?.servers ?? []).map(({ server }) => ({
        name: server.name,
        version: server.version,
        repository: server.repository?.url,
        remotes: server.remotes?.map((remote) => remote.url),
        packages: server.packages?.map((one) => one.identifier),
      })),
      start: plan
        ? "started in the next step"
        : category === "mcp"
          ? "cannot be started from its config"
          : "nothing to start",
    },
  };
}

const out = path.resolve(option("--out") || "evidence");
const wanted = option("--pr")
  .split(/[\s,]+/)
  .filter(Boolean)
  .map(Number);
if (wanted.some((number) => !Number.isSafeInteger(number)))
  throw new Error("--pr takes numbers");
fs.mkdirSync(out, { recursive: true });

const open = [];
for (let page = 1; page <= 5; page += 1) {
  const pulls = await github(
    `/repos/${REPOSITORY}/pulls?state=open&per_page=100&page=${page}`,
  );
  if (!pulls) throw new Error("GitHub gave no list of pull requests");
  open.push(...pulls);
  if (pulls.length < 100) break;
}
// A submission that is merged already can be reviewed again by its number.
const named = await each(
  wanted.filter((number) => !open.some((pull) => pull.number === number)),
  (number) => github(`/repos/${REPOSITORY}/pulls/${number}`),
);
const theirs = [...open, ...named.filter((pull) => pull?.head)].filter(
  (pull) =>
    pull.user.type === "User" &&
    (wanted.length
      ? wanted.includes(pull.number)
      : !pull.draft &&
        !["OWNER", "MEMBER", "COLLABORATOR"].includes(pull.author_association)),
);
const plans = [];
for (const pull of theirs) {
  // One submission that breaks this must not cost the others their evidence.
  const { facts, plan } = await submissionFacts(pull, open, out).catch(
    (error) => ({
      facts: {
        number: pull.number,
        head: pull.head.sha,
        problem: `broke the collection: ${oneLine(error?.message)}`,
      },
    }),
  );
  if (plan) plans.push(plan);
  fs.mkdirSync(path.join(out, String(pull.number)), { recursive: true });
  fs.writeFileSync(
    path.join(out, String(pull.number), "evidence.json"),
    JSON.stringify(facts, null, 1),
  );
  console.log(`#${pull.number}: ${facts.problem ?? facts.key}`);
}
fs.writeFileSync(path.join(out, "plans.json"), JSON.stringify(plans));
console.log(`${theirs.length} submissions, ${plans.length} servers to start`);
