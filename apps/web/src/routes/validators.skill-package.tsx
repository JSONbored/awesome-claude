import { createFileRoute } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";

import { LocalValidationResults } from "@/components/local-validation-results";
import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { absoluteUrl } from "@/lib/seo";
import { inspectSkillPackageFiles } from "@/lib/skill-package-validator-lib";

export const Route = createFileRoute("/validators/skill-package")({
  head: () => ({
    meta: [
      { title: "Skill package validator — HeyClaude" },
      { name: "description", content: "Check a Skill folder and its file references locally." },
    ],
    links: [{ rel: "canonical", href: absoluteUrl("/validators/skill-package") }],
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
  const [result, setResult] = useState<ReturnType<typeof inspectSkillPackageFiles> | null>(null);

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
      setResult(inspectSkillPackageFiles(inputs));
    } catch {
      setError("One of the selected files could not be read. Choose the folder again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageContainer className="max-w-3xl">
      <PageHeader
        breadcrumbs={[{ label: "Validators", to: "/validators" }]}
        title="Skill package validator"
        description="Choose a folder containing SKILL.md to check its frontmatter and file links. The files stay in your browser."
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
      {result ? (
        <div className="mt-6">
          <LocalValidationResults errors={result.errors} warnings={result.warnings} />
        </div>
      ) : null}
    </PageContainer>
  );
}
