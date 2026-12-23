import { OctagonAlert, TriangleAlert } from "lucide-react";

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** "3 servers, 1 mistake, 2 hints", or "3 servers, no findings". */
export function findingsSummary(what: string, errors: number, warnings: number) {
  if (!errors && !warnings) return `${what}, no findings`;
  return [what, errors ? count(errors, "mistake") : "", warnings ? count(warnings, "hint") : ""]
    .filter(Boolean)
    .join(", ");
}

/** What a check has found, the mistakes before the hints. */
export function SetupFindings({ errors, warnings }: { errors: string[]; warnings: string[] }) {
  const findings = [
    ...errors.map((text) => ({ text, kind: "Mistake" })),
    ...warnings.map((text) => ({ text, kind: "Hint" })),
  ];
  if (!findings.length) return null;
  return (
    <ul className="space-y-2 text-sm text-ink">
      {findings.map(({ text, kind }) => {
        const mistake = kind === "Mistake";
        const Icon = mistake ? OctagonAlert : TriangleAlert;
        return (
          <li key={kind + text} className="flex gap-2">
            <Icon
              className={
                mistake
                  ? "mt-0.5 size-4 shrink-0 text-trust-blocked"
                  : "mt-0.5 size-4 shrink-0 text-trust-limited"
              }
              aria-hidden
            />
            <span className="min-w-0 break-words">
              <span className="sr-only">{kind}: </span>
              {text}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
