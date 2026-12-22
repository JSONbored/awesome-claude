/**
 * Short result cards for the tools that return a list of entries.
 *
 * A list answer is read by a model that has to pick one or two entries, so
 * each result carries what that choice needs: what the entry is, where it
 * runs, and the trust signals as flags. The notes themselves, the full trust
 * object, setup assets and provenance stay one call away in the entry and
 * trust tools. A full result is 1.5 to 3.7 KB; a card is about a quarter of
 * that.
 *
 * Cards are applied where a tool call returns, so the handlers and everything
 * that calls them directly keep the full shape.
 */

const CARD_TAG_LIMIT = 6;
const CARD_REASON_LIMIT = 5;

/** The tools whose answer carries a list of entries, and the list's field. */
export const CARD_LIST_FIELDS = {
  "registry.search": "entries",
  "registry.list": "entries",
  "registry.updates": "entries",
  "registry.plan": "entries",
  "registry.recommend": "recommendations",
  "entry.related": "entries",
};

export const CARD_NOTE =
  "Results are short cards. Call entry for the full entry and trust for its safety and privacy notes.";

const text = (value) => (typeof value === "string" ? value : "");
const list = (value) => (Array.isArray(value) ? value : []);

function put(card, key, value) {
  if (value === undefined || value === null || value === "") return;
  if (Array.isArray(value) && !value.length) return;
  card[key] = value;
}

/** The card of one full result. Fields with nothing to say are left out. */
export function toEntryCard(entry) {
  const trust = entry?.trust || {};
  const source = trust.source || {};
  const disclosures = trust.disclosures || {};
  const downloadTrust = text(trust.package?.downloadTrust);
  const card = {
    key: text(entry?.key) || `${text(entry?.category)}:${text(entry?.slug)}`,
    category: text(entry?.category),
    slug: text(entry?.slug),
    title: text(entry?.title),
    description: text(entry?.description),
    canonicalUrl: text(entry?.canonicalUrl) || text(entry?.url),
  };
  put(card, "tags", list(entry?.tags).slice(0, CARD_TAG_LIMIT));
  put(card, "platforms", list(entry?.platforms));
  if (typeof source.githubStars === "number") card.stars = source.githubStars;
  put(card, "repoUpdatedAt", source.repoUpdatedAt || entry?.repoUpdatedAt);
  if (source.repoArchived) card.repoArchived = true;
  put(card, "dateAdded", entry?.dateAdded);
  put(card, "updatedAt", entry?.updatedAt);
  put(card, "updateKind", entry?.updateKind);
  put(card, "relation", entry?.relation);
  card.sourceBacked = source.status === "available";
  card.hasSafetyNotes = Boolean(
    disclosures.hasSafetyNotes ?? list(entry?.safetyNotes).length,
  );
  card.hasPrivacyNotes = Boolean(
    disclosures.hasPrivacyNotes ?? list(entry?.privacyNotes).length,
  );
  if (downloadTrust && downloadTrust !== "none")
    card.packageTrust = downloadTrust;
  if (trust.package?.packageVerified) card.packageVerified = true;
  if (entry?.claimStatus === "verified") card.claimed = true;
  // A recommendation's install block answers for the requested client; the
  // entry's own flag does not know the client.
  if (typeof entry?.install?.installable === "boolean")
    card.installable = entry.install.installable;
  else if (typeof entry?.installable === "boolean")
    card.installable = entry.installable;
  // Why this result: search ranking, task fit, or the relation to the target.
  const score = entry?.relatedScore ?? entry?.searchScore ?? entry?.score;
  if (typeof score === "number" && score > 0) card.score = score;
  put(
    card,
    "reasons",
    list(
      entry?.why ??
        entry?.toolboxReasons ??
        entry?.relatedReasons ??
        entry?.searchReasons ??
        entry?.reasons,
    ).slice(0, CARD_REASON_LIMIT),
  );
  put(card, "caveats", list(entry?.caveats));
  // A guided task's built-in option, comparison link and result check.
  if (entry?.workflow && typeof entry.workflow === "object")
    card.workflow = entry.workflow;
  return card;
}

/**
 * A tool's answer with its entry list as cards. Answers of other tools, and
 * errors, are returned as they are.
 */
export function withEntryCards(name, result) {
  const field = CARD_LIST_FIELDS[name];
  if (!field || !result || result.ok === false || !Array.isArray(result[field]))
    return result;
  return {
    ...result,
    [field]: result[field].map(toEntryCard),
    cardNote: CARD_NOTE,
  };
}
