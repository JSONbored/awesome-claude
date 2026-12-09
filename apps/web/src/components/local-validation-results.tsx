export function LocalValidationResults({
  errors,
  warnings,
}: {
  errors: string[];
  warnings: string[];
}) {
  return (
    <section
      aria-live="polite"
      className="space-y-3 rounded-xl border border-border bg-surface p-5"
    >
      <h2 className="font-display text-xl font-semibold text-ink">
        {errors.length ? "Review the errors" : "No validation errors found"}
      </h2>
      <p className="text-sm text-ink-muted">
        {errors.length} errors · {warnings.length} warnings
      </p>
      {[
        ...errors.map((detail) => ["Error", detail] as const),
        ...warnings.map((detail) => ["Warning", detail] as const),
      ].map(([level, detail], index) => (
        <p key={index} className="break-words text-sm text-ink">
          <strong>{level}</strong> {detail}
        </p>
      ))}
    </section>
  );
}
