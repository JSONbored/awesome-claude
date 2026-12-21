import { afterEach, expect, it, vi } from "vitest";
import { observeVitals } from "@/components/web-vitals";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("batches landing metrics and sends late measurements once, including zero CLS", async () => {
  const page = Object.assign(new EventTarget(), { visibilityState: "visible" });
  const browser = new EventTarget();
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", browser);
  const send = vi.fn();
  const register = vi.fn();
  const stop = observeVitals(send, async () => ({
    onCLS: register,
    onINP: register,
    onLCP: register,
    onTTFB: register,
    onFCP: register,
  }));
  await Promise.resolve();
  expect(register).toHaveBeenCalledTimes(5);
  vi.useFakeTimers();
  const report = register.mock.calls[0][0];
  report({ id: "1", name: "LCP", value: 1200 });
  report({ id: "2", name: "FCP", value: 900 });
  vi.advanceTimersByTime(10000);
  expect(send).toHaveBeenCalledWith({ lcp: 1200, fcp: 900 });
  report({ id: "1", name: "LCP", value: 1200 });
  report({ id: "3", name: "CLS", value: 0 });
  report({ id: "4", name: "TTFB", value: 61000 });
  page.visibilityState = "hidden";
  page.dispatchEvent(new Event("visibilitychange"));
  browser.dispatchEvent(new Event("pagehide"));
  expect(send).toHaveBeenLastCalledWith({ cls: 0 });
  report({ id: "5", name: "INP", value: 88 });
  await Promise.resolve();
  expect(send).toHaveBeenLastCalledWith({ inp: 88 });
  stop();
  report({ id: "6", name: "INP", value: 50 });
  browser.dispatchEvent(new Event("pagehide"));
  expect(send).toHaveBeenCalledTimes(3);
});
