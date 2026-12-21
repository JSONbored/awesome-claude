import { performanceFields } from "@/lib/umami-actions";

// Web Vitals reports document metrics. Keep the landing page even if the
// router navigates before LCP or INP settles. Never send a missing metric as 0.
export function observeVitals(
  send: (metrics: Record<string, number>) => void,
  load = () => import("web-vitals"),
) {
  let cancelled = false;
  let pending: Record<string, number> = {};
  const seen = new Set<string>();
  let timer: ReturnType<typeof setTimeout>;
  function flush() {
    clearTimeout(timer);
    if (cancelled || !Object.keys(pending).length) return;
    send(pending);
    pending = {};
  }
  function onVisibility() {
    if (document.visibilityState === "hidden") flush();
  }
  function report({ name, value, id }: { name: string; value: number; id: string }) {
    if (cancelled || seen.has(id)) return;
    const metric = performanceFields({ [name.toLowerCase()]: value });
    if (!Object.keys(metric).length) return;
    seen.add(id);
    Object.assign(pending, metric);
    if (document.visibilityState === "hidden") queueMicrotask(flush);
    else if (Object.keys(pending).length === 1) timer = setTimeout(flush, 10000);
  }
  void load()
    .then(({ onCLS, onINP, onLCP, onTTFB, onFCP }) => {
      if (cancelled) return;
      onCLS(report);
      onINP(report);
      onLCP(report);
      onTTFB(report);
      onFCP(report);
      document.addEventListener("visibilitychange", onVisibility);
      window.addEventListener("pagehide", flush);
    })
    .catch(() => {
      // A blocked metrics module must not affect navigation.
    });
  return () => {
    cancelled = true;
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", flush);
  };
}
