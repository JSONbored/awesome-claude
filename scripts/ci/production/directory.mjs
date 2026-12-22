import { appendFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const origin = "https://heyclau.de";
const slug = /^[a-z0-9][a-z0-9-]{0,149}$/;
const dayMs = 86400000;

// Parse hints only. Never run commands, resolve arbitrary hosts or follow redirects.
export function targets(entry) {
  const commands = String(entry.installCommand ?? "").slice(0, 2000);
  const npmCommand = commands.match(
    /\bnpx\s+(?:(?:-y|--yes)\s+)?((?:@[a-z0-9._-]+\/)?[a-z0-9][a-z0-9._-]*)(?:@([^\s]+))?(?=\s|$)/i,
  );
  let npm = npmCommand?.[1];
  const pythonCommand = commands.match(
    /\buvx\s+(?:--python\s+[0-9.]+\s+)?(?:--from\s+)?([a-z0-9][a-z0-9._-]*)(?:(?:==|@)([^\s]+))?(?=\s|$)/i,
  );
  let pypi = pythonCommand?.[1];
  const exact = /^\d{1,9}\.\d{1,9}\.\d{1,9}$/;
  const npmPin = npmCommand?.[2];
  const pythonPin = pythonCommand?.[2];
  let repo;
  let docs;
  for (const raw of [
    entry.repoUrl,
    entry.githubUrl,
    entry.packageUrl,
    entry.documentationUrl,
    entry.websiteUrl,
  ]) {
    if (!raw) continue;
    let u;
    try {
      u = new URL(raw);
    } catch {
      continue;
    }
    if (u.protocol !== "https:" || u.port || u.username || u.password) continue;
    if (u.hostname === "github.com") {
      const match = u.pathname.match(
        /^\/([a-z0-9-]+\/[a-z0-9_][a-z0-9._-]*)(?:\/|$)/i,
      );
      if (match) repo ??= match[1].replace(/\.git$/i, "");
    } else if (["www.npmjs.com", "npmjs.com"].includes(u.hostname)) {
      npm ??= u.pathname.match(
        /^\/package\/((?:@[a-z0-9._-]+\/)?[a-z0-9][a-z0-9._-]*)(?:\/|$)/i,
      )?.[1];
    } else if (u.hostname === "pypi.org") {
      pypi ??= u.pathname.match(
        /^\/(?:project|pypi)\/([a-z0-9][a-z0-9._-]*)(?:\/|$)/i,
      )?.[1];
    } else if (
      [
        "modelcontextprotocol.io",
        "code.claude.com",
        "docs.anthropic.com",
        "platform.claude.com",
        "docs.github.com",
      ].includes(u.hostname) &&
      /^\/[a-z0-9/_-]+$/i.test(u.pathname)
    ) {
      docs ??= u.origin + u.pathname;
    }
  }
  return [
    repo && ["GitHub", "https://api.github.com/repos/" + repo],
    npm && [
      "npm",
      "https://registry.npmjs.org/" + encodeURIComponent(npm) + "/latest",
    ],
    pypi && ["PyPI", "https://pypi.org/pypi/" + pypi + "/json"],
    npm &&
      exact.test(npmPin) && [
        "npm pin",
        "https://registry.npmjs.org/" + encodeURIComponent(npm) + "/" + npmPin,
      ],
    pypi &&
      exact.test(pythonPin) && [
        "PyPI pin",
        "https://pypi.org/pypi/" + pypi + "/" + pythonPin + "/json",
      ],
    docs && ["Docs", docs],
  ].filter(Boolean);
}

export function finding(kind, status, data, now = Date.now()) {
  if (status === 404 || status === 410) return "missing";
  if (status >= 300 && status < 400) return "redirect";
  if (status !== 200) return "unavailable (" + status + ")";
  if (data?.archived) return "archived";
  if (data?.deprecated || data?.info?.yanked) return "deprecated or yanked";
  const released = data?.urls?.[0]?.upload_time_iso_8601;
  if (released && now - Date.parse(released) > 730 * dayMs)
    return "release over two years old";
  if (kind === "GitHub" && now - Date.parse(data?.pushed_at) > 730 * dayMs)
    return "no pushes for two years";
  return null;
}

export function reviewNotes(entry) {
  const notes = [];
  if (
    ["mcp", "skills", "plugins", "hooks", "commands", "statuslines"].includes(
      entry.category,
    ) &&
    (!entry.safetyNotes?.length || !entry.privacyNotes?.length)
  )
    notes.push("check safety and privacy notes");
  const copy = [
    entry.description,
    entry.cardDescription,
    entry.seoDescription,
  ].join(" ");
  if (/\b(?:free|paid|pricing|credits|subscription|unlimited)\b/i.test(copy))
    notes.push("verify plan and access claims");
  if (/\b(?:read[- ]only|no writes|\d+ tools?|never stores)\b/i.test(copy))
    notes.push("verify capability claims");
  return notes;
}

async function read(url, kind) {
  const response = await fetch(url, {
    method: kind === "Docs" ? "HEAD" : "GET",
    redirect: "manual",
    signal: AbortSignal.timeout(10000),
    headers: { "user-agent": "HeyClaude directory maintenance" },
  });
  if (response.status !== 200 || kind === "Docs") {
    await response.body?.cancel();
    return [response.status, null];
  }
  return [200, await response.json()];
}

async function readArtifact(url, load) {
  const failures = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await delay(1000);
    try {
      const [code, data] = await load(url);
      if (code === 200) return { data, failures };
      failures.push("HTTP " + code);
      if (code < 500 && code !== 408) break;
    } catch (error) {
      failures.push(
        error instanceof SyntaxError
          ? "invalid JSON"
          : error?.name === "TimeoutError"
            ? "timeout"
            : "request failed",
      );
    }
  }
  return { data: undefined, failures };
}

export async function readDetail(key, load = read) {
  const { data, failures } = await readArtifact(
    origin + "/data/entries/" + key + ".json",
    load,
  );
  if (data?.entry && key === data.entry.category + "/" + data.entry.slug)
    return { entry: data.entry, failures };
  if (data !== undefined) failures.push("entry identity mismatch");
  return { entry: null, failures };
}

export async function readIndex(load = read) {
  const { data, failures } = await readArtifact(
    origin + "/data/directory-index.json",
    load,
  );
  if (
    !Array.isArray(data?.entries) ||
    !data.entries.length ||
    data.entries.length !== data.count
  ) {
    if (data !== undefined) failures.push("incomplete index");
    throw Error(
      "Live directory unavailable or incomplete · " + failures.join(" then "),
    );
  }
  return { index: data, failures };
}

async function main() {
  const today = new Date();
  const { index, failures: indexFailures } = await readIndex();
  const list = index.entries
    .map((e) => {
      if (!slug.test(e.category) || !slug.test(e.slug))
        throw Error("Unexpected entry path");
      return e.category + "/" + e.slug;
    })
    .sort();
  const batch = 32;
  const pages = Math.ceil(list.length / batch);
  const page = Math.floor(+today / dayMs) % pages;
  const slice = list.slice(page * batch, (page + 1) * batch);
  const rows = [];
  let checked = 0,
    unavailable = 0,
    loaded = 0;
  for (const key of slice) {
    const flags = [];
    const { entry, failures } = await readDetail(key);
    if (failures.length)
      flags.push(
        (entry ? "detail recovered after " : "detail failed · ") +
          failures.join(" then "),
      );
    if (entry) {
      loaded++;
      flags.push(...reviewNotes(entry));
      const checks = targets(entry);
      if (!checks.length) flags.push("source needs manual verification");
      for (const [kind, url] of checks) {
        checked++;
        try {
          const [code, data] = await read(url, kind);
          const result = finding(kind, code, data);
          if (result) flags.push(kind + " " + result);
          if ([403, 429].includes(code) || code >= 500) unavailable++;
        } catch {
          flags.push(kind + " check unavailable");
          unavailable++;
        }
      }
    }
    if (flags.length)
      rows.push(
        "- [" +
          key +
          "](" +
          origin +
          "/entry/" +
          key +
          ") — " +
          flags.join(", "),
      );
  }
  const report = [
    "## Directory review · " + today.toISOString().slice(0, 10),
    "",
    ...(indexFailures.length
      ? ["Index recovered after " + indexFailures.join(" then ") + ".", ""]
      : []),
    "Batch " +
      (page + 1) +
      " of " +
      pages +
      ". Loaded " +
      loaded +
      " of " +
      slice.length +
      " entries, attempted " +
      checked +
      " source checks, " +
      unavailable +
      " unavailable.",
    "",
    "Review these signals manually. Registry checks cover latest releases and simple x.y.z pins in npx and uvx commands. Other versions, hosts and runtime behavior need separate verification.",
    "",
    ...rows,
    "",
  ].join("\n");
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
  if (loaded !== slice.length || (checked > 0 && unavailable === checked))
    throw Error("Incomplete directory report");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main();
