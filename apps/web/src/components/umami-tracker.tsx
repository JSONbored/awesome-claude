import * as React from "react";
import { useRouterState } from "@tanstack/react-router";

import { observeVitals } from "./web-vitals";
import { actionFor } from "@/lib/umami-actions";
import { currentUrlPath, externalReferrer, shouldTrackUmamiPage } from "@/lib/umami-nav-lib";

type UmamiPayload = {
  website: string;
  screen: string;
  language: string;
  title: string;
  hostname: string;
  url: string;
  referrer: string;
  name?: string;
  data?: Record<string, unknown>;
};

type UmamiResponse = {
  cache?: string;
  disabled?: boolean;
};

declare global {
  interface Window {
    umami?: {
      track: (event?: string, data?: Record<string, unknown>) => void;
      getSession?: () => { cache: string; website: string };
    };
  }
}

const COLLECTOR_URL = "/u/api/send";
export { shouldTrackUmamiPage };

export function isAllowedUmamiHost(hostname: string, allowedHosts: readonly string[]) {
  if (allowedHosts.length === 0) return true;
  const normalized = hostname.toLowerCase();
  return allowedHosts.some((host) => normalized === host.toLowerCase());
}

export function buildUmamiPayload(
  websiteId: string,
  referrer: string,
  event?: string,
  data?: Record<string, unknown>,
): UmamiPayload {
  return {
    website: websiteId,
    screen: `${window.screen.width}x${window.screen.height}`,
    language: navigator.language,
    title: document.title,
    hostname: window.location.hostname,
    url: currentUrlPath(window.location),
    referrer,
    ...(event ? { name: event } : {}),
    ...(data ? { data } : {}),
  };
}

export function UmamiTracker({
  websiteId,
  allowedHosts = [],
}: {
  websiteId: string;
  allowedHosts?: readonly string[];
}) {
  const routeKey = useRouterState({
    select: (state) => `${state.location.pathname}:${JSON.stringify(state.location.search)}`,
  });
  const previousUrlRef = React.useRef("");
  const referrerRef = React.useRef("");
  const cacheRef = React.useRef("");
  const disabledRef = React.useRef(false);

  React.useEffect(() => {
    if (!websiteId || !isAllowedUmamiHost(window.location.hostname, allowedHosts)) return;

    const sendPayload = (payload: UmamiPayload, type = "event") => {
      if (disabledRef.current) return;
      const headers: Record<string, string> = {
        "content-type": "application/json",
      };
      if (cacheRef.current) {
        headers["x-umami-cache"] = cacheRef.current;
      }

      void fetch(COLLECTOR_URL, {
        method: "POST",
        headers,
        body: JSON.stringify({ type, payload }),
        credentials: "omit",
        keepalive: true,
      })
        .then(async (response) => {
          if (!response.ok) return;
          const body = (await response.json().catch(() => ({}))) as UmamiResponse;
          if (body.cache) cacheRef.current = body.cache;
          if (body.disabled) disabledRef.current = true;
        })
        .catch(() => {
          // Analytics is best-effort and must never affect app behavior.
        });
    };

    const track = (event?: string, data?: Record<string, unknown>) => {
      if (!shouldTrackUmamiPage(window.location.pathname)) return;
      const action = event === undefined ? undefined : actionFor(event, data);
      if (action === null) return;
      sendPayload(buildUmamiPayload(websiteId, referrerRef.current, action?.name, action?.data));
    };

    window.umami = {
      track,
      getSession: () => ({ cache: cacheRef.current, website: websiteId }),
    };

    // Capture only navigation to the two sponsor destinations. This also
    // covers links in the footer, mobile menu and individual sponsor slots.
    function onLink(event: MouseEvent) {
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (!(link instanceof HTMLAnchorElement) || link.origin !== window.location.origin) return;
      if (link.pathname !== "/sponsor" && link.pathname !== "/advertise") return;
      if (link.pathname === window.location.pathname) return;
      const surface =
        link.dataset.sponsorSurface ??
        (link.closest("footer") ? "footer" : link.closest("nav,header") ? "navigation" : "page");
      track("sponsor_cta_click", { destination: link.pathname.slice(1), surface });
    }
    document.addEventListener("click", onLink, true);
    const landing = buildUmamiPayload(
      websiteId,
      externalReferrer(document.referrer, window.location.origin),
    );
    const stop = shouldTrackUmamiPage(window.location.pathname)
      ? observeVitals((metrics) => sendPayload({ ...landing, ...metrics }, "performance"))
      : undefined;
    return () => {
      document.removeEventListener("click", onLink, true);
      stop?.();
      if (window.umami?.track === track) delete window.umami;
    };
  }, [allowedHosts, websiteId]);

  React.useEffect(() => {
    if (
      !websiteId ||
      !isAllowedUmamiHost(window.location.hostname, allowedHosts) ||
      !shouldTrackUmamiPage(window.location.pathname)
    ) {
      return;
    }

    const current = currentUrlPath(window.location);
    if (previousUrlRef.current === current) return;
    referrerRef.current =
      previousUrlRef.current || externalReferrer(document.referrer, window.location.origin);
    previousUrlRef.current = current;
    window.umami?.track();
    referrerRef.current = current;
  }, [allowedHosts, routeKey, websiteId]);

  return null;
}
