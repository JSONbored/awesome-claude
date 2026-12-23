import { createFileRoute } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";

import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { findingsSummary, SetupFindings } from "@/components/setup-findings";
import { trackEvent } from "@/lib/analytics";
import { absoluteUrl } from "@/lib/seo";
import { breadcrumbScript } from "@/lib/seo-jsonld";
import { checkSkill, type SkillCheck } from "@/lib/skill-check-lib";
import {
  validatorsCheckAnalyticsData,
  validatorsCheckAnalyticsEvent,
} from "@/lib/validators-tools-cta-events";

const TITLE = "Skill checker: test a SKILL.md folder";
const DESCRIPTION =
  "Choose a skill's folder to check its SKILL.md, the files it links and what its scripts would run. The files stay in your browser.";

export const Route = createFileRoute("/validators/skill-package")({
  head: () => ({
    meta: [
      { title: `${TITLE} — HeyClaude` },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:url", content: absoluteUrl("/validators/skill-package") },
    ],
    links: [{ rel: "canonical", href: absoluteUrl("/validators/skill-package") }],
    scripts: [
      breadcrumbScript([
        { name: "Check a setup", path: "/validators" },
        { name: "Skill folder", path: "/validators/skill-package" },
      ]),
    ],
  }),
  component: SkillPackageValidatorPage,
});

const TEXT_FILE =
  /\.(?:mdx?|txt|json|ya?ml|toml|ini|sh|bash|zsh|fish|ps1|py|rb|pl|js|mjs|cjs|tsx?|jsx|lua|sql)$/i;
const MAX_FILES = 250;
const MAX_TEXT_BYTES = 8_000_000;

function SkillPackageValidatorPage() {
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<SkillCheck | null>(null);

  async function validate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setResult(null);
    const textBytes = files.reduce(
      (size, file) => size + (TEXT_FILE.test(file.name) ? file.size : 0),
      0,
    );
    if (files.length > MAX_FILES || textBytes > MAX_TEXT_BYTES) {
      setError("Choose a folder with at most 250 files and 8 MB of text.");
      return;
    }
    setBusy(true);
    try {
      const inputs = await Promise.all(
        files.map(async (file) => ({
          path: file.webkitRelativePath || file.name,
          text: TEXT_FILE.test(file.name) ? await file.text() : undefined,
          size: file.size,
        })),
      );
      const checked = checkSkill(inputs);
      trackEvent(
        validatorsCheckAnalyticsEvent(),
        validatorsCheckAnalyticsData(
          "skill-package",
          inputs.length,
          checked.errors.length,
          checked.warnings.length,
        ),
      );
      setResult(checked);
    } catch {
      setError("One of the selected files could not be read. Choose the folder again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageContainer>
      <div className="mx-auto max-w-3xl">
        <PageHeader
          breadcrumbs={[{ label: "Check a setup", to: "/validators" }]}
          title="Check a skill's folder"
          description="Choose a folder with a SKILL.md. The check reads its description, the files it links and the commands in them. The files stay in your browser."
        />
        <form
          className="mt-8 space-y-4 rounded-xl border border-border bg-surface p-5"
          onSubmit={validate}
        >
          <label className="block text-sm font-medium text-ink" htmlFor="skill-folder">
            Skill folder
          </label>
          <input
            id="skill-folder"
            type="file"
            multiple
            required
            disabled={busy}
            {...{ webkitdirectory: "" }}
            onChange={(event) => {
              setFiles(Array.from(event.currentTarget.files ?? []));
              setError("");
              setResult(null);
            }}
            className="block max-w-full text-sm text-ink file:mr-3 file:rounded-md file:border file:border-border file:bg-background file:px-3 file:py-2 file:text-ink"
          />
          <button
            type="submit"
            disabled={busy || files.length === 0}
            className="rounded-md bg-ink px-4 py-2 text-sm font-medium text-background disabled:opacity-50"
          >
            {busy ? "Checking folder…" : "Check folder"}
          </button>
          {error ? (
            <p role="alert" className="text-sm text-ink">
              {error}
            </p>
          ) : null}
        </form>
        <div aria-live="polite">
          {result ? (
            <section className="mt-10 space-y-4">
              <h2 className="h-display-2 text-ink">
                {findingsSummary(
                  result.name || "This folder",
                  result.errors.length,
                  result.warnings.length,
                )}
              </h2>
              <SetupFindings errors={result.errors} warnings={result.warnings} />
              {result.description ? (
                <p className="text-sm text-ink-muted">
                  Your agent picks it by this text: “{result.description}”
                </p>
              ) : null}
              {result.scripts.length ? (
                <div className="text-sm text-ink-muted">
                  <p>Files that it can run:</p>
                  <ul className="mt-2 space-y-1 font-mono text-xs text-ink">
                    {result.scripts.map((path) => (
                      <li key={path} className="break-all">
                        {path}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </section>
          ) : null}
        </div>

        <section className="mt-14">
          <h2 className="h-display-2 text-ink">What it looks at</h2>
          <ul className="mt-4 list-disc space-y-2 pl-5 text-sm text-ink-muted marker:text-ink-subtle">
            <li>
              The name and the description, by the{" "}
              <a
                href="https://agentskills.io/specification"
                target="_blank"
                rel="noreferrer"
                className="text-ink underline underline-offset-4"
              >
                standard for agent skills
              </a>
              . Claude Code, Codex, Cursor and others read them to choose a skill.
            </li>
            <li>Links in SKILL.md to files that are not in the folder.</li>
            <li>Keys in the files, and commands that delete, or that run what they download.</li>
            <li>A SKILL.md of more than 500 lines, which takes up room in every use.</li>
          </ul>
          <p className="mt-4 text-sm text-ink-muted">
            It reads the files and runs none. A clean result is no proof that a skill is safe, so
            read what it tells your agent to do.
          </p>
        </section>
      </div>
    </PageContainer>
  );
}
