import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, FileJson, FolderSearch, Laptop } from "lucide-react";

import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { trackEvent } from "@/lib/analytics";
import { absoluteUrl } from "@/lib/seo";
import { itemListScript } from "@/lib/seo-jsonld";
import {
  validatorsToolCardAnalyticsData,
  validatorsToolCardAnalyticsEvent,
} from "@/lib/validators-tools-cta-events";

const TITLE = "Check an MCP config or a skill";
const DESCRIPTION =
  "Find mistakes, keys in plain text and packages without a fixed version in an MCP config, and check a skill's folder before you use it. Free, in your browser.";

const TOOLS = [
  {
    id: "mcp-config",
    to: "/validators/mcp-config",
    params: undefined,
    icon: FileJson,
    title: "An MCP config",
    text: "Paste the file of Claude, Cursor or VS Code. See what is wrong with it, which keys lie open, and what the directory knows about each server.",
    where: "In your browser",
  },
  {
    id: "skill-package",
    to: "/validators/skill-package",
    params: undefined,
    icon: FolderSearch,
    title: "A skill's folder",
    text: "Choose a folder with a SKILL.md. See whether its description and its links work, and what its files would run.",
    where: "In your browser",
  },
  {
    id: "plugin",
    to: "/integrations/$slug",
    params: { slug: "plugin" },
    icon: Laptop,
    title: "Everything on your computer",
    text: "Ask your agent to check the servers, plugins, skills, hooks and instruction files of all your coding agents at once.",
    where: "With the HeyClaude plugin",
  },
] as const;

export const Route = createFileRoute("/validators/")({
  head: () => ({
    meta: [
      { title: `${TITLE} — HeyClaude` },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:url", content: absoluteUrl("/validators") },
    ],
    links: [{ rel: "canonical", href: absoluteUrl("/validators") }],
    scripts: [
      itemListScript(
        [
          { name: "MCP config checker", path: "/validators/mcp-config" },
          { name: "Skill checker", path: "/validators/skill-package" },
        ],
        { name: TITLE },
      ),
    ],
  }),
  component: ValidatorsPage,
});

function ValidatorsPage() {
  return (
    <PageContainer>
      <PageHeader
        eyebrow="Tools"
        title="Check a setup before you use it"
        description="Three ways to look at what your agent will run. Your files stay on your computer."
      />
      <div className="mt-8 grid gap-4 lg:grid-cols-3">
        {TOOLS.map(({ id, to, params, icon: Icon, title, text, where }) => (
          <Link
            key={id}
            to={to}
            params={params}
            onClick={() =>
              trackEvent(
                validatorsToolCardAnalyticsEvent(),
                validatorsToolCardAnalyticsData(id, TOOLS.length),
              )
            }
            className="group flex flex-col rounded-xl border border-border bg-surface p-6 transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <Icon className="size-6 text-ink" aria-hidden />
            <h2 className="mt-4 font-display text-xl font-semibold text-ink">{title}</h2>
            <p className="mt-2 flex-1 text-sm leading-6 text-ink-muted">{text}</p>
            <p className="mt-5 flex items-center gap-1.5 text-sm font-medium text-ink">
              {where}
              <ArrowRight
                className="size-4 transition-transform group-hover:translate-x-0.5"
                aria-hidden
              />
            </p>
          </Link>
        ))}
      </div>
      <p className="mt-8 max-w-2xl text-sm text-ink-muted">
        A check reads text. It finds mistakes and things to ask about, but it is no proof that
        something is safe. What the directory looks at in its own listings is on the pages about{" "}
        <Link to="/quality" className="text-ink underline underline-offset-4">
          quality
        </Link>{" "}
        and{" "}
        <Link to="/validators/coverage" className="text-ink underline underline-offset-4">
          review coverage
        </Link>
        .
      </p>
    </PageContainer>
  );
}
