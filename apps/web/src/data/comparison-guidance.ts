type Guidance = {
  question: string;
  advice: Partial<Record<string, string>>;
};

export const comparisonGuidance: Partial<Record<string, Guidance>> = {
  "code-search-mcp-servers": {
    question: "Do you have a symbol name, a call chain or just a description?",
    advice: {
      "serena-mcp-server":
        "Use language servers to navigate definitions and references, then edit symbols. Check language support and file permissions before enabling edits.",
      "code-index-mcp-server":
        "Find files by name or search for a known string across a local project. Refresh the index after a large branch change.",
      "jcodemunch-mcp-server":
        "Find a symbol in a local tree-sitter index and retrieve just its source. Commercial use requires a paid license. Review the telemetry settings before indexing private code.",
      "codegraphcontext-mcp-server":
        "Trace who calls a function and which modules depend on it. Choose this when you need to follow several relationships through a code graph.",
      "chunkhound-mcp-server":
        "Search by meaning when you know what the code does but lack its name. Check where your embedding provider processes code before indexing a private repository.",
    },
  },
  "search-mcp-servers": {
    question: "Do you need links, page text or a cited answer?",
    advice: {
      "brave-search-mcp-server":
        "Find news, images or local results with Brave Search. The server runs locally, but queries go to Brave. Check which search types your API plan covers.",
      "exa-mcp-server":
        "Read a known URL or retrieve passages from matching pages. Basic hosted searches work without a key under rate limits. Keep private URLs out of requests.",
      "perplexity-mcp-server":
        "Ask for a synthesis across sources. The hosted server requires API access and calls can incur charges. Open each citation before quoting the answer.",
    },
  },
  "browser-automation-mcp-servers": {
    question: "Where should the browser run?",
    advice: {
      "playwright-mcp-server":
        "Reproduce a bug against a local development server. Use an isolated browser profile so tests start without your usual cookies or logins.",
      "browserbase-mcp-server":
        "Run a browser in the cloud for a publicly reachable page. Browserbase needs an API key and can receive page contents. Check session limits and close the session when done.",
    },
  },
  "project-management-mcp-servers": {
    question: "Where does your team record decisions?",
    advice: {
      "linear-mcp-server":
        "Check cycle scope and issue ownership in Linear. Start by listing blockers for one team before changing assignees or priorities.",
      "jira-mcp-server":
        "Trace a Jira Cloud issue to its Confluence specification through Atlassian. Confirm the site and project before posting an update that could notify watchers.",
      "notion-mcp-server":
        "Find context in a project wiki or a database of decisions. Check which workspace you authorized and review the destination page before editing.",
      "asana-mcp-server":
        "Follow a deliverable through tasks, owners and due dates. Ask for a readout of overdue work before rescheduling anything.",
    },
  },
  "devops-mcp-servers": {
    question: "Which part of a release are you checking?",
    advice: {
      "github-mcp-server":
        "Review a pull request against its linked issues. Use the read-only configuration for review and limit the toolsets to repositories, issues and pull requests.",
      "gitlab-mcp-server":
        "Trace a failed pipeline to a merge request. Job logs may contain private data, so request only the relevant output.",
      "cloudflare-mcp-server":
        "Check a Worker or DNS record after a release. Start with read permissions for the correct account and verify the zone before approving a change.",
      "netlify-mcp-server":
        "Check a site deploy or preview. Confirm the site and deploy context before publishing to production.",
    },
  },
  "database-mcp-servers": {
    question: "Which connection fits your task?",
    advice: {
      "postgres-mcp-pro":
        "For a slow query, start with an EXPLAIN plan. Use restricted mode and a database role limited to the schemas you need.",
      "redis-mcp-server":
        "For cache inspection, restrict the Redis user to the keys and commands you need. A broadly scoped account can also alter or delete data.",
      "mongodb-mcp-server":
        "For a collection summary, enable read-only mode and limit the documents returned. Check Atlas management permissions separately.",
      "supabase-mcp-server":
        "For a hosted project, specify the project reference, enable read-only mode and select only the feature groups you need.",
    },
  },
  "llm-observability-tools": {
    question: "What do you need to measure?",
    advice: {
      "arize-phoenix":
        "Inspect a trace to see what the retriever returned. A local deployment can help you evaluate retrieval on a development dataset.",
      langfuse:
        "Connect traces to prompt versions and user feedback. Choose where to host the data and redact sensitive fields before logging.",
      langsmith:
        "Follow a LangChain or LangGraph run across steps. Start with a failing trace and turn it into an evaluation case.",
      helicone:
        "Compare model usage and costs across requests. Review the network path and logging settings before routing traffic through a proxy.",
      braintrust:
        "Test a prompt change against a fixed dataset. Compare experiment scores and inspect the examples that regressed.",
    },
  },
  "ml-app-ui-frameworks": {
    question: "What should people interact with?",
    advice: {
      streamlit:
        "Build a data dashboard with filters and charts. Check which work reruns when someone changes a widget and cache expensive queries.",
      gradio:
        "Turn a Python function into an interactive demo with text, image or audio inputs. Review sharing settings before accepting uploads.",
      chainlit:
        "Build a chat interface with streaming replies and conversation steps. Decide which messages and attachments to retain.",
      marimo:
        "Publish a reactive notebook where changing an input updates dependent cells. Check what data is visible to readers before sharing.",
    },
  },
};
