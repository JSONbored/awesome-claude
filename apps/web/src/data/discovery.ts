export const EXAMPLE_QUERIES = [
  "postgres mcp",
  "code review agent",
  "test runner hook",
  "expo skills",
];

export const POPULAR_SEARCHES = [
  "github mcp",
  "code review",
  "figma",
  "playwright",
  "test runner",
  "react rules",
];

export const REVIEW_WORKFLOW = [
  {
    category: "mcp",
    slug: "github-mcp-server",
    name: "GitHub MCP",
    reason: "Read a pull request and its discussion.",
  },
  {
    category: "agents",
    slug: "code-reviewer-agent",
    name: "Code Reviewer",
    reason: "Check the diff for regressions and missing cases.",
  },
  {
    category: "hooks",
    slug: "test-runner-hook",
    name: "Test Runner",
    reason: "Run relevant tests as you edit the code.",
  },
] as const;
