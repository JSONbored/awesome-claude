import { integrationDateLabel } from "@/lib/integration-labels-lib";
import type { ServerCheck } from "@/types/registry";

const SHOWN = 24;

function Names({ names }: { names: readonly string[] }) {
  return (
    <ul className="mt-3 flex flex-wrap gap-1.5">
      {names.map((name) => (
        <li
          key={name}
          className="max-w-full break-all rounded-md border border-border bg-surface-2 px-2 py-0.5 font-mono text-xs text-ink-muted"
        >
          {name}
        </li>
      ))}
    </ul>
  );
}

/** One line for the facts under the title: that the server answers, and when it did. */
export function ServerCheckLabel({ check }: { check: ServerCheck }) {
  const date = integrationDateLabel(check.checkedAt);
  if (!check.tools)
    return (
      <span>
        {check.answer === "sign-in" ? "answers and asks you to sign in" : "starts"}, checked {date}
      </span>
    );
  return (
    <a href="#tools" className="text-ink underline underline-offset-4">
      {check.tools.length === 1 ? "1 tool" : `${check.tools.length} tools`}, checked {date}
    </a>
  );
}

/** The tools that a server listed when the weekly check last asked it for them. */
export function ServerTools({ check, tools }: { check: ServerCheck; tools: readonly string[] }) {
  const more = tools.slice(SHOWN);
  return (
    <>
      <p>
        {tools.length === 1 ? "One tool" : `${tools.length} tools`}, as this server listed{" "}
        {tools.length === 1 ? "it" : "them"} when we checked it on{" "}
        {integrationDateLabel(check.checkedAt)}.
        {check.toolTokens
          ? ` Their descriptions take about ${Number(check.toolTokens.toPrecision(2)).toLocaleString("en-US")} tokens of context in an app that loads all of them.`
          : null}
      </p>
      <Names names={tools.slice(0, SHOWN)} />
      {more.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-ink underline underline-offset-4">
            Show {more.length} more
          </summary>
          <Names names={more} />
        </details>
      )}
    </>
  );
}
