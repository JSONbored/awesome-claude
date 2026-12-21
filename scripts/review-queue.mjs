// gh api uses a read-only GraphQL query. Output stays on stdout or in an exclusive private file.
// node scripts/review-queue.mjs --html queue.html
import { execFileSync } from "node:child_process";
import { writeFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { referralLinks } from "./lib/destination-scan.mjs";

const query = `query($after:String){
  repository(owner:"JSONbored", name:"awesome-claude"){
    pullRequests(states:OPEN,first:25,after:$after,orderBy:{field:CREATED_AT,direction:ASC}){
      pageInfo{hasNextPage endCursor}
      nodes{
        number title isDraft createdAt updatedAt headRefOid body author{login} reviewDecision
        files(first:2){totalCount nodes{path}}
        comments(last:40){totalCount nodes{author{login} authorAssociation createdAt body}}
        reviews(last:40){totalCount nodes{author{login} authorAssociation submittedAt state body commit{oid}}}
        reviewThreads(first:25){pageInfo{hasNextPage} nodes{comments(last:10){totalCount nodes{author{login} authorAssociation createdAt body}}}}
        commits(last:1){nodes{commit{oid statusCheckRollup{contexts(first:100){totalCount nodes{
          ... on CheckRun{name conclusion status completedAt startedAt checkSuite{app{slug}}}
          ... on StatusContext{context state}
        }}}}}}
      }
    }
  }
}`;
export function loadQueue(fetchPage) {
  const rows = [];
  let after;
  do {
    const page = fetchPage(after);
    if (page.errors?.length || !page.data?.repository)
      throw new Error("Incomplete GitHub response");
    const { nodes, pageInfo } = page.data.repository.pullRequests;
    rows.push(...nodes);
    after = pageInfo.hasNextPage ? pageInfo.endCursor : null;
  } while (after);
  return rows;
}
function fetchPage(after) {
  return JSON.parse(
    execFileSync(
      "gh",
      [
        "api",
        "graphql",
        "-f",
        "query=" + query,
        ...(after ? ["-f", "after=" + after] : []),
      ],
      { encoding: "utf8", maxBuffer: 24_000_000 },
    ),
  );
}
const isMaintainer = (item) =>
  ["MEMBER", "OWNER", "COLLABORATOR"].includes(item.authorAssociation);
const oldRule =
  /ongoing free|free (?:plan|tier|workflow|allowance)|commercial tool form|commercial submission|no deadline|our (?:fault|side)|routing (?:check|failure)|tools_category_routing/i;
const time = (item) => item.submittedAt || item.createdAt;
export function queueRow(pr, now = Date.now()) {
  const { reviews, comments, files } = pr;
  const head = pr.headRefOid;
  const commit = pr.commits.nodes[0]?.commit;
  const checks = commit?.statusCheckRollup?.contexts;
  const gate = checks?.nodes
    .filter(
      (c) =>
        c.name === "required-pr-gate" &&
        (!c.checkSuite || c.checkSuite.app?.slug === "github-actions"),
    )
    .sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)))[0];
  const ci =
    commit?.oid !== head
      ? "Stale revision"
      : checks && checks.totalCount > checks.nodes.length
        ? "Incomplete"
        : !gate
          ? "Missing"
          : gate.status !== "COMPLETED"
            ? "Running"
            : gate.conclusion === "SUCCESS"
              ? "Passed"
              : gate.conclusion === "FAILURE"
                ? "Failed"
                : gate.conclusion || "Unknown";
  const threads =
    pr.reviewThreads?.nodes.map((thread) => thread.comments) ?? [];
  const history = [
    ...reviews.nodes,
    ...comments.nodes,
    ...threads.flatMap((t) => t.nodes),
  ]
    .filter((i) => time(i))
    .sort((a, b) => time(a).localeCompare(time(b)));
  const maintainerReviews = history.filter(
    (i) =>
      isMaintainer(i) &&
      ["APPROVED", "CHANGES_REQUESTED", "DISMISSED"].includes(i.state),
  );
  const latest = maintainerReviews.at(-1);
  const pending =
    latest?.state === "CHANGES_REQUESTED" && pr.reviewDecision !== "APPROVED";
  const incomplete =
    pr.reviewThreads?.pageInfo?.hasNextPage ||
    [reviews, comments, ...threads].some((c) => c.totalCount > c.nodes.length);
  const response = history.findLast(
    (i) => pr.author?.login && i.author?.login === pr.author.login,
  );
  const revised =
    latest && (latest.commit?.oid !== head || latest.state === "DISMISSED");
  const replied = response && latest && time(response) > time(latest);
  const outstanding = maintainerReviews.filter(
    (i) => i.state === "CHANGES_REQUESTED" && i.commit?.oid === head,
  );
  const first = outstanding[0];
  const disputed =
    first &&
    history.some(
      (i) => isMaintainer(i) && time(i) >= time(first) && oldRule.test(i.body),
    );
  const days = first
    ? Math.floor((now - Date.parse(time(first))) / 86400000)
    : 0;
  const uncertain =
    first &&
    (outstanding.length > 1 ||
      history.some((i) => time(i) > time(first) && !i.state) ||
      maintainerReviews.some(
        (i) => time(i) > time(first) && i.state !== "CHANGES_REQUESTED",
      ));
  const failedChecks = [
    ...new Set(
      (checks?.nodes ?? [])
        .filter(
          (c) =>
            c.name !== "required-pr-gate" &&
            (["FAILURE", "TIMED_OUT", "ACTION_REQUIRED"].includes(
              c.conclusion,
            ) ||
              ["FAILURE", "ERROR"].includes(c.state)),
        )
        .map((c) => c.name || c.context)
        .filter(Boolean),
    ),
  ];
  const lane = pr.isDraft
    ? "Draft"
    : incomplete
      ? "Read full discussion"
      : revised || replied
        ? "Review response or revision"
        : disputed
          ? "Check superseded criteria"
          : ci !== "Passed" || failedChecks.length
            ? "Inspect checks"
            : pending
              ? days >= 7 && !uncertain
                ? "Check inactivity"
                : "Outstanding request"
              : "Editorial review";
  const content = files.nodes.filter((f) =>
    /^content\/[^/]+\/[^/]+\.mdx$/.test(f.path),
  );
  const flags = [];
  if (failedChecks.length) flags.push("Inspect " + failedChecks.join(", "));
  if (
    ci === "Missing" ||
    ci === "Incomplete" ||
    ci === "CANCELLED" ||
    ci === "Stale revision"
  )
    flags.push("Maintainer to verify check coverage");
  if (
    ci === "Passed" &&
    !failedChecks.length &&
    pending &&
    first &&
    !uncertain &&
    !disputed &&
    !replied &&
    !revised &&
    !incomplete &&
    !pr.isDraft
  )
    flags.push(
      "Recheck applicability " +
        new Date(Date.parse(time(first)) + 7 * 86400000)
          .toISOString()
          .slice(0, 16)
          .replace("T", " ") +
        " UTC",
    );
  if (content.length && files.totalCount !== 1)
    flags.push("Check submission scope");
  if (!content.length) flags.push("Maintenance");
  if (
    content.length &&
    !/working example|reproducible|actual result|demo|returned/i.test(pr.body)
  )
    flags.push("Verify example");
  if (referralLinks(pr.body).length) flags.push("Inspect linked destinations");
  if (disputed) flags.push("Recheck applicability");
  if (ci !== "Passed") flags.push("Diagnose before requesting edits");
  if (revised) flags.push("Review new head");
  return {
    number: pr.number,
    title: pr.title,
    author: pr.author?.login || "Unknown",
    created: pr.createdAt,
    updated: pr.updatedAt,
    head,
    reviewed: latest?.commit?.oid,
    requested: first?.submittedAt,
    reply: response && time(response),
    lane,
    ci,
    flags,
    files: files.nodes.map((f) => f.path),
  };
}
const escape = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
export function queueHtml(rows) {
  const lanes = [...new Set(rows.map((r) => r.lane))];
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer">
 <title>Directory review queue</title><style>body{font:15px system-ui;margin:4%;color:#20312a}table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:.8em;border-bottom:1px solid #ddd;vertical-align:top}th{position:sticky;top:0;background:#f2f6f3}small{display:block;color:#546a5d;margin-top:.4em}a{color:#145944}select,input{font:inherit;padding:.45em;max-width:95%}b{color:#945316}td{overflow-wrap:anywhere}</style>
 <h1>Review queue · ${rows.length}</h1><p>Oldest first · ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC</p>
 <p>Verify the current diff, source, operator, billing, permissions and real output. Recheck earlier requests against current criteria before counting seven unanswered days. No automatic decisions.</p>
 <label>Next step <select id="lane"><option value="">All</option>${lanes.map((l) => `<option value="${escape(l)}">${escape(l)} (${rows.filter((r) => r.lane === l).length})</option>`).join("")}</select></label>
 <input id="find" aria-label="Search" placeholder="PR, author or resource">
 <table><thead><tr><th>Submission</th><th>Next step</th><th>Required check</th><th>Timeline · UTC</th></tr></thead><tbody>${rows.map((r) => `<tr data-lane="${escape(r.lane)}"><td><a href="https://github.com/JSONbored/awesome-claude/pull/${Number(r.number)}">#${Number(r.number)} ${escape(r.title)}</a><small>${escape(r.author)} · ${escape(r.head.slice(0, 9))}</small><small>${escape(r.files.join(", "))}<br>Last reviewed ${escape(r.reviewed?.slice(0, 9) || "—")}</small></td><td><b>${escape(r.lane)}</b><small>${escape(r.flags.join(" · "))}</small></td><td>${escape(r.ci)}</td><td>Opened ${escape(r.created.slice(0, 10))}<small>Last activity ${escape(r.updated.slice(0, 10))}<br>Request ${escape(r.requested?.slice(0, 10) || "—")}<br>Response ${escape(r.reply?.slice(0, 10) || "—")}</small></td></tr>`).join("")}</tbody></table>
 <script>const lane=document.querySelector('#lane'),term=document.querySelector('#find');function filter(){for(const row of document.querySelectorAll('tbody tr'))row.hidden=!!(lane.value&&row.dataset.lane!==lane.value)||!row.textContent.toLowerCase().includes(term.value.toLowerCase())}lane.onchange=term.oninput=filter;</script></html>`;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const rows = (
    process.argv.includes("--stdin")
      ? JSON.parse(readFileSync(0, "utf8"))
      : loadQueue(fetchPage)
  )
    .map((pr) => queueRow(pr))
    .sort((a, b) => a.created.localeCompare(b.created));
  const index = process.argv.indexOf("--html");
  if (index >= 0)
    writeFileSync(process.argv[index + 1], queueHtml(rows), {
      mode: 0o600,
      flag: "wx",
    });
  else process.stdout.write(JSON.stringify(rows, null, 2) + "\n");
}
