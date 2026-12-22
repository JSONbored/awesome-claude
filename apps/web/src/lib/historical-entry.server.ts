import { getEntryRedirectTarget, isRetiredEntry } from "./entry-redirects";

const labels: Record<string, string> = {
  mcp: "MCP servers",
  skills: "skills",
  plugins: "plugins",
  agents: "agents",
  hooks: "hooks",
  commands: "commands",
  statuslines: "statuslines",
  rules: "rules",
  guides: "guides",
  collections: "collections",
  tools: "tools",
};

// Answer known old URLs before routing or rendering. Only fixed catalog keys reach the template.
export function historicalEntryResponse(request: Request): Response | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const { pathname, search } = new URL(request.url);
  // A Location without a fragment lets browsers carry over bookmarked sections.
  if (/^\/(?:advertise|sponsors)\/?$/.test(pathname)) {
    return new Response(null, { status: 301, headers: { location: "/sponsor" + search } });
  }
  const match = /^(\/entry)?\/([a-z]+)\/([a-z0-9-]+)(?:\/|(\/llms\.txt))?$/.exec(pathname);
  if (!match) return null;
  const [, prefix, category, slug, text] = match;
  if (prefix && text) return null;
  const to = getEntryRedirectTarget(category, slug);
  if (to)
    return new Response(null, {
      status: 301,
      headers: { location: `${text ? "" : "/entry"}/${to.category}/${to.slug}${text ?? ""}` },
    });
  if (text || !isRetiredEntry(category, slug)) return null;
  return new Response(request.method === "HEAD" ? null : retiredPage(category), {
    status: 410,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, max-age=300, s-maxage=3600",
      "x-robots-tag": "noindex",
    },
  });
}

function retiredPage(category: string) {
  const label = labels[category];
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Listing retired — HeyClaude</title>
<meta name="robots" content="noindex">
<link rel="icon" href="/favicon.svg"><link rel="stylesheet" href="/fonts.css">
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100svh;background:#f7f5ef;color:#24241f;font:1rem/1.55 'DM Sans',system-ui,sans-serif;display:grid;place-items:center;padding:1.5rem}
main{width:min(100%,36rem)}
a{display:inline-flex;align-items:center;gap:.65rem;color:inherit;text-decoration:none;font-weight:600;min-height:44px}
a:hover{text-decoration:underline;text-underline-offset:.25em}
header{padding-bottom:1.25rem;border-bottom:1px solid #8886;display:flex;align-items:center;justify-content:space-between}
header a{font:700 1.35rem 'Space Grotesk',sans-serif;letter-spacing:-.05em}
small{font:500 .8rem 'JetBrains Mono',monospace}
h1{font:700 clamp(2.15rem,7vw,3.55rem)/1.07 'Space Grotesk',sans-serif;letter-spacing:-.055em;margin:2.5rem 0 1rem}
p{font-size:1.1rem;max-width:29rem;margin:0 0 2rem;opacity:.84}
nav{display:flex;align-items:center;gap:.6rem 1.4rem;flex-wrap:wrap}
nav a:first-child{background:#d4ff3a;color:#202119;padding:.7rem 1.1rem;border-radius:.65rem}
@media(prefers-color-scheme:dark){body{background:#171815;color:#f7f5ef}}
</style></head>
<body><main>
<header><a href="/"><img src="/favicon.svg" height="32" width="32" alt="">HeyClaude</a><small>410 / Retired</small></header>
<h1>This listing is retired</h1>
<p>We’ve removed this resource from the directory. Explore current ${label} to find an alternative for your workflow.</p>
<nav aria-label="Explore the directory"><a href="/${category}">Browse ${label} <span aria-hidden="true">→</span></a><a href="/browse">All resources</a></nav>
</main></body></html>`;
}
