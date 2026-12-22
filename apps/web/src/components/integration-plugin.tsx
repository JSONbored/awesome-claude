import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronDown, ListPlus, Search, ShieldCheck, Wrench } from "lucide-react";

import { CommandBlock } from "@/components/command-block";
import { CopyButton } from "@/components/copy-button";
import { IntegrationBlock } from "@/components/integration-block";
import { IntegrationMark, type MarkId } from "@/components/integration-marks";
import { PLUGIN_COMMANDS, PLUGIN_MARKETPLACE } from "@/lib/entry-plugin-lib";
import {
  integrationsDetailInstallCopyAnalyticsData,
  integrationsDetailInstallCopyAnalyticsEvent,
} from "@/lib/integrations-hub-cta-events";

const SOURCE = "https://github.com/JSONbored/awesome-claude/blob/main/integrations/plugin/skills";
const TEXT_LINK = "text-ink underline underline-offset-4 hover:no-underline";

const PROMPTS = [
  {
    icon: Search,
    label: "Find",
    ask: "Which MCP servers fit this project?",
    get: "At most three, with what each one needs and can access.",
  },
  {
    icon: Wrench,
    label: "Set up",
    ask: "Set up the first one.",
    get: "You see each change first. Nothing happens before you say yes.",
  },
  {
    icon: ShieldCheck,
    label: "Check",
    ask: "Check my agent setup.",
    get: "Finds keys in plain text, servers that cannot start, and duplicates.",
  },
  {
    icon: ListPlus,
    label: "List",
    ask: "List my server on HeyClaude.",
    get: "Takes the facts from your README and fills in the form.",
  },
];

const PARTS = [
  { count: 1, name: "connector", note: "only reads, no account" },
  { count: 4, name: "skills", note: "text, one script" },
  { count: 0, name: "hooks", note: "nothing automatic" },
];

const SKILLS = [
  { name: "find-tools", does: "finds and compares entries" },
  { name: "install-tool", does: "shows a plan, waits for your yes, sets it up" },
  {
    name: "check-setup",
    does: "runs a script that reads the settings of Claude Code, the Claude app, Codex, Cursor, VS Code, Gemini CLI and others, and never prints a key",
  },
  { name: "submit-entry", does: "prepares a listing of your own" },
];

/** A row that opens on a tap. Of the rows with one `group`, one is open at a time. */
function Row({
  icon,
  title,
  open,
  group,
  children,
}: {
  icon?: MarkId;
  title: string;
  open?: boolean;
  group?: string;
  children: ReactNode;
}) {
  return (
    <details name={group} open={open} className="group border-t border-border">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 text-sm font-medium text-ink [&::-webkit-details-marker]:hidden">
        {icon && (
          <span aria-hidden="true">
            <IntegrationMark name={icon} size={18} />
          </span>
        )}
        {title}
        <ChevronDown
          aria-hidden="true"
          className="ml-auto size-4 text-ink-muted transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="pb-5 text-sm leading-relaxed text-ink-muted">{children}</div>
    </details>
  );
}

const copied = (index: number) => ({
  event: integrationsDetailInstallCopyAnalyticsEvent(),
  eventData: integrationsDetailInstallCopyAnalyticsData(
    "plugin",
    index,
    PLUGIN_COMMANDS.length + 1,
    "live",
    "plugin",
  ),
});

function Outside({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={TEXT_LINK}>
      {children}
    </a>
  );
}

export function PluginPrompts() {
  return (
    <IntegrationBlock title="Just ask">
      <ul className="grid grid-cols-2 gap-2 sm:gap-3">
        {PROMPTS.map(({ icon: Icon, label, ask, get }) => (
          <li key={label} className="rounded-lg border border-border bg-background p-3 sm:p-4">
            <p className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
              <Icon aria-hidden="true" className="size-4 text-ink" />
              {label}
            </p>
            <p className="mt-2 text-sm font-medium leading-snug text-ink">“{ask}”</p>
            <p className="mt-1.5 hidden text-sm leading-snug text-ink-muted sm:block">{get}</p>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-ink-muted sm:hidden">
        Nothing is written or installed before you say yes.
      </p>
    </IntegrationBlock>
  );
}

export function PluginApps() {
  const [claudeCode, codex] = PLUGIN_COMMANDS;
  return (
    <IntegrationBlock id="add" title="Add it">
      <Row group="add-plugin" icon="claude" title="Claude app" open>
        <ol className="list-decimal space-y-1.5 pl-5">
          <li>
            Open <Outside href="https://claude.ai/customize/plugins">Plugins</Outside>, then{" "}
            <strong>Add</strong> and <strong>Add marketplace</strong>.
          </li>
          <li>
            Enter{" "}
            <span className="inline-flex flex-wrap items-center gap-2">
              <code className="text-ink">{PLUGIN_MARKETPLACE}</code>
              <CopyButton value={PLUGIN_MARKETPLACE} label="Copy" iconOnly {...copied(2)} />
            </span>
          </li>
          <li>
            Add <strong>HeyClaude</strong> and connect it. Claude Code has it then too.
          </li>
        </ol>
      </Row>
      <Row group="add-plugin" icon="claude" title="Claude Code">
        <CommandBlock command={claudeCode.command} {...copied(0)} />
        <p className="mt-2 text-xs">{claudeCode.note}</p>
      </Row>
      <Row group="add-plugin" icon="openai" title="ChatGPT on the web">
        <ol className="list-decimal space-y-1.5 pl-5">
          <li>
            <a href="/downloads/heyclaude-plugin.zip" download className={TEXT_LINK}>
              Download the plugin
            </a>
            .
          </li>
          <li>
            Open <Outside href="https://chatgpt.com/plugins">Plugins</Outside> and select{" "}
            <strong>Add ZIP file</strong>.
          </li>
        </ol>
        <p className="mt-2 text-xs">For a newer version, download it again.</p>
      </Row>
      <Row group="add-plugin" icon="openai" title="Codex and ChatGPT for desktop">
        <CommandBlock command={codex.command} {...copied(1)} />
        <p className="mt-2 text-xs">{codex.note}</p>
      </Row>
    </IntegrationBlock>
  );
}

export function PluginContents() {
  return (
    <IntegrationBlock title="What is in it">
      <dl className="mb-4 grid grid-cols-3 gap-2 text-center sm:gap-3">
        {PARTS.map(({ count, name, note }) => (
          <div
            key={name}
            className="flex flex-col-reverse justify-end rounded-lg border border-border bg-background px-2 py-3"
          >
            <dt className="text-sm text-ink">
              {name}
              <span className="block text-xs leading-snug text-ink-muted">{note}</span>
            </dt>
            <dd className="font-display text-2xl font-semibold text-ink">{count}</dd>
          </div>
        ))}
      </dl>
      <Row title="What each skill does">
        <ul className="space-y-1.5">
          {SKILLS.map(({ name, does }) => (
            <li key={name}>
              <Outside href={`${SOURCE}/${name}/SKILL.md`}>{name}</Outside> {does}
            </li>
          ))}
          <li>
            The connector brings{" "}
            <Link to="/integrations/$slug" params={{ slug: "mcp-server" }} className={TEXT_LINK}>
              nine tools
            </Link>{" "}
            that search the directory.
          </li>
        </ul>
      </Row>
      <Row title="What it sends">
        <p>
          The connector gets what your agent searches for, such as “query a Postgres database”. We
          do not store what was searched for. For our statistics we record the tool, which fields
          were filled in, the number of results, the time, errors, the app, and the model if the app
          names it.{" "}
          <Link to="/legal" hash="privacy" className={TEXT_LINK}>
            Privacy
          </Link>
        </p>
      </Row>
      <p className="border-t border-border pt-4 text-xs leading-relaxed text-ink-muted">
        The directory reviews what a listing says, not the code behind it.
      </p>
    </IntegrationBlock>
  );
}
