import { comparisonGuidance } from "./comparison-guidance.js";
import { SITE_URL } from "./platforms.js";
import {
  filterEntriesByQuery,
  rankSearchEntries,
} from "./registry-search-delegate-lib.js";

// Only route unambiguous tasks into a reviewed comparison. Normal directory
// search remains open to all entries, including named products outside a guide.
function taskTopic(query) {
  const task = query.replace(/\bclaude[- ]code\b/g, "");
  const has = (pattern) => pattern.test(task);
  const local = has(/\b(localhost|127\.0\.0\.1|local(?:ly)?|on my machine)\b/);
  const remote = has(/\b(cloud|hosted|remote)\b/);
  if (
    has(/\b(browsers?|playwright|browserbase|end[- ]to[- ]end|e2e)\b/) &&
    (local || remote)
  ) {
    if (local && remote) return ["browser-automation"];
    return [
      "browser-automation",
      local ? "playwright-mcp-server" : "browserbase-mcp-server",
    ];
  }
  if (
    has(/\b(librar(?:y|ies)|package|sdk|framework)\b/) &&
    has(/\b(docs?|documentation|api reference)\b/)
  ) {
    if (
      !has(/\b(gitmcp|ref|github|private)\b/) &&
      has(/\b(versions?|installed)\b/)
    )
      return ["docs", "context7-mcp-server"];
    return ["docs"];
  }
  if (has(/\bweb search\b/) && !has(/\b(local|offline)\b/)) return ["search"];
  if (
    !remote &&
    !has(/\b(phone|spam|telephone|inbound|voip)\b/) &&
    has(
      /\b(callers|call graph|(?:functions?|methods?|classes) depend on|calls? (this|a|the|my) (function|method)|who calls|call sites?)\b/,
    )
  ) {
    return ["code-search", "codegraphcontext-mcp-server"];
  }
  if (
    has(
      /\b(tree[- ]sitter|symbols?|definitions?|codebase|source code|repo(?:sitory)?|code)\b/,
    ) &&
    has(
      /\b(search|index(?:ing)?|lookup|retrieve|locate|navigate|references)\b/,
    ) &&
    !has(/\b(web search|search engine|search console)\b/)
  ) {
    if (remote) return null;
    if (has(/\b(tree[- ]sitter)\b/))
      return ["code-search", "jcodemunch-mcp-server"];
    if (
      has(/\b(symbols?|definitions?)\b/) &&
      has(/\b(references|navigate|go to)\b/)
    )
      return ["code-search", "serena-mcp-server"];
    if (has(/\bsemantic\b/)) return ["code-search", "chunkhound-mcp-server"];
    return ["code-search"];
  }
  if (
    has(/\b(linear|jira|asana|notion)\b/) &&
    has(/\b(issues?|tickets?|workspace|tasks?|sprint|cycle|project|wiki)\b/)
  )
    return ["project-management"];
  if (
    has(/\b(github|gitlab|cloudflare|netlify)\b/) &&
    has(
      /\b(pull requests?|prs?|merge requests?|issues?|dns|workers?|deploy\w*|pipelines?)\b/,
    )
  )
    return ["devops"];
  if (
    has(/\b(redis|mongodb|supabase|postgres(?:ql)?)\b/) &&
    has(/\b(cache|queries|query|database|keys|schema|collections?|tables?)\b/)
  )
    return ["database"];
  return null;
}

export function rankWorkflow(entries, query, category) {
  const fallback = () =>
    rankSearchEntries(filterEntriesByQuery(entries, query), query);
  // A generic model mention is insufficient for a tracing request.
  if (
    /\b(llms?|model)\b/.test(query) &&
    /\b(traces?|tracing|observability)\b/.test(query)
  ) {
    const relevant = entries.filter((entry) =>
      /\b(traces?|tracing|observability|opentelemetry)\b/i.test(
        [entry.title, entry.description, ...(entry.tags || [])].join(" "),
      ),
    );
    return rankSearchEntries(filterEntriesByQuery(relevant, query), query);
  }
  if (category && category !== "mcp") return fallback();
  const topic = taskTopic(query);
  if (!topic) return fallback();
  const [name, required] = topic;
  const slug = name + "-mcp-servers";
  const guide = comparisonGuidance[slug];
  const options = Object.keys(guide.advice);
  const words = new Set(
    query.replace(/\bpostgresql\b/g, "postgres").split(/[^a-z0-9]+/),
  );
  if (name === "code-search" && /\b(github|gitlab|sourcegraph)\b/.test(query))
    return fallback();
  const named = options.filter((key) => {
    const product = key.split("-")[0];
    return product !== "code" && words.has(product);
  });
  const candidates = entries.filter(
    (entry) =>
      entry.category === "mcp" &&
      options.includes(entry.slug) &&
      (!required || entry.slug === required) &&
      (!named.length || named.includes(entry.slug)),
  );
  return rankSearchEntries(candidates, query).map((item) => ({
    ...item,
    workflow: {
      comparisonUrl: SITE_URL + "/compare/" + slug,
      tryFirst: guide.first,
      fit: guide.advice[item.entry.slug],
      check: guide.check,
    },
  }));
}
