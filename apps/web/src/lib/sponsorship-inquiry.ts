export const PACKAGE_NAME = "30-day sponsorship";

export const campaignChoices = [
  {
    name: "request",
    label: "Inquiry type",
    options: ["Pricing details", "Available dates", "Placement advice", "Booking next steps"],
  },
  {
    name: "goal",
    label: "Campaign goal",
    options: ["Introduce a product", "Promote a release", "Reach new users"],
  },
  {
    name: "timing",
    label: "Preferred start",
    options: ["Next available opening", "Within a month", "In 1–3 months", "Later"],
  },
] as const;

export function sponsorshipMessage(form: FormData) {
  const lines = [`Plan: ${PACKAGE_NAME}`];
  for (const { name, label, options } of campaignChoices) {
    const selected = options.find((option) => option === form.get(name));
    if (selected) lines.push(`${label}: ${selected}`);
  }
  const notes = String(form.get("launch") ?? "").trim();
  if (notes) lines.push(`Launch context: ${notes}`);
  return lines.join("\n\n");
}

export function sponsorshipEmailDraft(form: FormData) {
  const company = String(form.get("company") ?? "").trim();
  const website = String(form.get("website") ?? "").trim();
  return [
    "Hello, could you share availability and pricing for this sponsorship?",
    [company, website].filter(Boolean).join(" — "),
    sponsorshipMessage(form),
  ]
    .filter(Boolean)
    .join("\n\n");
}
