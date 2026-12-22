import { Link } from "@tanstack/react-router";

import { CopyButton } from "@/components/copy-button";
import { IntegrationBlock } from "@/components/integration-block";
import { PLUGIN_COMMANDS, PLUGIN_MARKETPLACE } from "@/lib/entry-plugin-lib";
import {
  integrationsDetailInstallCopyAnalyticsData,
  integrationsDetailInstallCopyAnalyticsEvent,
} from "@/lib/integrations-hub-cta-events";

const SOURCE = "https://github.com/JSONbored/awesome-claude/blob/main/integrations/plugin/skills";
const TEXT_LINK = "text-ink underline underline-offset-4 hover:no-underline";

const PROMPTS = [
  {
    ask: "Which MCP servers would help with this project?",
    get: "At most three suggestions, with what each one needs, what it can access, and a link to its page.",
  },
  {
    ask: "Set up the first one.",
    get: "You see what will be written or run. Nothing happens before you say yes.",
  },
  {
    ask: "Check my agent setup.",
    get: "Keys in plain text, servers that cannot start or that the app skips, skills it does not see, and duplicates. Covers Claude Code, the Claude app, Codex, Cursor, VS Code, Gemini CLI and others.",
  },
  {
    ask: "List my server on HeyClaude.",
    get: "The facts from your README, checked against our rules, in a form that is filled in already.",
  },
];

const SKILLS = [
  { name: "find-tools", does: "finds and compares entries for a task or a project" },
  { name: "install-tool", does: "shows a plan, waits for your yes, and sets the tool up" },
  { name: "check-setup", does: "runs a script that reads settings files and never prints a key" },
  { name: "submit-entry", does: "prepares a listing for a tool of your own" },
];

export function PluginPrompts() {
  return (
    <IntegrationBlock title="What you can ask">
      <dl className="grid gap-4 text-sm leading-relaxed sm:grid-cols-2">
        {PROMPTS.map(({ ask, get }) => (
          <div key={ask}>
            <dt className="font-medium text-ink">“{ask}”</dt>
            <dd className="mt-1 text-ink-muted">{get}</dd>
          </div>
        ))}
      </dl>
    </IntegrationBlock>
  );
}

export function PluginApps() {
  return (
    <IntegrationBlock id="add" title="Add it to your app">
      <div className="grid gap-6 text-sm leading-relaxed text-ink-muted sm:grid-cols-2">
        <div>
          <h3 className="font-medium text-ink">Claude</h3>
          <ol className="mt-2 list-decimal space-y-2 pl-5">
            <li>
              Open{" "}
              <a
                href="https://claude.ai/customize/plugins"
                target="_blank"
                rel="noreferrer"
                className={TEXT_LINK}
              >
                Plugins
              </a>
              , select <strong>Add</strong>, then <strong>Add marketplace</strong>.
            </li>
            <li>
              Enter{" "}
              <span className="inline-flex items-center gap-2">
                <code className="text-ink">{PLUGIN_MARKETPLACE}</code>
                <CopyButton
                  value={PLUGIN_MARKETPLACE}
                  label="Copy"
                  event={integrationsDetailInstallCopyAnalyticsEvent()}
                  eventData={integrationsDetailInstallCopyAnalyticsData(
                    "plugin",
                    PLUGIN_COMMANDS.length,
                    PLUGIN_COMMANDS.length + 1,
                    "live",
                    "plugin",
                  )}
                />
              </span>
            </li>
            <li>
              Add <strong>HeyClaude</strong> and connect its connector on the same page.
            </li>
          </ol>
          <p className="mt-2">The plugin then shows up in Claude Code too.</p>
        </div>
        <div>
          <h3 className="font-medium text-ink">ChatGPT on the web</h3>
          <ol className="mt-2 list-decimal space-y-2 pl-5">
            <li>
              <a href="/downloads/heyclaude-plugin.zip" download className={TEXT_LINK}>
                Download the plugin
              </a>
              .
            </li>
            <li>
              Open{" "}
              <a
                href="https://chatgpt.com/plugins"
                target="_blank"
                rel="noreferrer"
                className={TEXT_LINK}
              >
                Plugins
              </a>{" "}
              and select <strong>Add ZIP file</strong>.
            </li>
          </ol>
          <p className="mt-2">
            ChatGPT keeps its own copy, so download it again for a newer version. For the desktop
            app, use the command below.
          </p>
        </div>
      </div>
    </IntegrationBlock>
  );
}

export function PluginContents() {
  return (
    <IntegrationBlock title="What is in it">
      <ul className="space-y-2 text-sm leading-relaxed text-ink-muted">
        <li>
          <strong className="text-ink">One connector.</strong> It searches the directory and cannot
          change anything.{" "}
          <Link to="/integrations/$slug" params={{ slug: "mcp-server" }} className={TEXT_LINK}>
            See its tools
          </Link>
          .
        </li>
        <li>
          <strong className="text-ink">Four skills.</strong> Plain text that you can read first:
          <ul className="mt-1 space-y-1">
            {SKILLS.map(({ name, does }) => (
              <li key={name}>
                <a
                  href={`${SOURCE}/${name}/SKILL.md`}
                  target="_blank"
                  rel="noreferrer"
                  className={`font-mono text-xs ${TEXT_LINK}`}
                >
                  {name}
                </a>{" "}
                {does}
              </li>
            ))}
          </ul>
        </li>
      </ul>
      <p className="mt-4 border-t border-border pt-4 text-sm leading-relaxed text-ink-muted">
        The connector gets what your agent searches for, such as “query a Postgres database”. We do
        not store what was searched for. For our statistics we record the tool, which fields were
        filled in, the number of results, the time, errors, the app, and the model if the app names
        it.{" "}
        <Link to="/legal" hash="privacy" className={TEXT_LINK}>
          How HeyClaude handles tool inputs
        </Link>
        . The directory reviews what a listing says, not the code behind it.
      </p>
    </IntegrationBlock>
  );
}
