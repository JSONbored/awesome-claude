# HeyClaude plugin

Find tools for your AI agent, set them up safely, and check the setup you already have. Works in the Claude app, Claude Code, ChatGPT and Codex.

[HeyClaude](https://heyclau.de) is a free directory of MCP servers, skills, agents, hooks, commands and rules. This plugin brings it into the app you work in. It is an independent project, not made or endorsed by Anthropic or OpenAI.

## What you can ask

- **"Which MCP servers would help with this project?"** You get at most three suggestions, with what each one needs, what it can access, and a link to its page.
- **"Set up the first one."** You see what will be written or run, and nothing happens before you say yes.
- **"Check my agent setup."** Finds keys in plain text, servers that cannot start or that the app skips without a word, files it cannot read, skills it does not see, packages without a fixed version, and duplicates. It covers Claude Code, the Claude app, Codex, Cursor, VS Code, Copilot, Windsurf, Devin and Gemini CLI.
- **"List my server on HeyClaude."** Collects the facts, checks the draft, and gives you a form that is filled in already.

## Install

**Claude app.** Open **Plugins**, select **Add**, then **Add marketplace**, and enter `JSONbored/awesome-claude`. Add **HeyClaude** from the list and connect its connector on the same page. The plugin then also shows up in Claude Code.

**Claude Code.** In a terminal, with version 2.1.292 or later:

```sh
claude plugin install heyclaude --marketplace JSONbored/awesome-claude
```

**Codex and the ChatGPT desktop app.** In a terminal:

```sh
codex plugin marketplace add JSONbored/awesome-claude
codex plugin add heyclaude@heyclaude
```

**ChatGPT on the web.** Download the [plugin as a ZIP](https://heyclau.de/downloads/heyclaude-plugin.zip) and add it under **Plugins**.

## What is in it

- **One connector**, `https://heyclau.de/api/mcp`. It searches the directory and cannot change anything. It needs no account.
- **Four skills**: `find-tools`, `install-tool`, `check-setup` and `submit-entry`. They are plain text that you can read here.
- **One script**, which `check-setup` runs with Node when you ask for a check. It reads settings files, prints names and never a key, and sends nothing.

There are no hooks, so nothing runs by itself.

## Your data

The connector receives what your agent searches for, such as "query a Postgres database", and answers it. HeyClaude does not store what was searched for. For its statistics it records the tool, which fields were filled in, the number of results, the time, errors, the app, and the model if the app names it. PostHog processes them. Calls of one conversation belong together through a code that changes every day. The skills tell your agent to leave out code, file contents, names and keys. Read the [privacy policy](https://heyclau.de/legal#privacy).

## Good to know

The directory reviews what a listing says, not the code behind it. Read the source of a tool before you give it access to something that matters.

Found a mistake? [Open an issue](https://github.com/JSONbored/awesome-claude/issues). The plugin is under the MIT license.
