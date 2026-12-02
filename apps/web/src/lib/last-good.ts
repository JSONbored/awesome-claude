// The public D1 readers (job board, published briefs, vote and community-signal counts, tool placements) keep their
// last good answer in the isolate. When D1 refuses a query — its free-tier daily read limit (error 7500), an outage —
// a reader answers with what it last read instead of an empty state, and keeps doing so until D1 answers again.
// Bounded: the oldest answers are dropped first.

const MAX_ANSWERS = 2000;
const answers = new Map<string, unknown>();

/** Keep `value` as the last good answer for `key`, and return it. */
export function rememberGood<T>(key: string, value: T): T {
  answers.delete(key);
  answers.set(key, value);
  while (answers.size > MAX_ANSWERS) {
    const oldest = answers.keys().next().value;
    if (oldest === undefined) break;
    answers.delete(oldest);
  }
  return value;
}

/** The last good answer kept for `key`, if any. */
export function lastGood<T>(key: string): T | undefined {
  return answers.get(key) as T | undefined;
}

/** Forget every kept answer (tests). */
export function forgetAllGood() {
  answers.clear();
}
