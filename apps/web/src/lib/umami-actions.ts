type Properties = Record<string, unknown>;
type Action = { name: string; data: Properties };

function key(value: unknown) {
  return typeof value === "string" && /^[a-z0-9][a-z0-9._-]{0,79}$/i.test(value)
    ? value
    : undefined;
}

function entryKey(value: unknown) {
  return typeof value === "string" && /^[a-z0-9-]{1,48}\/[a-z0-9][a-z0-9._-]{0,159}$/i.test(value)
    ? value
    : undefined;
}

function copyVariant(value: unknown) {
  return value === "install" || value === "config" || value === "full" ? value : "snippet";
}

// Run at both ends of the first-party collector. Accept older tabs and the
// canonical names, always rebuilding properties from a small set of fields.
export function actionFor(name: string, data: Properties = {}): Action | null {
  const surface = key(data.surface);
  const entry = entryKey(data.entry);
  const copy = /^(?:detail|peek|compare)_copy_(install|config|full)$/.exec(name);
  if (
    copy ||
    name === "content_copy" ||
    name === "detail_mobile_copy" ||
    name === "browse_card_copy_install" ||
    name === "compare_drawer_snippet_copy"
  ) {
    const variant = copyVariant(copy?.[1] ?? data.variant);
    return entry ? { name: "content_copy", data: { entry, surface, variant } } : null;
  }

  switch (name) {
    case "integrations_detail_install_copy_click":
    case "integration_card_copy_click": {
      const slug = key(data.integrationSlug);
      const variant = name === "integration_card_copy_click" ? "snippet" : "install";
      return slug
        ? { name: "content_copy", data: { entry: `integrations/${slug}`, surface, variant } }
        : null;
    }
    case "detail_citation_open": {
      if (!entry) return null;
      if (data.citation === "package")
        return { name: "content_download_click", data: { entry, surface } };
      if (data.citation === "docs") return { name: "content_docs_click", data: { entry, surface } };
      if (data.citation === "repo" || data.citation === "source-repo")
        return { name: "content_source_click", data: { entry, surface } };
      return null;
    }
    case "detail_source_open":
    case "detail_mobile_source":
    case "browse_card_source_open":
    case "compare_drawer_source_open":
    case "peek_source":
    case "content_source_click":
      return entry ? { name: "content_source_click", data: { entry, surface } } : null;
    case "detail_docs_open":
    case "peek_docs":
    case "content_docs_click":
      return entry ? { name: "content_docs_click", data: { entry, surface } } : null;
    case "detail_schema_link_click":
      if (data.kind !== "download") return null;
      return entry ? { name: "content_download_click", data: { entry, surface } } : null;
    case "content_download_click":
      return entry ? { name, data: { entry, surface } } : null;
    case "sponsorship_impression":
    case "sponsorship_outbound_click": {
      const campaign = key(data.campaign);
      const placement = key(data.placement);
      return campaign &&
        placement &&
        ["footer", "page", "listing", "brief", "entry"].includes(placement)
        ? { name, data: { campaign, placement } }
        : null;
    }
    case "sponsor_github_click":
    case "sponsor_kit_copy":
      return { name, data: {} };
    case "sponsor_cta_click": {
      const source =
        surface && ["navigation", "footer", "page", "category", "browse", "entry"].includes(surface)
          ? surface
          : "page";
      return data.destination === "advertise" || data.destination === "sponsor"
        ? { name, data: { destination: data.destination, surface: source } }
        : null;
    }
    case "sponsors_section_credit_click":
    case "sponsors_section_partner_click":
    case "partner_click": {
      const partner = key(data.partnerSlug ?? data.sponsorSlug ?? data.partner);
      return partner ? { name: "partner_click", data: { partner } } : null;
    }
    case "sponsors_section_inquiry_open_click":
      return { name: "inquiry_open", data: { surface: "partners" } };
    case "placement_form_open":
      return data.topic === "sponsorship"
        ? { name: "inquiry_open", data: { surface: "advertise" } }
        : null;
    case "inquiry_open":
    case "inquiry_submitted":
      return surface === "partners" || surface === "advertise" || surface === "tools"
        ? { name, data: { surface } }
        : null;
    case "placement_email_click":
    case "placement_email_copy":
      return data.topic === "sponsorship" || data.topic === "tool" || data.topic === "job"
        ? { name, data: { topic: data.topic } }
        : null;
    case "submit_success":
    case "submission_draft_ready":
      return key(data.category) && (data.path === "gate" || data.path === "manual")
        ? { name: "submission_draft_ready", data: { category: data.category, path: data.path } }
        : null;
    case "newsletter-subscribe":
    case "newsletter_signup":
      return typeof data.pending === "boolean"
        ? { name: "newsletter_signup", data: { source: key(data.source), pending: data.pending } }
        : null;
    default:
      return null;
  }
}

export function performanceFields(values: Properties) {
  const fields: Record<string, number> = {};
  for (const metric of ["lcp", "inp", "cls", "fcp", "ttfb"]) {
    const value = values[metric];
    if (typeof value === "number" && value >= 0 && value <= (metric === "cls" ? 100 : 60000)) {
      fields[metric] = value;
    }
  }
  return fields;
}
