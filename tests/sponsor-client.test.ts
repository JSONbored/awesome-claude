import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NO_SPONSORS, startSponsorRefresh } from "@/lib/sponsor-client";

const now = Date.parse("2026-12-09T20:00:00Z");
const fetchMock = vi.fn<typeof fetch>();
const onPlacement = vi.fn();
let visibility: EventTarget & { visibilityState: DocumentVisibilityState };
let stopRefresh: (() => void) | undefined;

function sponsor(campaign: string, expiresAt: number) {
  return {
    campaign,
    name: "Example",
    description: "Test placement",
    href: "https://example.com/",
    expiresAt: new Date(expiresAt).toISOString(),
  };
}

function activeResponse(expiresAt = Date.now() + 180_000) {
  return Response.json({
    serverTime: Date.now(),
    sponsors: [sponsor("fixture", expiresAt)],
  });
}

beforeEach(() => {
  vi.useFakeTimers({
    now,
    toFake: ["Date", "performance", "setTimeout", "clearTimeout"],
  });
  visibility = Object.assign(new EventTarget(), {
    visibilityState: "visible" as DocumentVisibilityState,
  });
  vi.stubGlobal("document", visibility);
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  onPlacement.mockClear();
});

afterEach(() => {
  stopRefresh?.();
  stopRefresh = undefined;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("sponsor refresh", () => {
  it("recovers from a temporary HTTP failure and stops polling after a successful empty response", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockImplementationOnce(async () => activeResponse())
      .mockImplementationOnce(async () =>
        Response.json({ serverTime: Date.now(), sponsors: [] }),
      );
    stopRefresh = startSponsorRefresh(onPlacement);
    await vi.advanceTimersByTimeAsync(0);
    expect(onPlacement).toHaveBeenLastCalledWith(NO_SPONSORS);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(onPlacement).toHaveBeenLastCalledWith([
      expect.objectContaining({ campaign: "fixture" }),
    ]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(onPlacement).toHaveBeenLastCalledWith(NO_SPONSORS);

    await vi.advanceTimersByTimeAsync(120_000);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("aborts an unresponsive request and retries", async () => {
    fetchMock
      .mockImplementationOnce(
        (_url, options) =>
          new Promise((_resolve, reject) => {
            options?.signal?.addEventListener("abort", () =>
              reject(new DOMException("aborted", "AbortError")),
            );
          }),
      )
      .mockImplementationOnce(async () => activeResponse());
    stopRefresh = startSponsorRefresh(onPlacement);

    await vi.advanceTimersByTimeAsync(8_000);
    expect(fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    expect(onPlacement).toHaveBeenLastCalledWith(NO_SPONSORS);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(onPlacement).toHaveBeenLastCalledWith([
      expect.objectContaining({ campaign: "fixture" }),
    ]);
  });

  it("keeps a confirmed card visible during refresh and removes it at its original expiry", async () => {
    let finishRefresh!: (response: Response) => void;
    fetchMock
      .mockImplementationOnce(async () => activeResponse(now + 65_000))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishRefresh = resolve;
          }),
      );
    stopRefresh = startSponsorRefresh(onPlacement);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(onPlacement).toHaveBeenCalledOnce();
    expect(onPlacement).toHaveBeenLastCalledWith([
      expect.objectContaining({ campaign: "fixture" }),
    ]);

    await vi.advanceTimersByTimeAsync(5_000);
    expect(onPlacement).toHaveBeenLastCalledWith(NO_SPONSORS);
    finishRefresh(activeResponse(now + 65_000));
    await vi.advanceTimersByTimeAsync(0);
    expect(onPlacement).toHaveBeenLastCalledWith(NO_SPONSORS);
  });

  it("ignores an obsolete response while hidden and fetches fresh data on return", async () => {
    let finishHiddenRequest!: (response: Response) => void;
    fetchMock
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishHiddenRequest = resolve;
          }),
      )
      .mockImplementationOnce(async () => activeResponse());
    stopRefresh = startSponsorRefresh(onPlacement);

    visibility.visibilityState = "hidden";
    visibility.dispatchEvent(new Event("visibilitychange"));
    finishHiddenRequest(activeResponse());
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(onPlacement).toHaveBeenLastCalledWith(NO_SPONSORS);

    visibility.visibilityState = "visible";
    visibility.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(0);
    expect(onPlacement).toHaveBeenLastCalledWith([
      expect.objectContaining({ campaign: "fixture" }),
    ]);
  });

  it("takes an ended sponsor down and keeps the ones still running", async () => {
    fetchMock
      .mockImplementationOnce(async () =>
        Response.json({
          serverTime: Date.now(),
          sponsors: [
            sponsor("ending", now + 30_000),
            sponsor("running", now + 600_000),
          ],
        }),
      )
      .mockImplementationOnce(async () =>
        Response.json({
          serverTime: Date.now(),
          sponsors: [sponsor("running", now + 600_000)],
        }),
      );
    stopRefresh = startSponsorRefresh(onPlacement);
    await vi.advanceTimersByTimeAsync(0);
    expect(onPlacement).toHaveBeenLastCalledWith([
      expect.objectContaining({ campaign: "ending" }),
      expect.objectContaining({ campaign: "running" }),
    ]);

    await vi.advanceTimersByTimeAsync(30_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(onPlacement).toHaveBeenLastCalledWith([
      expect.objectContaining({ campaign: "running" }),
    ]);
  });
});
