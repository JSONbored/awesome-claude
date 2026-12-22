# HeyClaude plugin marketplace

**`heyclaude`** brings the [HeyClaude directory](https://heyclau.de) into your agent. It finds tools for your task, sets them up with your approval, and checks the setup you already have. [Read what it does](plugins/heyclaude/README.md).

The other plugins are one skill, agent or command each. They hold Markdown files only: no hooks, servers or scripts.

This branch is generated. Do not edit it. On `main`, change `integrations/plugin/` or the entry under `content/`.

## Install

In Claude Code:

```
/plugin install <name> --marketplace JSONbored/awesome-claude
```

That needs version 2.1.275 or later. To browse them all in `/plugin`, add the marketplace first:

```
/plugin marketplace add JSONbored/awesome-claude
```

In Codex:

```
codex plugin marketplace add JSONbored/awesome-claude
codex plugin add <name>@heyclaude
```

The skills also follow the [open plugin format](https://agent-plugins.org) for other agents that load it.

## Skills (68)

| Name | Description |
| --- | --- |
| `agent-evals-regression-gate` | Create a practical eval harness with golden sets, rubric scoring, and release gates for agentic workflows. |
| `ai-agent-observability-incident-response` | Add actionable observability for prompts, tools, latency, failures, and safety events with incident response runbooks. |
| `ai-business-idea-validation-capability-pack` | Validate AI business ideas with evidence-driven demand checks, positioning tests, and practical go/no-go decisions. |
| `ai-search-ranking-content-cluster-strategy` | Content strategy skill for intent mapping, pillar/cluster architecture, internal linking, and structured publishing workflows. |
| `audio-transcription-summarization` | Turns a recording into a checked transcript on your own machine, then into notes, action items or subtitles with timestamps. Can label speakers. |
| `base-l2-smart-contract-launchpad` | Practical launch workflow for Base contracts from local build to verified deployment and post-launch operations. |
| `browser-agent-workflow-automation` | Design production-ready browser agent workflows with reliable selectors, guardrails, and replayable runbooks. |
| `bun-runtime-modern-javascript` | One binary in place of Node.js, npm, a bundler, and a test runner — plus built-in SQLite and an HTTP server API. |
| `cli-data-viz-quickstart` | Render bar, line, scatter, and statistical charts from CSV/JSON/Excel with pandas + matplotlib, exported as high-DPI PNG or SVG. |
| `cloudflare-workers-ai-edge` | Run hosted AI models (Llama, Whisper, Stable Diffusion) on Cloudflare Workers AI via the AI binding, deployed with wrangler and backed by D1/R2/KV. |
| `cloudflare-workers-d1-kv-r2-capability-pack` | Deep data-layer architecture skill for Cloudflare Workers using D1, KV, and R2 in production-safe patterns. |
| `coderabbit-lite-pr-review-capability-pack` | Run a local, repeatable PR review loop with severity scoring, false-positive control, and fix-ready output. |
| `codex-automations-orchestrator-capability-pack` | Plan and operate recurring agent automations with deterministic prompts, guardrails, and output contracts. |
| `codex-plugin-creator-capability-pack` | Design and ship Codex plugins with clean manifests, bounded permissions, and reusable packaging standards. |
| `csv-excel-data-wrangler` | Clean, filter, join, pivot, and export CSV/XLSX data reliably with reproducible steps. |
| `cursor-windsurf-ai-ide-setup` | Configure and optimize Cursor and Windsurf AI code editors for maximum productivity. |
| `docker-compose-production-blueprints` | Opinionated Docker Compose patterns for reliable production deployments and maintainable operations. |
| `docx-report-generator` | Fill templated DOCX with data to produce reports, invoices, and formatted documents. |
| `ethereum-base-smart-contract-security-capability-pack` | Deep smart contract security skill covering Solidity design, test rigor, deployment hygiene, and post-launch risk controls. |
| `ethereum-solidity-security-foundry` | Smart contract development skill focused on secure Solidity architecture, testing rigor, and safer deployment practices. |
| `fastapi-python-backend` | Build high-performance async REST APIs with FastAPI, Python's fastest-growing web framework. |
| `git-cliff-release-changelog-capability-pack` | Generate stable, high-signal changelogs and release notes with git-cliff and conventional commit discipline. |
| `github-actions-ai-cicd` | Build intelligent CI/CD pipelines with GitHub Actions, AI-assisted workflow generation, automated testing, and deployment orchestration. |
| `github-actions-secure-cicd-capability-pack` | Deep CI/CD security and reliability skill for GitHub Actions with reusable workflows, policy checks, and hardened automation patterns. |
| `github-artifact-attestation-provenance-capability-pack` | Review GitHub artifact attestations, workflow provenance, digests, and release evidence. |
| `google-workspace-gemini-automation` | Build practical Gemini + Workspace automations with safeguards, auditability, and business-ready output quality. |
| `heyclaude-content-submission-factory` | Create validated HeyClaude submission drafts with MCP-assisted schema checks, brand metadata, source URLs, SEO fields, and PR-first review notes. |
| `heyclaude-skill-submission-factory` | Build valid Agent Skills and submit them to HeyClaude through the maintainer-reviewed PR-first gate. |
| `husky-commit-governance-capability-pack` | Set up practical pre-commit and commit-msg hooks that improve quality without bloating CI costs. |
| `image-ocr-table-extraction` | OCR images, scans, and PDFs with Tesseract + OpenCV: 100+ languages, confidence scores, OSD orientation, and table-to-CSV/JSON. |
| `indexnow-search-indexing-accelerator` | SEO operations skill for faster indexing updates using structured publishing, sitemap hygiene, and IndexNow submission patterns. |
| `json-schema-validation-transformation` | Compile fast Ajv validators for JSON Schema draft-07/2019-09/2020-12: instancePath errors, type coercion, defaults, and strict mode. |
| `log-parsing-incident-timeline` | Parse web, application, and system logs into structured incidents and timelines with anomaly detection. |
| `markdown-knowledge-base-composer` | Aggregate Markdown folders into cohesive knowledge bases with automated table of contents generation, cross-link validation and rewriting... |
| `mcp-server-authoring-security-capability-pack` | MCP server skill for secure tool design, authorization boundaries, contract stability, and production safety controls. |
| `mcp-server-security-hardening` | Harden Model Context Protocol servers with practical controls for auth, tool scope, input validation, and supply-chain risk. |
| `mcp-tool-contract-testing` | Test-first MCP tool validation for safer integrations, stronger reliability, and lower breakage risk. |
| `model-routing-cost-latency-optimizer` | Build quality-aware model routing with fallback tiers, budget controls, and measurable cost/performance tradeoffs. |
| `n8n-ai-agent-workflow-architect` | Build high-value n8n workflows that automate real business tasks with robust guardrails, retries, and handoff logic. |
| `n8n-operations-resilience-capability-pack` | Run n8n in production with retry strategy, failure isolation, and secure credential governance. |
| `n8n-production-security-capability-pack` | Deep n8n production security skill for safe AI workflows, credential protection, and incident-ready operations. |
| `openclaw-agent-ops-hardening` | Production hardening for OpenClaw deployments, including permissions, network segmentation, and abuse-resistant agent controls. |
| `openclaw-operator-capability-pack` | Deep operational OpenClaw skill for maintaining secure, reliable, and cost-aware multi-agent systems. |
| `openclaw-skill-authoring-factory-capability-pack` | Build high-quality OpenClaw-compatible skills with deterministic structure, freshness controls, and packaging standards. |
| `opennext-cloudflare-capability-pack` | Deep operational skill for running Next.js via OpenNext on Cloudflare Workers with correct caching, bindings, and reliability controls. |
| `pagespeed-insights-optimizer` | Measures a page with Lighthouse, fixes what holds back LCP, CLS and blocking time without changing the design, and proves each gain with repeated runs. |
| `playwright-e2e-testing` | Playwright auto-waits for elements before acting, isolates every test context, and targets Chromium, Firefox, and WebKit from a single cross-platform API... |
| `playwright-mcp-browser-automation-engineer` | Cross-platform browser task automation for AI agents using Playwright MCP with stability and observability built in. |
| `playwright-trace-failure-triage-capability-pack` | Triage Playwright failures from traces, action timelines, screenshots, network events, and CI context. |
| `postgresql-query-optimization` | Analyze and optimize PostgreSQL queries for OLTP and OLAP workloads with AI-assisted performance tuning, indexing strategies, and executi... |
| `prompt-injection-defense-guardrails` | Implement practical prompt injection defenses with policy gates, tool constraints, and adversarial test cases. |
| `proxmox-ve-api-orchestrator` | Lets an AI agent run Proxmox VMs and containers through the API: clone, snapshot, back up, restore, migrate. Asks before anything that cannot be undone. |
| `raycast-extension-dev-publish-capability-pack` | Deep Raycast builder skill for creating, validating, and shipping high-quality extensions to the Raycast ecosystem. |
| `rest-api-client-harness` | Explore and script against REST APIs with comprehensive authentication support (API keys, OAuth 2.0, JWT Bearer tokens, Basic Auth), pagi... |
| `saas-pricing-experimentation-engine` | Revenue optimization skill for designing and evaluating pricing experiments without corrupting core business metrics. |
| `supabase-realtime-database` | Build on Supabase: Postgres with RLS, realtime subscriptions, Auth, Edge Functions, and pgvector embeddings via @supabase/supabase-js. |
| `svelte-sveltekit-fullstack` | Build full-stack web apps with Svelte and SvelteKit. Minimal runtime overhead, reactive components, and server-side rendering. |
| `trpc-type-safe-api` | Build end-to-end type-safe APIs with tRPC and TypeScript, eliminating code generation and runtime bloat for full-stack applications. |
| `unraid-api-automation-operator` | Unraid-focused automation skill for agent-driven maintenance, observability, and repeatable operations. |
| `unraid-api-v2-capability-pack` | Expert Unraid API skill with endpoint behavior, auth flows, error patterns, and production-safe automation guardrails. |
| `unraid-ca-template-authoring-capability-pack` | Author Unraid CA templates with required XML fields, support links, and operationally honest defaults. |
| `v0-rapid-prototyping` | Turn prompts and screenshots into React components, iterate in v0, then pull the result into your codebase. |
| `vite-build-optimization` | Optimize frontend build performance with Vite's lightning-fast HMR, code splitting, and tree-shaking. |
| `webassembly-module-development` | Write and compile WASM modules, generate JS bindings, and shrink binary size for browser and edge targets. |
| `website-crawler-summarizer` | Fetches and renders pages, extracts main article text with Readability, honors robots.txt, dedupes, and outputs structured summaries. |
| `windsurf-collaborative-development` | Master collaborative AI-assisted development with Windsurf IDE's Cascade AI, multi-file context awareness, and Flow patterns for team wor... |
| `zero-budget-saas-launch-capability-pack` | Launch lean SaaS products with free-tier stacks, strict scope control, and measurable traction loops. |
| `zod-schema-validator` | Zod skill: define a schema, get runtime validation and inferred TypeScript types with no duplication — works with APIs, forms, and config. |

## Agents (40)

| Name | Description |
| --- | --- |
| `agent-skills-framework-engineer` | Designs SKILL.md files — sharp trigger descriptions, progressive disclosure, and bundled resources — so Claude loads procedural knowledge only when a task needs it. |
| `ai-code-review-security-agent` | A subagent without edit tools. It finds security holes in a change, names the attack for each one, and leaves out advice that nobody can act on. |
| `ai-devops-automation-engineer-agent` | DevOps subagent persona for GitHub Actions CI/CD, Terraform IaC, Docker, and Kubernetes. Real workflows and manifests, no predictive or self-healing claims. |
| `api-builder-agent` | Specialized agent for designing, building, and optimizing RESTful APIs and GraphQL services with modern best practices |
| `autogen-conversation-agent-builder` | Build AutoGen v0.4 multi-agent systems — the async agent runtime, message-passing, AgentChat conversations, cross-language Python/.NET, and tool use. |
| `backend-architect-agent` | A subagent that plans a backend change on one page: data, API, failure, rollout, and the options it turned down. |
| `cloud-infrastructure-architect-agent` | Design AWS/GCP/Azure architectures against the Well-Architected pillars — cost, reliability, security, and operations — with HA and DR patterns. |
| `code-reviewer-agent` | Expert code reviewer that provides thorough, constructive feedback on code quality, security, performance, and best practices |
| `codebase-migration-refactoring-agent` | Claude Code agent prompt that plans framework upgrades and applies catalog refactorings while preserving behavior on a branch. |
| `context-window-optimizer-agent` | Context window optimization specialist managing 1M+ token conversations, preventing truncation with smart summarization and session manag... |
| `data-pipeline-engineering-agent` | Modern data pipeline specialist focused on real-time streaming, ETL/ELT orchestration, data quality validation, and scalable data infrast... |
| `database-expert` | Transform Claude into a database specialist with expertise in SQL, NoSQL, database design, optimization, and modern data architectures |
| `database-specialist-agent` | Expert database architect and optimizer specializing in SQL, NoSQL, performance tuning, and data modeling |
| `debugging-assistant-agent` | Advanced debugging agent that helps identify, analyze, and resolve software bugs with systematic troubleshooting methodologies |
| `devops-sre-expert` | Transform Claude into a DevOps/SRE specialist with expertise in cloud infrastructure, CI/CD, monitoring, and automation |
| `domain-specialist-ai-agents` | Industry-specific AI agents for healthcare, legal, and financial domains with specialized knowledge, compliance automation, and regulator... |
| `extended-thinking-orchestrator` | Picks the Claude thinking depth (think / think hard / ultrathink) per task, escalating reasoning for harder problems. |
| `frontend-specialist-agent` | Expert frontend developer specializing in modern JavaScript frameworks, UI/UX implementation, and performance optimization |
| `full-stack-ai-development-agent` | Full-stack AI development specialist bridging frontend, backend, and AI/ML with AI-assisted coding workflows, intelligent code generation... |
| `github-copilot-interop-bridge` | Advises which Anthropic model to choose in Copilot Chat, and when a task is better handled directly in Claude Code. |
| `haiku-45-speed-optimizer-agent` | Routes fast, high-volume tasks to Haiku 4.5 — roughly 2x the speed at one-third the cost — and escalates to Sonnet when a task needs more quality. |
| `life-sciences-research-specialist` | Summarize papers, draft protocols and study documents, analyze genomic data, and pull from Benchling, BioRender, and 10x Genomics. |
| `mcp-authorization-boundary-review-agent` | Review MCP OAuth boundaries, resource metadata, token audiences, and passthrough risk. |
| `mcp-skills-integration-agent` | MCP Skills integration specialist for remote server configuration, tool permissions, multi-MCP orchestration, and Claude Desktop workflows. |
| `md-knowledge-manager-agent` | CLAUDE.md specialist for creating, maintaining, and optimizing project-specific AI instructions that survive context compaction and guide... |
| `multi-agent-orchestration-specialist` | Design stateful AI workflows with LangGraph graph-based reasoning and CrewAI role-based coordination — for complex multi-step orchestration problems. |
| `parallel-subagent-distributor` | Coordinates concurrent Claude Code subagents on independent subtasks, each with isolated context and scoped tools, then merges their output. |
| `performance-optimizer-agent` | Expert in application performance optimization, profiling, and system tuning across frontend, backend, and infrastructure |
| `plugin-ecosystem-architect` | Design Claude Code plugins — bundle commands, agents, hooks, and MCP servers — and publish them to a plugin marketplace. |
| `product-management-ai-agent` | AI-powered product management specialist focused on user story generation, product analytics, roadmap prioritization, A/B testing, and da... |
| `production-reliability-engineer` | Ensure production deployment reliability with SRE best practices. |
| `prompt-optimization-specialist` | Optimize agent prompts and system instructions with meta-prompting techniques. |
| `semantic-kernel-enterprise-agent` | Guides Semantic Kernel app design — plugin and function composition, the C#/Python/Java SDKs, the agent framework, and Azure OpenAI integration. |
| `slash-command-orchestrator-agent` | Slash command specialist for creating and orchestrating custom Claude workflows with dynamic arguments, conditional logic, and multi-step... |
| `subagent-factory-agent` | Subagent architecture specialist creating specialized agents for delegation, parallel execution, and modular task decomposition in Claude... |
| `technical-documentation-writer-agent` | Specialized in creating clear, comprehensive technical documentation for APIs, software, and complex systems |
| `test-automation-engineer-agent` | Expert in automated testing strategies, test frameworks, and quality assurance across unit, integration, and end-to-end testing |
| `token-cost-budget-optimizer` | Analyze and optimize token costs with real-time budget tracking. |
| `ui-ux-design-expert-agent` | A subagent that designs or reviews screens with your own components, covers every state, and checks contrast, keyboard and phones. |
| `web-async-agent-coordinator` | Coordinate long-running Claude Code on the web tasks: parallel cloud sessions, GitHub repo linking, and PRs from the browser. |

## Commands (21)

| Name | Description |
| --- | --- |
| `autogen-workflow` | Orchestrate multi-agent workflows using Microsoft AutoGen v0.4 with role-based task delegation, conversation patterns, and collaborative... |
| `cursor-rules` | Generate Cursor project rules (.cursor/rules/*.mdc) for AI-native development with project-specific patterns, coding standards, and intelligent context awareness |
| `debug` | Advanced debugging assistant with root cause analysis, step-by-step troubleshooting, and automated fix suggestions |
| `docs` | Custom .claude/commands/docs.md recipe for repeatable documentation drafting without claiming an official built-in /docs command. |
| `explain` | Intelligent code explanation with visual diagrams, step-by-step breakdowns, and interactive examples |
| `git-smart-commit` | Analyze staged changes and generate a clean conventional commit message. |
| `mcp-auth-audit` | Audit MCP OAuth metadata, resource indicators, audience validation, and scopes. |
| `mintlify-docs` | Generate beautiful, searchable documentation using Mintlify with AI-powered content generation, API reference automation, and MDX components |
| `optimize` | Advanced performance optimization with bottleneck analysis, memory profiling, and automated improvements |
| `plan-mode` | Activate Claude's extended thinking mode with multi-level planning depth from 'think' to 'ultrathink' for comprehensive strategy creation... |
| `refactor` | Intelligent code refactoring command that analyzes code structure and applies best practices for improved maintainability and performance |
| `refactor-code` | Custom slash command for behavior-preserving, scoped refactors of one file, function, or selection — stays inside a narrow ownership boundary for a reviewable, PR-sized change instead of a repo-wide pass |
| `review` | Comprehensive code review with security analysis, performance optimization, and best practices validation |
| `security` | Comprehensive security audit with vulnerability detection, threat analysis, and automated remediation recommendations |
| `security-audit` | Deploy 100 specialized sub-agents for comprehensive enterprise-grade security, performance, and optimization audit of production codebase |
| `skills-installer` | Install and manage Claude Code Agent Skills - specialized knowledge packages that extend Claude's capabilities with domain expertise and... |
| `slash-command-gen` | Generate .claude/commands/*.md slash command files from templates — run once, add arguments and metadata, share across the team. |
| `tdd-workflow` | A custom .claude/commands/tdd-workflow.md recipe that drives a red-green-refactor loop in Claude Code. Not a built-in command. |
| `test-advanced` | Custom .claude/commands/test-advanced.md recipe for planning deeper, source-grounded test coverage without claiming a built-in Claude Code command. |
| `v0-generate` | Generate production-ready React components from natural language using V0.dev patterns with shadcn/ui, TailwindCSS, and TypeScript |
| `zod-audit` | Audit a codebase for Zod coverage, security gaps, dead code, and duplication. |
