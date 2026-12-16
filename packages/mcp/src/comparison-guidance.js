export const comparisonGuidance = {
  "code-search-mcp-servers": {
    task: "Find code in a repository",
    first: "Try your editor’s Find References on a known function first.",
    check:
      "Pick a function with two known callers. Ask for the file and line of each call, then open both locations.",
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
  "docs-mcp-servers": {
    task: "Look up library documentation",
    first: "Check the installed version and the official reference first.",
    check:
      "Ask for a small example with a source link. Confirm that the API exists in the version you use.",
    question:
      "Do you have a library version, a topic or a specific GitHub repository?",
    advice: {
      "context7-mcp-server":
        "Find library documentation and examples for the version in your project. Confirm the selected library ID before applying the example.",
      "ref-tools-mcp-server":
        "Search documentation across sources and read the relevant sections. Check which collections your account can access before sharing a query.",
      "gitmcp-docs-server":
        "Read the documentation of a specific public GitHub repository through GitMCP. Confirm the owner and repository before connecting.",
    },
  },
  "search-mcp-servers": {
    task: "Research a topic on the web",
    first: "Try the web search already available in your assistant.",
    check: "Ask for two dated sources and open each link to check the claim.",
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
    task: "Test a web app",
    first: "Try your existing browser test runner before adding a connection.",
    check:
      "Use a public test page with no account data. Ask for its title and a visible link, then check both in your browser.",
    question: "Where should the browser run?",
    advice: {
      "playwright-mcp-server":
        "Reproduce a bug against a local development server. Use an isolated browser profile so tests start without your usual cookies or logins.",
      "browserbase-mcp-server":
        "Run a browser in the cloud for a publicly reachable page. Browserbase needs an API key and can receive page contents. Check session limits and close the session when done.",
    },
  },
  "project-management-mcp-servers": {
    task: "Track project work",
    first:
      "Check the project search or an existing workspace integration first.",
    check:
      "Look up a known item and compare its status and owner with the original. Do not edit the item.",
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
    task: "Review code and deployments",
    first: "Check the current diff or deployment dashboard first.",
    check:
      "Choose a completed change. Ask for its status and source link without posting a comment or modifying the project.",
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
    task: "Inspect a database",
    first: "Try a read-only query in your existing database client first.",
    check:
      "Use sample data and read-only access. Ask for a known record count and compare it with the original result.",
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
    task: "Understand a model response",
    first: "Start with an existing trace or application log.",
    check:
      "Use a synthetic request and confirm that the trace records the expected steps without private inputs.",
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
    task: "Build a Python interface",
    first: "Try a small example in your current notebook or app.",
    check:
      "Use sample inputs and change one value. Check which outputs update and whether the app exposes any data publicly.",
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
