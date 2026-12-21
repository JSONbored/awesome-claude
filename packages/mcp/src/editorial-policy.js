// Shared by the standalone MCP package, the submission form and the README generator.
export const editorialPolicy = {
  standard:
    "Directory listings are free. We review free and paid tools on the same terms. No free tier is required.",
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
        "A reproducible example or redacted input and output helps us verify the workflow.",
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
      submission: "Promotion without a usable workflow",
      decision: "Decline",
      guidance:
        "A sales pitch or landing page alone gives readers nothing to try.",
    },
  ],
};
