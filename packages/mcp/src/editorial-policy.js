// Shared by the standalone MCP package, the submission form and the README generator.
export const editorialPolicy = {
  standard:
    "Directory listings are free. We review free and paid tools on the same terms. No free tier is required.",
  bar: "We list what earns its place. An entry has to do a job that Claude users have, do it better than Claude alone and add something to what we already list. It has to show a real run, install exactly as written, and say what it costs, what it may do and where data goes. If one of these is missing, the entry waits.",
  quality:
    "Show who maintains the project, where to report a problem and what your workflow adds to the directory. A public project account or issue tracker is enough to identify an accountable maintainer. Popularity is not required.",
  evidence:
    "Show one useful Claude workflow. Link the source or official docs, include setup steps and a working example, and disclose any affiliation, account requirements, costs and data sharing. Redact private details.",
  sponsorship:
    "Sponsorship buys clearly labeled visibility. It never buys acceptance, organic ranking or trust badges. We do not accept commissions for sign-ups or sales.",
  review:
    "Submit one source-backed entry per pull request. Maintainers review every entry and decide what to publish. Checks never merge a PR automatically.",
  examples: [
    {
      submission: "Open-source tools",
      decision: "Eligible",
      guidance: "Show a practical task and how to reproduce it.",
    },
    {
      submission: "Paid SaaS integrations",
      decision: "Eligible",
      guidance:
        "Link the provider’s docs and explain which account or plan is needed.",
    },
    {
      submission: "Subscription or metered MCP servers",
      decision: "Eligible",
      guidance: "Say which calls consume credits or incur charges.",
    },
    {
      submission: "Crypto, trading and finance",
      decision: "Eligible",
      guidance:
        "Distinguish reading data, building transactions, signing and moving funds. Explain permissions and risks.",
    },
    {
      submission: "New or little-known projects",
      decision: "Show evidence",
      guidance:
        "Show a recent real run: the request, the tools it called and what came back, redacted. A sample answer that nobody ran is not evidence.",
    },
    {
      submission: "Servers for one site’s own articles, products or offers",
      decision: "Show evidence",
      guidance:
        "The answer itself has to help. We decline a server whose results mostly send people to the operator’s site or shop.",
    },
    {
      submission: "Health, legal, tax and investment answers",
      decision: "Show evidence",
      guidance:
        "Name the sources behind the answers, how current they are and what the tool must not be used for.",
    },
    {
      submission: "Unclear ownership or support",
      decision: "Clarify",
      guidance:
        "Link a public maintainer profile, project issue tracker or official support channel. Keep personal contact details private.",
    },
    {
      submission: "Listings removed after their source went offline",
      decision: "Show evidence",
      guidance:
        "Explain what changed and provide a working source link and a recent result that a reviewer can reproduce.",
    },
    {
      submission: "Unclear or unsupported claims",
      decision: "Clarify",
      guidance:
        "We ask for evidence or corrections and decline claims that remain misleading or unverifiable.",
    },
    {
      submission: "Affiliate, cashback or referral funnels",
      decision: "Decline",
      guidance:
        "Use direct links. We decline affiliate links and referral codes in listings, ads and tool results, even when disclosed.",
    },
    {
      submission: "Thin wrappers and near-duplicates",
      decision: "Decline",
      guidance:
        "A renamed copy adds no value. If your integration enables a distinct task, show it alongside the closest existing listing.",
    },
    {
      submission: "Several similar servers from one operator",
      decision: "Decline",
      guidance:
        "One listing for each product. We do not list a series that repeats one idea for other topics, regions or brands.",
    },
    {
      submission: "Hidden instructions or behavior",
      decision: "Decline",
      guidance:
        "We decline text that is hidden or written to steer a model or a reviewer, code that hides what it does, and access that the entry leaves out.",
    },
    {
      submission: "Promotion without a usable workflow",
      decision: "Decline",
      guidance:
        "A sales pitch or landing page alone gives readers nothing to try.",
    },
  ],
};
