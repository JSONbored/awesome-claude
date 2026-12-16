import { Link } from "@tanstack/react-router";
import { comparisonTopics } from "@/data/comparison-topics";

export function ComparisonLinks({ category }: { category: keyof typeof comparisonTopics }) {
  return (
    <nav
      aria-label="Compare by task"
      className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm"
    >
      <span className="eyebrow text-ink-muted">Compare</span>
      {comparisonTopics[category].map(({ slug, label }) => (
        <Link
          key={slug}
          to="/compare/$slug"
          params={{ slug }}
          className="inline-flex min-h-9 items-center text-ink underline decoration-border underline-offset-4 hover:decoration-current"
        >
          {label}
        </Link>
      ))}
      <Link
        to="/compare"
        className="inline-flex min-h-9 items-center font-medium text-ink hover:underline"
      >
        All comparisons
      </Link>
    </nav>
  );
}
