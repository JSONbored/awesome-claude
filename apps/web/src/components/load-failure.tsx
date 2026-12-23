/** Says which entries could not be read, and reads them again on a click. */
export function LoadFailure({ names, onRetry }: { names: string[]; onRetry: () => void }) {
  if (!names.length) return null;
  return (
    <p role="status" className="mt-3 text-sm text-ink-muted">
      Could not load {names.join(", ")}.{" "}
      <button
        type="button"
        onClick={onRetry}
        className="text-ink underline underline-offset-2 hover:no-underline"
      >
        Try again
      </button>
    </p>
  );
}
