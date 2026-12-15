// Shared by the standalone MCP package, the submission form and the README generator.
export const editorialPolicy = {
  standard:
    "Directory listings are free. We review free and paid tools on the same terms. No free tier is required.",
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
      submission: "Promotion without a usable workflow",
      decision: "Decline",
      guidance:
        "A sales pitch or landing page alone gives readers nothing to try.",
    },
  ],
};
