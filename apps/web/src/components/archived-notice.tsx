import { Archive } from "lucide-react";

/** Tells a reader, before they install, that nobody maintains the source any more. */
export function ArchivedNotice({ url }: { url?: string }) {
  return (
    <section
      id="archived"
      className="flex scroll-mt-24 items-start gap-3 rounded-xl border border-trust-review/40 bg-trust-review/5 p-4 text-sm"
    >
      <Archive className="mt-0.5 h-4 w-4 shrink-0 text-trust-review" aria-hidden />
      <div className="min-w-0 flex-1">
        <h2 className="font-semibold text-ink">The source repository is archived</h2>
        <p className="mt-1 text-ink-muted">
          Its owner made it read-only, so bugs and security holes are no longer fixed there. The
          project may go on somewhere else.
          {url ? (
            <>
              {" "}
              <a
                href={url}
                target="_blank"
                rel="noreferrer ugc nofollow"
                className="text-ink underline underline-offset-4 hover:no-underline"
              >
                Read the repository
              </a>{" "}
              before you build on it.
            </>
          ) : null}
        </p>
      </div>
    </section>
  );
}
