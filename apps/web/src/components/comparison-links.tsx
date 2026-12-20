import { Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils";
import { comparisonTopics } from "@/data/comparison-topics";

export function ComparisonLinks({
  category,
  className,
}: {
  category: keyof typeof comparisonTopics;
  className?: string;
}) {
  return (
    <nav
      aria-label="Compare by task"
      className={cn(
        // One row that scrolls sideways on a phone, where the links wrapped over four.
        "mt-5 flex items-center gap-x-4 gap-y-1 text-sm max-sm:-mx-4 max-sm:overflow-x-auto max-sm:px-4 max-sm:[scrollbar-width:none] sm:flex-wrap max-sm:[&::-webkit-scrollbar]:hidden",
        className,
      )}
    >
      <span className="eyebrow shrink-0 text-ink-muted">Compare</span>
      {comparisonTopics[category].map(({ slug, label }) => (
        <Link
          key={slug}
          to="/compare/$slug"
          params={{ slug }}
          className="inline-flex min-h-9 shrink-0 items-center whitespace-nowrap text-ink underline decoration-border underline-offset-4 hover:decoration-current"
        >
          {label}
        </Link>
      ))}
      <Link
        to="/compare"
        className="inline-flex min-h-9 shrink-0 items-center whitespace-nowrap font-medium text-ink hover:underline"
      >
        All comparisons
      </Link>
    </nav>
  );
}
