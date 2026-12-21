import { actionFor, performanceFields } from "./umami-actions";
import { currentUrlPath, externalReferrer, shouldTrackUmamiPage } from "./umami-nav-lib";

const origin = "https://heyclau.de";

// The site check and campaign destinations have their own delivery policies.
export function siteCollectionBody(body: string, site: string): string | null {
  try {
    const { type, payload } = JSON.parse(body);
    if (payload?.website !== site) return body;
    if (typeof payload.url !== "string" || !payload.url) return null;
    const url = new URL(payload.url, origin);
    if (url.origin !== origin || !shouldTrackUmamiPage(url.pathname)) return null;
    const { website, hostname, screen, language, title, name, data } = payload;
    const ref = payload.referrer ? new URL(payload.referrer, origin) : null;
    const referrer =
      ref?.origin === origin
        ? shouldTrackUmamiPage(ref.pathname)
          ? currentUrlPath(ref)
          : ""
        : externalReferrer(payload.referrer, origin);
    const page = { website, hostname, screen, language, title, url: currentUrlPath(url), referrer };
    if (type === "performance") {
      const metrics = performanceFields(payload);
      return Object.keys(metrics).length
        ? JSON.stringify({ type, payload: { ...page, ...metrics } })
        : null;
    }
    if (type !== "event") return null;
    if (name === undefined) return JSON.stringify({ type, payload: page });
    if (typeof name !== "string") return null;
    const action = actionFor(name, data ?? {});
    return action ? JSON.stringify({ type, payload: { ...page, ...action } }) : null;
  } catch {
    return null;
  }
}
