// Exclude search text, tokens and hashes. Keep only bounded campaign labels.
export function currentUrlPath(location: { pathname: string; search: string }): string {
  const params = new URLSearchParams(location.search);
  const campaign = new URLSearchParams();
  for (const key of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"]) {
    const value = params.get(key);
    if (value && /^[a-z0-9][a-z0-9._ -]{0,79}$/i.test(value)) campaign.set(key, value);
  }
  return location.pathname + (campaign.size ? "?" + campaign : "");
}

export function externalReferrer(referrer: string, origin: string): string {
  if (!referrer) return "";
  try {
    const url = new URL(referrer);
    return url.origin !== origin && /^https?:$/.test(url.protocol) ? url.origin + "/" : "";
  } catch {
    return "";
  }
}

export function shouldTrackUmamiPage(pathname: string) {
  return !/^\/brief\/approve\/?$/i.test(pathname);
}
