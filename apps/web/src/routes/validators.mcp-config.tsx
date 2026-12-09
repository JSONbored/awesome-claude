import { createFileRoute } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";

import { CopyButton } from "@/components/copy-button";
import { LocalValidationResults } from "@/components/local-validation-results";
import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { validateMcpConfigText, type McpConfigValidation } from "@/lib/mcp-config-validator";
import { absoluteUrl } from "@/lib/seo";

export const Route = createFileRoute("/validators/mcp-config")({
  head: () => ({
    meta: [
      { title: "MCP config validator — HeyClaude" },
      { name: "description", content: "Check an MCP JSON configuration locally before using it." },
    ],
    links: [{ rel: "canonical", href: absoluteUrl("/validators/mcp-config") }],
  }),
  component: McpConfigValidatorPage,
});

function McpConfigValidatorPage() {
  const [input, setInput] = useState("");
  const [result, setResult] = useState<McpConfigValidation | null>(null);

  function validate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResult(validateMcpConfigText(input));
  }

  return (
    <PageContainer className="max-w-3xl">
      <PageHeader
        breadcrumbs={[{ label: "Validators", to: "/validators" }]}
        title="MCP config validator"
        description="Check the JSON shape, server setup, and command arguments in your browser. Use placeholder values for credentials."
      />
      <form
        className="mt-8 space-y-4 rounded-xl border border-border bg-surface p-5"
        onSubmit={validate}
      >
        <label className="block text-sm font-medium text-ink" htmlFor="mcp-json">
          MCP configuration JSON
        </label>
        <textarea
          id="mcp-json"
          value={input}
          onChange={(event) => {
            setInput(event.currentTarget.value);
            setResult(null);
          }}
          rows={12}
          required
          maxLength={100_000}
          spellCheck={false}
          className="w-full rounded-md border border-border bg-background p-3 font-mono text-sm text-ink"
          placeholder={'{"mcpServers": {}}'}
        />
        <button
          type="submit"
          className="rounded-md bg-ink px-4 py-2 text-sm font-medium text-background"
        >
          Check configuration
        </button>
      </form>
      {result ? (
        <div className="mt-6 space-y-4">
          <LocalValidationResults errors={result.errors} warnings={result.warnings} />
          {result.fixedConfigText ? (
            <section className="rounded-xl border border-border bg-surface p-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-xl font-semibold text-ink">
                  Configuration preview
                </h2>
                <CopyButton value={result.fixedConfigText} label="Copy configuration preview" />
              </div>
              <p className="mt-2 text-sm text-ink-muted">
                Review the preview before copying. The validator redacts{" "}
                {result.redactedSecretCount} matching credential values.
              </p>
              <pre className="mt-3 overflow-x-auto rounded-md bg-background p-3 text-xs text-ink">
                <code>{result.fixedConfigText}</code>
              </pre>
            </section>
          ) : null}
        </div>
      ) : null}
    </PageContainer>
  );
}
