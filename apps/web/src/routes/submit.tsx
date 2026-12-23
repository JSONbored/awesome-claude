import { configProblem } from "@heyclaude/mcp/draft-config";
import { editorialPolicy } from "@heyclaude/mcp/editorial-policy";
import { createFileRoute, Link, useHydrated } from "@tanstack/react-router";
import { useEffect, useId, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  GitPullRequest,
  Info,
  Loader2,
  ShieldAlert,
} from "lucide-react";
import { CATEGORIES, type Category } from "@/types/registry";
import {
  REVIEW_FIELDS,
  SUBMISSION_SPEC,
  buildSubmissionPacket,
  linkedDraft,
  noteLimits,
  preflight,
  slugify,
  submissionFields,
  type SubmissionDrafts,
  type SpecField,
} from "@/lib/submission-spec";
import { logClientError } from "@/lib/client-logs";
import { safeGitHubAuthUrl } from "@/lib/github-auth-url-lib";
import { siteConfig } from "@/lib/site";
import { safeGateStatusUrl, sanitizeNextActionUrl } from "@/lib/submit-url-safety-lib";
import { CopyButton } from "@/components/copy-button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { cn } from "@/lib/utils";
import { absoluteUrl } from "@/lib/seo";
import { trackEvent } from "@/lib/analytics";
import {
  submitCategorySelectAnalyticsData,
  submitCategorySelectAnalyticsEvent,
  submitCompletionEgressAnalyticsData,
  submitCompletionEgressAnalyticsEvent,
  submitDraftCopyAnalyticsData,
  submitDraftCopyAnalyticsEvent,
  submitEgressAnalyticsData,
  submitEgressAnalyticsEvent,
  submitEgressDestination,
  submitPreflightNextActionAnalyticsData,
  submitPreflightNextActionAnalyticsEvent,
  submitPreflightRetryAnalyticsData,
  submitPreflightRetryAnalyticsEvent,
  submitStartAnalyticsData,
  submitStartAnalyticsEvent,
  submitStepAnalyticsData,
  submitStepAnalyticsEvent,
  submitSuccessAnalyticsData,
  submitSuccessAnalyticsEvent,
} from "@/lib/submit-cta-events";

export const Route = createFileRoute("/submit")({
  head: () => ({
    meta: [
      { title: "Submit a resource — HeyClaude" },
      {
        name: "description",
        content: "Submit a Claude workflow resource as a single-entry GitHub pull request.",
      },
      { property: "og:title", content: "Submit a resource — HeyClaude" },
      {
        property: "og:description",
        content: editorialPolicy.standard,
      },
      { property: "og:url", content: absoluteUrl("/submit") },
    ],
    links: [{ rel: "canonical", href: absoluteUrl("/submit") }],
  }),
  component: SubmitPage,
});

const directPrUrl = `${siteConfig.githubUrl}/blob/main/CONTRIBUTING.md#2-open-a-direct-pr`;
const STEPS = ["Category", "Details", "Safety & privacy", "Review"] as const;

type PreflightResponse = {
  ok: true;
  valid: boolean;
  routeSuggestion: "submit_pr" | "fix_required" | "route_away" | "manual_review";
  category?: string;
  slug?: string;
  prPreview?: {
    title: string;
    targetPath: string;
    branchHint: string;
    baseRef: string;
    body: string;
  };
  blockers?: Array<{ code: string; message: string }>;
  warnings?: Array<{ code: string; message: string }>;
  duplicates?: Array<{
    key: string;
    title: string;
    url: string;
    reasons: string[];
    reasonLabels?: string[];
  }>;
  nextAction?: {
    label: string;
    url?: string;
  };
};

type SubmitResult = {
  statusUrl?: string;
  manualPr?: {
    targetPath: string;
    branchName: string;
    baseRef: string;
    body: string;
  };
};

function SubmitPage() {
  const hydrated = useHydrated();
  const [step, setStep] = useState(0);
  const [category, setCategory] = useState<Category | "">("");
  const [drafts, setDrafts] = useState<SubmissionDrafts>({});
  const data = useMemo(() => submissionFields(category, drafts), [category, drafts]);
  const [done, setDone] = useState<SubmitResult | null>(null);
  const [preflightResult, setPreflightResult] = useState<PreflightResponse | null>(null);
  const [preflightError, setPreflightError] = useState("");
  const [preflightBusy, setPreflightBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [submitError, setSubmitError] = useState("");
  const [submitBusy, setSubmitBusy] = useState(false);

  const spec = category ? SUBMISSION_SPEC[category] : null;
  const issues = useMemo(() => preflight(category, data), [category, data]);
  const blockers = issues.filter((i) => i.kind === "blocker");
  const prPacket = useMemo(
    () => preflightResult?.prPreview?.body ?? buildSubmissionPacket(category, data),
    [category, data, preflightResult],
  );
  const prTitle =
    preflightResult?.prPreview?.title ?? `Add ${category || "Entry"}: ${data.name || "(untitled)"}`;
  const prTarget =
    preflightResult?.prPreview?.targetPath ||
    (category && data.slug && data.slug === slugify(data.slug)
      ? `content/${category}/${data.slug}.mdx`
      : "content/<category>/<slug>.mdx");

  const set = (key: string, value?: string) => {
    if (!category) return;
    setSubmitError("");
    setDrafts((current) => {
      const next = { ...current[category] };
      if (value === undefined) delete next[key];
      else next[key] = value;
      return { ...current, [category]: next };
    });
  };

  // Show the draft that a link brings along, and take it out of the address.
  useEffect(() => {
    const showLinked = () => {
      const linked = linkedDraft(window.location);
      if (!linked) return;
      window.history.replaceState(window.history.state, "", window.location.pathname);
      setCategory(linked.category);
      if (!Object.keys(linked.fields).length) return;
      setDrafts({ [linked.category]: linked.fields });
      setDone(null);
      setStep(1);
    };
    showLinked();
    // A second link in the same tab changes only what stands behind the #.
    window.addEventListener("hashchange", showLinked);
    return () => window.removeEventListener("hashchange", showLinked);
  }, []);

  useEffect(() => {
    setPreflightResult(null);
    setPreflightError("");
    if (step !== 3 || !category || blockers.length) {
      setPreflightBusy(false);
      return;
    }

    // Going back to edit must retire the old check, even if its response
    // arrives after the contributor has already requested a new preview.
    const controller = new AbortController();
    async function checkDraft() {
      setPreflightBusy(true);
      try {
        const response = await fetch("/api/submissions/preflight", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ fields: { ...data, category } }),
          signal: controller.signal,
        });
        const payload = (await response.json().catch(() => null)) as PreflightResponse | null;
        if (!response.ok || !payload?.ok) throw new Error("Preflight failed");
        if (!controller.signal.aborted) setPreflightResult(sanitizeNextActionUrl(payload));
      } catch (error) {
        if (controller.signal.aborted) return;
        logClientError("submission.preflight.client_error", error, { category });
        setPreflightError("We couldn’t check your draft. Your answers are still here.");
      } finally {
        if (!controller.signal.aborted) setPreflightBusy(false);
      }
    }
    void checkDraft();
    return () => controller.abort();
  }, [step, category, data, blockers.length, attempt]);

  async function continueWithGitHub() {
    if (!category || submitBusy) return;
    setSubmitBusy(true);
    setSubmitError("");
    trackEvent(
      submitStartAnalyticsEvent(),
      submitStartAnalyticsData(category, Boolean(siteConfig.submissionGateUrl)),
    );
    try {
      if (!siteConfig.submissionGateUrl) {
        trackEvent(submitSuccessAnalyticsEvent(), submitSuccessAnalyticsData(category, "manual"));
        setDone({
          manualPr: {
            targetPath: prTarget,
            branchName:
              preflightResult?.prPreview?.branchHint ||
              `heyclaude/submit-${category}-${data.slug || slugify(data.name || "")}`,
            baseRef: preflightResult?.prPreview?.baseRef || "main",
            body: prPacket,
          },
        });
        return;
      }

      const endpoint = new URL("/drafts", siteConfig.submissionGateUrl).toString();
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ fields: { ...data, category } }),
      });
      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        configured?: boolean;
        authUrl?: string;
        statusUrl?: string;
        manualPr?: SubmitResult["manualPr"];
        error?: string;
      } | null;
      if (!response.ok || !payload?.ok) {
        throw new Error(payload?.error || "The submission service rejected the draft.");
      }
      trackEvent(submitSuccessAnalyticsEvent(), submitSuccessAnalyticsData(category, "gate"));
      const authUrl = payload.authUrl ? safeGitHubAuthUrl(payload.authUrl) : "";
      if (payload.authUrl && !authUrl) {
        throw new Error("The submission gate returned an invalid GitHub auth URL.");
      }
      if (authUrl) {
        window.location.assign(authUrl);
        return;
      }
      const statusUrl = safeGateStatusUrl(payload.statusUrl);
      if (payload.statusUrl && !statusUrl) {
        throw new Error("The submission gate returned an invalid status URL.");
      }
      setDone({ statusUrl, manualPr: payload.manualPr });
    } catch (error) {
      logClientError("submission.submit.client_error", error, {
        category,
      });
      setSubmitError(error instanceof Error ? error.message : "Submission failed.");
    } finally {
      setSubmitBusy(false);
    }
  }

  if (done?.statusUrl || done?.manualPr) {
    return (
      <div className="mx-auto max-w-xl px-4 py-24 text-center sm:px-6">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-trust-trusted/15">
          <GitPullRequest className="h-6 w-6 text-trust-trusted" />
        </div>
        <h1 className="mt-4 h-display-2 text-ink text-balance">
          {done.statusUrl ? "Submission queued" : "Manual PR draft ready"}
        </h1>
        <p className="mt-2 text-sm text-ink-muted">
          {done.statusUrl
            ? "The status page will update as your GitHub pull request is created and reviewed."
            : "Use these details to prepare one source file and open a GitHub pull request."}
        </p>
        <p className="mt-4 text-sm text-ink-muted">
          Once the entry is merged and live, open its Share menu to copy the listing link or preview
          the README badge.
        </p>
        {done.statusUrl && (
          <a
            href={done.statusUrl}
            target="_blank"
            rel="noreferrer"
            onClick={() =>
              trackEvent(
                submitCompletionEgressAnalyticsEvent(),
                submitCompletionEgressAnalyticsData(category || "", "status"),
              )
            }
            className="mt-6 inline-flex h-10 items-center justify-center rounded-md bg-ink px-4 text-sm font-medium text-background hover:bg-ink/90"
          >
            Open submission status
          </a>
        )}
        {done.manualPr && (
          <div className="mt-6 text-left">
            <a
              className="mb-4 block text-sm text-ink underline"
              href={directPrUrl}
              target="_blank"
              rel="noreferrer"
            >
              How to open a direct PR
            </a>
            <div className="mb-2 flex items-center justify-between">
              <div className="eyebrow min-w-0 break-words">{done.manualPr.targetPath}</div>
              <CopyButton
                value={done.manualPr.body}
                label="Copy"
                event={submitDraftCopyAnalyticsEvent()}
                eventData={submitDraftCopyAnalyticsData(category || "", "manual")}
              />
            </div>
            <pre className="max-h-[420px] overflow-auto rounded-md border border-border bg-background p-3 text-[11px] text-ink">
              <code>{done.manualPr.body}</code>
            </pre>
          </div>
        )}
      </div>
    );
  }

  const unsupportedWebCategory = Boolean(spec?.webOnly);
  const canContinue =
    step === 0
      ? !!category && !unsupportedWebCategory
      : step === 2
        ? [data.safety_notes, data.privacy_notes].every((raw) => {
            const { tooLong, tooMany } = noteLimits(raw ?? "");
            return !tooLong && !tooMany;
          })
        : step === 3
          ? blockers.length === 0
          : true;
  const serverBlocked = Boolean(
    preflightResult &&
    (!preflightResult.valid ||
      ["fix_required", "route_away"].includes(preflightResult.routeSuggestion)),
  );
  const manualReview = preflightResult?.routeSuggestion === "manual_review";
  const finalDisabled =
    !canContinue || preflightBusy || submitBusy || !preflightResult || serverBlocked;

  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      <div className="eyebrow">Contribute</div>
      <h1 className="mt-2 h-display-1 text-ink text-balance">Submit a resource</h1>
      <p className="mt-2 text-sm text-ink-muted">
        {editorialPolicy.standard} Submit one resource per GitHub pull request.
      </p>
      <details
        id="editorial-policy"
        className="mt-4 scroll-mt-24 rounded-xl border border-border bg-surface text-sm"
      >
        <summary className="cursor-pointer rounded-xl px-4 py-3 font-medium text-ink focus-visible:outline-2">
          What qualifies for a listing?
        </summary>
        <div className="px-4 pb-4 text-ink-muted">
          <p className="leading-6 text-ink">{editorialPolicy.bar}</p>
          <p className="mt-3 leading-6">{editorialPolicy.quality}</p>
          <p className="mt-3 leading-6">{editorialPolicy.evidence}</p>
          <dl className="mt-3 divide-y divide-border border-y border-border">
            {editorialPolicy.examples.map(({ submission, decision, guidance }) => (
              <div key={submission} className="grid gap-1 py-3 sm:grid-cols-[11rem_1fr] sm:gap-4">
                <dt className="font-medium text-ink">{submission}</dt>
                <dd className="text-sm leading-5">
                  <span className="mr-1 font-medium text-ink">{decision}.</span> {guidance}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 leading-6">{editorialPolicy.sponsorship}</p>
        </div>
      </details>
      <p className="mt-3 text-sm text-ink-muted">
        {(() => {
          const destination = submitEgressDestination("advertise");
          if (!destination) return "Sponsor a placement";
          return (
            <Link
              to={destination.to}
              className="text-ink underline"
              onClick={() =>
                trackEvent(submitEgressAnalyticsEvent(), submitEgressAnalyticsData("advertise"))
              }
            >
              Sponsor a placement
            </Link>
          );
        })()}
        {" · "}
        {(() => {
          const destination = submitEgressDestination("jobs-post");
          if (!destination) return "Post a job";
          return (
            <Link
              to={destination.to}
              className="text-ink underline"
              onClick={() =>
                trackEvent(submitEgressAnalyticsEvent(), submitEgressAnalyticsData("jobs-post"))
              }
            >
              Post a job
            </Link>
          );
        })()}
      </p>

      <ol className="mt-8 grid grid-cols-4 gap-2">
        {STEPS.map((s, i) => (
          <li
            key={s}
            className={cn(
              "flex flex-col gap-1 border-t-2 pt-2 text-xs",
              i <= step ? "border-ink text-ink" : "border-border text-ink-subtle",
            )}
          >
            <span className="font-mono">{String(i + 1).padStart(2, "0")}</span>
            <span className="font-medium">{s}</span>
          </li>
        ))}
      </ol>

      <form
        aria-busy={!hydrated}
        onSubmit={(e) => {
          e.preventDefault();
          if (!canContinue) return;
          if (step < STEPS.length - 1) {
            const toStep = step + 1;
            trackEvent(
              submitStepAnalyticsEvent(),
              submitStepAnalyticsData("continue", step, toStep, category || "", STEPS.length),
            );
            setStep(toStep);
            return;
          }
          if (!finalDisabled) void continueWithGitHub();
        }}
        className="mt-8 rounded-xl border border-border bg-surface p-4 sm:p-6"
      >
        {step === 0 && (
          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="eyebrow">{hydrated ? "Category" : "Loading…"}</span>
              <a className="text-xs text-ink-muted underline" href={directPrUrl}>
                Direct PR instructions
              </a>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {CATEGORIES.map((c) => {
                const categorySpec = SUBMISSION_SPEC[c.id];
                const maintainerRouted = Boolean(categorySpec.webOnly);
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={!hydrated}
                    aria-pressed={category === c.id}
                    onClick={() => {
                      trackEvent(
                        submitCategorySelectAnalyticsEvent(),
                        submitCategorySelectAnalyticsData(
                          c.id,
                          maintainerRouted,
                          CATEGORIES.length,
                        ),
                      );
                      setCategory(c.id);
                      setSubmitError("");
                    }}
                    className={cn(
                      "rounded-lg border px-3 py-3 text-left text-sm transition-colors duration-200 ease-out disabled:cursor-wait disabled:opacity-50",
                      category === c.id
                        ? "border-ink bg-ink text-background"
                        : "border-border bg-background text-ink hover:bg-surface-2",
                      maintainerRouted && "opacity-60",
                    )}
                  >
                    <div className="font-medium">{c.label}</div>
                    <div
                      className={cn(
                        "mt-0.5 text-[11px]",
                        category === c.id ? "text-background/70" : "text-ink-muted",
                      )}
                    >
                      {maintainerRouted ? "Maintainer-routed" : c.blurb}
                    </div>
                  </button>
                );
              })}
            </div>
            {spec && <p className="mt-4 text-xs text-ink-muted">{spec.blurb}</p>}
            {unsupportedWebCategory && (
              <div className="mt-4 rounded-md border border-border bg-background p-3 text-xs text-ink-muted">
                For a standalone app, use the{" "}
                <Link to="/tools/submit" className="text-ink underline">
                  tool listing form
                </Link>
                . For an integration, choose its category above, even if the service requires a paid
                account.
              </div>
            )}
          </div>
        )}

        {step === 1 && spec && (
          <div className="space-y-4">
            {spec.fields.map((f) => (
              <div key={f.key}>
                <FieldRender field={f} value={data[f.key] ?? ""} onChange={(v) => set(f.key, v)} />
                {f.key === "config_snippet" &&
                  category === "mcp" &&
                  data.config_snippet &&
                  configProblem(data.config_snippet) && (
                    <p role="status" className="mt-1 text-xs text-trust-review">
                      {configProblem(data.config_snippet)}
                    </p>
                  )}
                {f.key === "slug" && category && drafts[category]?.slug !== undefined && (
                  <button
                    type="button"
                    className="mt-1 text-xs text-ink underline underline-offset-2"
                    onClick={() => set("slug")}
                  >
                    Use suggested slug
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {step === 2 && spec && (
          <div className="space-y-4">
            {spec.riskBearing ? (
              <p className="text-sm text-ink-muted">
                This category can affect files, network access, credentials, or runtime behavior.
                Safety and privacy notes are required, not optional.
              </p>
            ) : (
              <p className="text-sm text-ink-muted">
                Optional for this category, but add notes if the resource has runtime side effects.
              </p>
            )}
            <div className="rounded-lg border border-border bg-background p-4 text-sm leading-6 text-ink-muted">
              <h2 className="font-medium text-ink">What will a reader need?</h2>
              <p>
                Include required accounts, paid plans or usage credits in your description. Explain
                which actions can change data, who approves them, which calls incur charges and what
                the service receives or keeps. Use direct links in the listing and example results.
              </p>
              <p className="mt-2">
                For financial tools, distinguish viewing balances, preparing unsigned transactions,
                signing and moving funds. State who confirms each step.
              </p>
            </div>
            <TextArea
              label={spec.riskBearing ? "Safety notes *" : "Safety notes"}
              value={data.safety_notes ?? ""}
              onChange={(v) => set("safety_notes", v)}
              examples={spec.exampleSafety}
            />
            <TextArea
              label={spec.riskBearing ? "Privacy notes *" : "Privacy notes"}
              value={data.privacy_notes ?? ""}
              onChange={(v) => set("privacy_notes", v)}
              examples={spec.examplePrivacy}
            />
            <section className="space-y-4 border-t border-border pt-5">
              <div>
                <h2 className="font-display text-lg font-semibold text-ink">For your public PR</h2>
                <p className="mt-1 text-sm text-ink-muted">
                  Show a real result or working demo, the client you used and who maintains the
                  project. Include a public way to reach the maintainer. Explain what makes this
                  useful alongside existing listings. Remove credentials, private links and personal
                  data before continuing.
                </p>
              </div>
              {REVIEW_FIELDS.map((field) => (
                <FieldRender
                  key={field.key}
                  field={field}
                  value={data[field.key] ?? ""}
                  onChange={(value) => set(field.key, value)}
                />
              ))}
            </section>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-5">
            <section
              aria-label="Listing preview"
              className="rounded-lg border border-border bg-background p-4 [overflow-wrap:anywhere]"
            >
              <div className="eyebrow">Listing preview</div>
              <h2 className="mt-2 font-display text-xl font-semibold text-ink">
                {data.name || "Untitled"}
              </h2>
              <p className="mt-1 text-sm text-ink-muted">
                {data.card_description || data.description}
              </p>
              {data.verification_steps?.trim() && (
                <p className="mt-3 whitespace-pre-wrap text-sm text-ink-muted">
                  <strong className="text-ink">Working example</strong>
                  <br />
                  {data.verification_steps}
                </p>
              )}
            </section>
            <div>
              <div className="eyebrow mb-2">Preflight</div>
              {issues.length === 0 ? (
                <div className="flex items-center gap-2 rounded-md border border-trust-trusted/40 bg-trust-trusted/10 px-3 py-2 text-sm text-ink">
                  <Check className="h-4 w-4 text-trust-trusted" /> Local checks pass.
                </div>
              ) : (
                <ul className="space-y-1.5">
                  {issues.map((it, idx) => (
                    <PreflightRow key={idx} kind={it.kind} message={it.message} />
                  ))}
                </ul>
              )}
            </div>

            {blockers.length === 0 && (
              <ServerPreflightBlock
                result={preflightResult}
                error={preflightError}
                busy={preflightBusy}
                category={category || ""}
                onRun={() => {
                  trackEvent(
                    submitPreflightRetryAnalyticsEvent(),
                    submitPreflightRetryAnalyticsData(category || "", step),
                  );
                  setAttempt((previous) => previous + 1);
                }}
              />
            )}

            <div>
              <div className="mb-2 flex items-center justify-between">
                <div className="eyebrow">PR draft</div>
                <CopyButton
                  value={prPacket}
                  label="Copy"
                  event={submitDraftCopyAnalyticsEvent()}
                  eventData={submitDraftCopyAnalyticsData(category || "", "wizard")}
                />
              </div>
              <div className="mb-2 grid min-w-0 grid-cols-1 gap-2 rounded-md border border-border bg-background px-3 py-2 font-mono text-xs break-words text-ink-muted">
                <span>{prTitle}</span>
                <span>{prTarget}</span>
              </div>
              <pre className="max-h-[420px] overflow-auto rounded-md border border-border bg-background p-3 text-[11px] text-ink">
                <code>{prPacket}</code>
              </pre>
            </div>

            {submitError && (
              <Alert variant="destructive">
                <AlertDescription>{submitError}</AlertDescription>
              </Alert>
            )}
          </div>
        )}

        <div className="mt-6 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              if (step === 0) return;
              const toStep = step - 1;
              trackEvent(
                submitStepAnalyticsEvent(),
                submitStepAnalyticsData("back", step, toStep, category || "", STEPS.length),
              );
              setStep(toStep);
            }}
            disabled={step === 0 || submitBusy}
            className="text-sm text-ink-muted hover:text-ink disabled:opacity-40"
          >
            Back
          </button>
          {step === STEPS.length - 1 && manualReview ? (
            <a
              className="text-sm font-medium text-ink underline"
              href={directPrUrl}
              target="_blank"
              rel="noreferrer"
            >
              How to open a direct PR
            </a>
          ) : (
            <button
              type="submit"
              disabled={step === STEPS.length - 1 ? finalDisabled : !canContinue}
              className="inline-flex h-10 items-center gap-2 rounded-md bg-ink px-4 text-sm font-medium text-background hover:bg-ink/90 disabled:opacity-40"
            >
              {step === STEPS.length - 1 && (preflightBusy || submitBusy) && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              {step === STEPS.length - 1
                ? blockers.length || serverBlocked
                  ? "Fix blockers"
                  : !preflightResult
                    ? "Awaiting preflight"
                    : siteConfig.submissionGateUrl
                      ? "Continue with GitHub"
                      : "Prepare PR draft"
                : "Continue"}
              {step === STEPS.length - 1 && !serverBlocked && preflightResult && (
                <ArrowRight className="h-4 w-4" />
              )}
            </button>
          )}
        </div>
      </form>

      <SubmitGuide />
    </div>
  );
}

const SUBMIT_STEPS = [
  {
    title: "Preflight",
    body: "Preflight checks the source link, category and required notes before you open a pull request.",
  },
  {
    title: "One pull request",
    body: "Use the draft to open a GitHub pull request with one content file. Follow checks and review there.",
  },
  {
    title: "Review and publish",
    body: "Maintainers check the source, example and disclosures. If something is unclear, we’ll ask for details on the pull request.",
  },
];

/** What happens after Continue, and what makes an entry easy to accept. */
function SubmitGuide() {
  return (
    <section aria-labelledby="submit-guide" className="mt-12 space-y-8">
      <div>
        <h2 id="submit-guide" className="font-display text-xl font-semibold text-ink">
          How review works
        </h2>
        <ol className="mt-4 grid gap-3 sm:grid-cols-3">
          {SUBMIT_STEPS.map((step, index) => (
            <li key={step.title} className="rounded-xl border border-border bg-surface p-4">
              <div className="font-mono text-[11px] text-ink-subtle">
                {String(index + 1).padStart(2, "0")}
              </div>
              <div className="mt-1 text-sm font-medium text-ink">{step.title}</div>
              <p className="mt-1 text-xs leading-5 text-ink-muted">{step.body}</p>
            </li>
          ))}
        </ol>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-border bg-surface p-4">
          <div className="eyebrow mb-2">What gets accepted</div>
          <ul className="space-y-1.5 text-xs leading-5 text-ink-muted">
            <li>· A public repository, package or official docs that identify the provider.</li>
            <li>· Safety notes for anything that runs code, touches files or holds credentials.</li>
            <li>· Privacy notes saying what data leaves the user&apos;s machine.</li>
            <li>· Exact setup steps, a working example and any subscription or usage costs.</li>
          </ul>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <div className="eyebrow mb-2">Prefer your editor?</div>
          <p className="text-xs leading-5 text-ink-muted">
            The{" "}
            <Link
              to="/entry/$category/$slug"
              params={{ category: "skills", slug: "heyclaude-content-submission-factory" }}
              className="text-ink underline"
            >
              Content Submission Factory skill
            </Link>{" "}
            prepares a complete, source-backed entry from Claude Code or Codex, ready to open as a
            pull request.
          </p>
        </div>
      </div>
    </section>
  );
}

function ServerPreflightBlock({
  result,
  error,
  busy,
  category,
  onRun,
}: {
  result: PreflightResponse | null;
  error: string;
  busy: boolean;
  category: string;
  onRun: () => void;
}) {
  if (busy) {
    return (
      <div className="flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm text-ink-muted">
        <Loader2 className="h-4 w-4 animate-spin" /> Running server preflight...
      </div>
    );
  }
  if (error) {
    return (
      <Alert variant="destructive">
        <AlertDescription>
          {error}{" "}
          <button type="button" onClick={onRun} className="font-medium underline">
            Retry
          </button>
        </AlertDescription>
      </Alert>
    );
  }
  if (!result) {
    return (
      <button
        type="button"
        onClick={onRun}
        className="inline-flex h-9 items-center gap-2 rounded-md border border-border bg-background px-3 text-sm font-medium text-ink hover:bg-surface-2"
      >
        Run server preflight <ArrowRight className="h-4 w-4" />
      </button>
    );
  }

  const blockers = result.blockers ?? [];
  const warnings = result.warnings ?? [];
  const duplicates = result.duplicates ?? [];
  return (
    <div className="space-y-2">
      {result.valid && result.routeSuggestion === "submit_pr" ? (
        <div className="flex items-center gap-2 rounded-md border border-trust-trusted/40 bg-trust-trusted/10 px-3 py-2 text-sm text-ink">
          <Check className="h-4 w-4 text-trust-trusted" /> Preflight passed. Continue to prepare
          your GitHub pull request.
        </div>
      ) : result.routeSuggestion === "manual_review" ? (
        <div className="flex items-center gap-2 rounded-md border border-trust-review/40 bg-trust-review/10 px-3 py-2 text-sm text-ink">
          <ShieldAlert className="h-4 w-4 text-trust-review" /> Open a single-entry PR on GitHub
          with your example and safety notes for maintainer review. No linked issue is required.
        </div>
      ) : (
        <div className="rounded-md border border-trust-blocked/40 bg-trust-blocked/10 px-3 py-2 text-sm text-ink">
          Server preflight found blockers. Fix these before submitting.
        </div>
      )}
      {blockers.map((item) => (
        <PreflightRow key={item.code} kind="blocker" message={item.message} />
      ))}
      {warnings.map((item) => (
        <PreflightRow key={`${item.code}:${item.message}`} kind="warning" message={item.message} />
      ))}
      {duplicates.map((item) => (
        <PreflightRow
          key={item.key}
          kind="warning"
          message={`Possible duplicate: ${item.key} (${(item.reasonLabels ?? item.reasons).join(", ")})`}
        />
      ))}
      {result.nextAction?.url && result.routeSuggestion !== "submit_pr" && (
        <a
          href={result.nextAction.url}
          onClick={() => {
            const routeSuggestion = result.routeSuggestion;
            if (routeSuggestion === "submit_pr") return;
            trackEvent(
              submitPreflightNextActionAnalyticsEvent(),
              submitPreflightNextActionAnalyticsData(category, routeSuggestion),
            );
          }}
          className="inline-flex text-sm font-medium text-ink underline"
        >
          {result.nextAction.label}
        </a>
      )}
    </div>
  );
}

function PreflightRow({
  kind,
  message,
}: {
  kind: "blocker" | "warning" | "info";
  message: string;
}) {
  return (
    <div
      className={cn(
        "flex items-start gap-2 rounded-md border px-3 py-2 text-sm",
        kind === "blocker" && "border-trust-blocked/40 bg-trust-blocked/10 text-ink",
        kind === "warning" && "border-trust-review/40 bg-trust-review/10 text-ink",
        kind === "info" && "border-border bg-background text-ink-muted",
      )}
    >
      {kind === "blocker" ? (
        <ShieldAlert className="mt-0.5 h-4 w-4 text-trust-blocked" />
      ) : kind === "warning" ? (
        <AlertTriangle className="mt-0.5 h-4 w-4 text-trust-review" />
      ) : (
        <Info className="mt-0.5 h-4 w-4 text-ink-muted" />
      )}
      <span>{message}</span>
    </div>
  );
}

function FieldRender({
  field,
  value,
  onChange,
}: {
  field: SpecField;
  value: string;
  onChange: (v: string) => void;
}) {
  const id = `f-${field.key}`;
  return (
    <div>
      <label htmlFor={id} className="eyebrow mb-1.5 block">
        {field.label}
        {field.required && " *"}
      </label>
      {field.kind === "textarea" || field.kind === "code" ? (
        <textarea
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required={field.required}
          rows={field.kind === "code" ? 8 : 3}
          placeholder={field.placeholder}
          maxLength={field.maxLen}
          className={cn(
            "w-full rounded-md border border-border bg-background p-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent/40",
            field.kind === "code" && "font-mono text-xs",
          )}
        />
      ) : field.kind === "select" ? (
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required={field.required}
          className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
        >
          <option value="">Select...</option>
          {field.options?.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={id}
          type={field.kind === "url" || field.kind === "date" ? field.kind : "text"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required={field.required}
          placeholder={field.placeholder}
          maxLength={field.maxLen}
          className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
        />
      )}
      {field.help && <p className="mt-1 text-[11px] text-ink-subtle">{field.help}</p>}
    </div>
  );
}

function TextArea({
  label,
  value,
  onChange,
  examples,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  examples?: string[];
}) {
  const id = useId();
  const { lengths, tooMany, tooLong } = noteLimits(value);
  return (
    <div>
      <label htmlFor={id} className="eyebrow mb-1.5 block">
        {label}
      </label>
      <textarea
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={4}
        aria-describedby={id + "-limits"}
        aria-invalid={tooMany || tooLong}
        className="w-full rounded-md border border-border bg-background p-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
      />
      <div id={id + "-limits"} className="mt-1 text-xs text-ink-muted">
        <p>One note per line · {lengths.length}/8 notes · 320 characters each</p>
        <div className="mt-1 flex flex-wrap gap-1">
          {lengths.slice(0, 8).map((count, index) => (
            <span
              key={index}
              className={cn(
                "rounded bg-surface-2 px-2 py-1 font-mono",
                count > 320 && "font-bold text-destructive",
              )}
            >
              Note {index + 1} · {count}/320
            </span>
          ))}
        </div>
        <p aria-live="polite" className="font-medium text-destructive">
          {tooMany && "Combine or remove notes until at most eight remain. "}
          {tooLong && "Shorten each note to 320 characters or fewer."}
        </p>
      </div>
      {examples && examples.length > 0 && (
        <div className="mt-1.5 text-[11px] text-ink-subtle">
          Examples:{" "}
          {examples.map((e, i) => (
            <span key={i}>
              <em>{e}</em>
              {i < examples.length - 1 && ", "}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
