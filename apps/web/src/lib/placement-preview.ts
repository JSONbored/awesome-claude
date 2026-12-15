export const placementLimits = { name: 100, description: 240 } as const;

export function placementDraft(name: string, description: string) {
  const product = name.trim();
  const line = description.trim();
  if (
    !product ||
    !line ||
    product.length > placementLimits.name ||
    line.length > placementLimits.description
  )
    return "";
  return `${product} — ${line}`;
}

export function addPlacementDraft(notes: string, draft: string) {
  if (!draft || notes.split("\n").some((line) => line.trim() === draft)) return notes;
  return notes.trim() ? `${notes}\n\n${draft}` : draft;
}
