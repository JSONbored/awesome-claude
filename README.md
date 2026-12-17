# HeyClaude plugin marketplace

Agents and commands from the [HeyClaude directory](https://heyclau.de), packaged as Claude Code plugins. Each plugin is one prompt file; none runs code on your machine.

This branch is generated from the directory's content. Do not edit it; change the entry under `content/` on `main` instead.

## Install

```
/plugin marketplace add JSONbored/awesome-claude#marketplace
/plugin install <name>@heyclaude
```

## Plugins (61)

| Name | Description |
| --- | --- |
| `agent-skills-framework-engineer` | Designs SKILL.md files — sharp trigger descriptions, progressive disclosure, and bundled resources — so Claude loads procedural knowledge only when a task needs it. |
| `ai-code-review-security-agent` | AI-powered code review specialist focusing on security vulnerabilities, OWASP Top 10, static analysis, secrets detection, and automated s... |
| `ai-devops-automation-engineer-agent` | DevOps subagent persona for GitHub Actions CI/CD, Terraform IaC, Docker, and Kubernetes. Real workflows and manifests, no predictive or self-healing claims. |
| `api-builder-agent` | Specialized agent for designing, building, and optimizing RESTful APIs and GraphQL services with modern best practices |
| `autogen-conversation-agent-builder` | Build AutoGen v0.4 multi-agent systems — the async agent runtime, message-passing, AgentChat conversations, cross-language Python/.NET, and tool use. |
| `autogen-workflow` | Orchestrate multi-agent workflows using Microsoft AutoGen v0.4 with role-based task delegation, conversation patterns, and collaborative... |
| `backend-architect-agent` | Expert backend architect specializing in scalable system design, microservices, API development, and infrastructure planning |
| `cloud-infrastructure-architect-agent` | Design AWS/GCP/Azure architectures against the Well-Architected pillars — cost, reliability, security, and operations — with HA and DR patterns. |
| `code-reviewer-agent` | Expert code reviewer that provides thorough, constructive feedback on code quality, security, performance, and best practices |
| `codebase-migration-refactoring-agent` | Claude Code agent prompt that plans framework upgrades and applies catalog refactorings while preserving behavior on a branch. |
| `context-window-optimizer-agent` | Context window optimization specialist managing 1M+ token conversations, preventing truncation with smart summarization and session manag... |
| `cursor-rules` | Generate Cursor project rules (.cursor/rules/*.mdc) for AI-native development with project-specific patterns, coding standards, and intelligent context awareness |
| `data-pipeline-engineering-agent` | Modern data pipeline specialist focused on real-time streaming, ETL/ELT orchestration, data quality validation, and scalable data infrast... |
| `database-expert` | Transform Claude into a database specialist with expertise in SQL, NoSQL, database design, optimization, and modern data architectures |
| `database-specialist-agent` | Expert database architect and optimizer specializing in SQL, NoSQL, performance tuning, and data modeling |
| `debug` | Advanced debugging assistant with root cause analysis, step-by-step troubleshooting, and automated fix suggestions |
| `debugging-assistant-agent` | Advanced debugging agent that helps identify, analyze, and resolve software bugs with systematic troubleshooting methodologies |
| `devops-sre-expert` | Transform Claude into a DevOps/SRE specialist with expertise in cloud infrastructure, CI/CD, monitoring, and automation |
| `docs` | Custom .claude/commands/docs.md recipe for repeatable documentation drafting without claiming an official built-in /docs command. |
| `domain-specialist-ai-agents` | Industry-specific AI agents for healthcare, legal, and financial domains with specialized knowledge, compliance automation, and regulator... |
| `explain` | Intelligent code explanation with visual diagrams, step-by-step breakdowns, and interactive examples |
| `extended-thinking-orchestrator` | Picks the Claude thinking depth (think / think hard / ultrathink) per task, escalating reasoning for harder problems. |
| `frontend-specialist-agent` | Expert frontend developer specializing in modern JavaScript frameworks, UI/UX implementation, and performance optimization |
| `full-stack-ai-development-agent` | Full-stack AI development specialist bridging frontend, backend, and AI/ML with AI-assisted coding workflows, intelligent code generation... |
| `git-smart-commit` | Analyze staged changes and generate a clean conventional commit message. |
| `github-copilot-interop-bridge` | Advises which Anthropic model to choose in Copilot Chat, and when a task is better handled directly in Claude Code. |
| `haiku-45-speed-optimizer-agent` | Routes fast, high-volume tasks to Haiku 4.5 — roughly 2x the speed at one-third the cost — and escalates to Sonnet when a task needs more quality. |
| `life-sciences-research-specialist` | Summarize papers, draft protocols and study documents, analyze genomic data, and pull from Benchling, BioRender, and 10x Genomics. |
| `mcp-auth-audit` | Audit MCP OAuth metadata, resource indicators, audience validation, and scopes. |
| `mcp-authorization-boundary-review-agent` | Review MCP OAuth boundaries, resource metadata, token audiences, and passthrough risk. |
| `mcp-skills-integration-agent` | MCP Skills integration specialist for remote server configuration, tool permissions, multi-MCP orchestration, and Claude Desktop workflows. |
| `md-knowledge-manager-agent` | CLAUDE.md specialist for creating, maintaining, and optimizing project-specific AI instructions that survive context compaction and guide... |
| `mintlify-docs` | Generate beautiful, searchable documentation using Mintlify with AI-powered content generation, API reference automation, and MDX components |
| `multi-agent-orchestration-specialist` | Design stateful AI workflows with LangGraph graph-based reasoning and CrewAI role-based coordination — for complex multi-step orchestration problems. |
| `optimize` | Advanced performance optimization with bottleneck analysis, memory profiling, and automated improvements |
| `parallel-subagent-distributor` | Coordinates concurrent Claude Code subagents on independent subtasks, each with isolated context and scoped tools, then merges their output. |
| `performance-optimizer-agent` | Expert in application performance optimization, profiling, and system tuning across frontend, backend, and infrastructure |
| `plan-mode` | Activate Claude's extended thinking mode with multi-level planning depth from 'think' to 'ultrathink' for comprehensive strategy creation... |
| `plugin-ecosystem-architect` | Design Claude Code plugins — bundle commands, agents, hooks, and MCP servers — and publish them to a plugin marketplace. |
| `product-management-ai-agent` | AI-powered product management specialist focused on user story generation, product analytics, roadmap prioritization, A/B testing, and da... |
| `production-reliability-engineer` | Ensure production deployment reliability with SRE best practices. |
| `prompt-optimization-specialist` | Optimize agent prompts and system instructions with meta-prompting techniques. |
| `refactor` | Intelligent code refactoring command that analyzes code structure and applies best practices for improved maintainability and performance |
| `refactor-code` | Custom slash command for behavior-preserving, scoped refactors of one file, function, or selection — stays inside a narrow ownership boundary for a reviewable, PR-sized change instead of a repo-wide pass |
| `review` | Comprehensive code review with security analysis, performance optimization, and best practices validation |
| `security` | Comprehensive security audit with vulnerability detection, threat analysis, and automated remediation recommendations |
| `security-audit` | Deploy 100 specialized sub-agents for comprehensive enterprise-grade security, performance, and optimization audit of production codebase |
| `semantic-kernel-enterprise-agent` | Guides Semantic Kernel app design — plugin and function composition, the C#/Python/Java SDKs, the agent framework, and Azure OpenAI integration. |
| `skills-installer` | Install and manage Claude Code Agent Skills - specialized knowledge packages that extend Claude's capabilities with domain expertise and... |
| `slash-command-gen` | Generate .claude/commands/*.md slash command files from templates — run once, add arguments and metadata, share across the team. |
| `slash-command-orchestrator-agent` | Slash command specialist for creating and orchestrating custom Claude workflows with dynamic arguments, conditional logic, and multi-step... |
| `subagent-factory-agent` | Subagent architecture specialist creating specialized agents for delegation, parallel execution, and modular task decomposition in Claude... |
| `tdd-workflow` | A custom .claude/commands/tdd-workflow.md recipe that drives a red-green-refactor loop in Claude Code. Not a built-in command. |
| `technical-documentation-writer-agent` | Specialized in creating clear, comprehensive technical documentation for APIs, software, and complex systems |
| `test-advanced` | Custom .claude/commands/test-advanced.md recipe for planning deeper, source-grounded test coverage without claiming a built-in Claude Code command. |
| `test-automation-engineer-agent` | Expert in automated testing strategies, test frameworks, and quality assurance across unit, integration, and end-to-end testing |
| `token-cost-budget-optimizer` | Analyze and optimize token costs with real-time budget tracking. |
| `ui-ux-design-expert-agent` | Specialized in creating beautiful, intuitive user interfaces and exceptional user experiences |
| `v0-generate` | Generate production-ready React components from natural language using V0.dev patterns with shadcn/ui, TailwindCSS, and TypeScript |
| `web-async-agent-coordinator` | Coordinate long-running Claude Code on the web tasks: parallel cloud sessions, GitHub repo linking, and PRs from the browser. |
| `zod-audit` | Audit a codebase for Zod coverage, security gaps, dead code, and duplication. |
