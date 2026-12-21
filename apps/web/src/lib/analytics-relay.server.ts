import { Buffer } from "node:buffer";

import {
  getCloudflareBinding,
  getCloudflareRuntime,
  getEnvString,
} from "@/lib/cloudflare-env.server";
import { getSiteDb } from "@/lib/db";
import { analyticsEventSite } from "@/lib/visitor-network-lib";

const DAY = 86_400_000;
const CHECK_SITE = "00000000-0000-4000-8000-000000000000";
const DEFAULT_SITE = "b734c138-2949-4527-9160-7fe5d0e81121";
type Destination = { service?: boolean; origin: string; token: string };
type Delivery = { id?: string; created?: number; body: string; agent: string; ip: string };

export function relayMode() {
  const mode = getEnvString("UMAMI_RELAY_MODE");
  return mode === "primary" || mode === "mirror" ? mode : "off";
}

function destination(): Destination | null {
  try {
    const { origin, token, service } = JSON.parse(getEnvString("UMAMI_RELAY"));
    if (
      typeof origin !== "string" ||
      new URL(origin).origin !== origin ||
      !origin.startsWith("https://")
    )
      return null;
    if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) return null;
    return { origin, token, service: service === true };
  } catch {
    return null;
  }
}

// The database never receives the relay credential, session cache or plaintext visitor data.
async function bufferKey(target: Destination) {
  const material = new TextEncoder().encode(`analytics-buffer-v1:${target.origin}:${target.token}`);
  const key = await crypto.subtle.digest("SHA-256", material);
  return crypto.subtle.importKey("raw", key, "AES-GCM", false, ["encrypt", "decrypt"]);
}

async function buffer(target: Destination, event: Delivery) {
  const db = getSiteDb();
  if (!db) return false;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(event));
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await bufferKey(target),
    plaintext,
  );
  const ciphertext = Buffer.concat([iv, new Uint8Array(sealed)]).toString("base64");
  const now = Date.now();
  // Refuse new writes when the oldest pending event is 8192 inserts behind.
  // Both ends use the primary key, even during a prolonged outage.
  const result = await db
    .prepare(
      `INSERT INTO analytics_buffer (created_at, retry_at, ciphertext)
     SELECT ?, ?, ? WHERE COALESCE(
       (SELECT MAX(id) FROM analytics_buffer) - (SELECT MIN(id) FROM analytics_buffer), 0
     ) < 8191`,
    )
    .bind(now, now, ciphertext)
    .run();
  return result.meta?.changes === 1;
}

async function signDelivery(token: string, headers: Headers, body: string) {
  const stamp = Math.floor(Date.now() / 1000).toString();
  const nonce = crypto.randomUUID();
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(token),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const input = [
    "v1",
    "POST",
    "/api/collect",
    stamp,
    nonce,
    headers.get("user-agent") ?? "",
    headers.get("x-analytics-ip") ?? "",
    headers.get("x-umami-cache") ?? "",
    body,
  ].join("\n");
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(input));
  const hex = Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("");
  headers.set("authorization", `HMAC-SHA256 ${stamp}.${nonce}.${hex}`);
}

type Writer = { fetch: (url: string, init: RequestInit) => Promise<Response> };
async function submit(writer: Writer | undefined, token: string, event: Delivery) {
  if (!writer) return null;
  const body = JSON.stringify({
    ...event,
    id: event.id ?? crypto.randomUUID(),
    created: event.created ?? Date.now(),
  });
  const headers = new Headers({
    "content-type": "application/json",
    "user-agent": "AnalyticsDelivery/1.0",
  });
  await signDelivery(token, headers, body);
  return writer.fetch("https://delivery.invalid/api/collect", {
    method: "POST",
    headers,
    body,
    redirect: "manual",
    signal: AbortSignal.timeout(8000),
  });
}

async function deliver(target: Destination, event: Delivery, cache?: string | null) {
  const headers = new Headers({
    "content-type": "application/json",
    "user-agent": event.agent,
  });
  if (event.ip) headers.set("x-analytics-ip", event.ip);
  if (cache) headers.set("x-umami-cache", cache);
  try {
    let response: Response | null;
    if (target.service) {
      response = await submit(
        getCloudflareBinding<Writer>("ANALYTICS_WRITER"),
        target.token,
        event,
      );
      if (!response) return null;
    } else {
      await signDelivery(target.token, headers, event.body);
      response = await fetch(`${target.origin}/api/collect`, {
        method: "POST",
        headers,
        body: event.body,
        redirect: "manual",
        signal: AbortSignal.timeout(8000),
      });
    }
    if (
      response.ok ||
      response.status === 400 ||
      response.status === 413 ||
      response.status === 422
    )
      return response;
    await response.body?.cancel();
  } catch {
    // Network failures, including timeouts, are retryable. Never log the fetch URL.
  }
  return null;
}

function answer(status: number, body = "{}") {
  return new Response(body, {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

export async function collectWithRelay(
  body: string,
  headers: Headers,
  primary: boolean,
  report = false,
) {
  const target = destination();
  if (!target) return answer(503);
  const site = analyticsEventSite(body);
  const check = site === CHECK_SITE;
  if (!report && !check && site !== (getEnvString("UMAMI_WEBSITE_ID") || DEFAULT_SITE))
    return answer(403);
  const event = {
    id: crypto.randomUUID(),
    created: Date.now(),
    body,
    agent: (headers.get("user-agent") || "Mozilla/5.0").slice(0, 512),
    ip: headers.get("cf-connecting-ip") || "",
  };
  const result = await deliver(target, event, primary ? headers.get("x-umami-cache") : null);
  if (result) {
    if (result.ok || check)
      return answer(result.ok ? 200 : result.status, (await result.text()) || "{}");
    await result.body?.cancel();
    return answer(result.status);
  }
  if (!check) {
    try {
      if (await buffer(target, event)) return answer(202);
    } catch {
      // Do not acknowledge an event that never reached durable storage.
    }
    console.warn("[analytics] failed to persist an undelivered event");
  }
  return answer(502);
}

// Never share the primary collector's signed cache with the comparison collector.
export function mirrorEvent(body: string, headers: Headers, report = false) {
  const work = collectWithRelay(body, headers, false, report)
    .then(async (response) => {
      if (!response.ok && analyticsEventSite(body) !== CHECK_SITE)
        console.warn("[analytics] mirror rejected event", response.status);
      await response.body?.cancel();
    })
    .catch(() => console.warn("[analytics] mirror unavailable"));
  const ctx = getCloudflareRuntime()?.ctx as
    { waitUntil?: (task: Promise<void>) => void } | undefined;
  if (ctx?.waitUntil) {
    ctx.waitUntil(work);
    return;
  }
  return work;
}

export async function replayAnalytics(now = Date.now()) {
  const db = getSiteDb();
  if (!db) return;
  await db
    .prepare("DELETE FROM analytics_buffer WHERE created_at <= ?")
    .bind(now - DAY)
    .run();
  const target = destination();
  if (!target || relayMode() === "off") return;
  // Claim a bounded batch atomically. Abandoned claims are retried next tick.
  const { results } = await db
    .prepare(
      `UPDATE analytics_buffer SET retry_at = ? WHERE id IN
     (SELECT id FROM analytics_buffer WHERE retry_at <= ? ORDER BY retry_at, id LIMIT 24)
     RETURNING id, ciphertext`,
    )
    .bind(now + 600_000, now)
    .all<{ id: number; ciphertext: string }>();
  if (!results.length) return;
  const key = await bufferKey(target);
  const completed: number[] = [];
  for (let i = 0; i < results.length; i += 4) {
    await Promise.all(
      results.slice(i, i + 4).map(async (row) => {
        try {
          const bytes = new Uint8Array(Buffer.from(row.ciphertext, "base64"));
          const decoded = await crypto.subtle.decrypt(
            { name: "AES-GCM", iv: bytes.slice(0, 12) },
            key,
            bytes.slice(12),
          );
          const response = await deliver(target, JSON.parse(new TextDecoder().decode(decoded)));
          if (!response) return;
          completed.push(row.id);
          await response.body?.cancel();
        } catch {
          console.warn("[analytics] buffered delivery failed");
        }
      }),
    );
  }
  if (completed.length) {
    await db
      .prepare(`DELETE FROM analytics_buffer WHERE id IN (${completed.map(() => "?").join(",")})`)
      .bind(...completed)
      .run();
  }
}
