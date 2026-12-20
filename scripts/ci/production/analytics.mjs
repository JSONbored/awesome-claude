import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const relay = "https://heyclau.de/u/api/send";
// A site id that exists nowhere. The collector looks every event's site up in
// its database before recording, so its "not found" answer shows that the
// relay reached the collector and that the collector's database answered,
// without recording anything and without a site kept only for this check.
const noSite = "00000000-0000-4000-8000-000000000000";
// The collector answers a client it takes for a bot before it looks anything
// up, so the check has to look like a browser to exercise a visitor's path.
const browser =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";

export function checkEvent(site = noSite) {
  return {
    type: "event",
    payload: {
      website: site,
      hostname: "heyclau.de",
      url: "/__collection-check",
      title: "collection check",
      language: "en-US",
      screen: "1280x720",
    },
  };
}

/** Null when the collector looked the site up and found none, otherwise what went wrong. */
export function verdict(status, body) {
  let parsed = null;
  try {
    parsed = JSON.parse(body);
  } catch {
    // judged by the status below
  }
  if (status === 200 && parsed && typeof parsed === "object" && parsed.beep) {
    return "the collector took the check for a bot and looked nothing up";
  }
  if (status === 200)
    return "the collector accepted an event for a site that does not exist";
  if (status !== 400) return `the relay answered ${status}`;
  const message = parsed?.error?.message;
  if (typeof message !== "string" || !/website not found/i.test(message)) {
    return "the relay answered 400 without the collector's site lookup";
  }
  return null;
}

async function main() {
  let problem = "";
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(relay, {
        method: "POST",
        redirect: "error",
        headers: {
          "content-type": "application/json",
          origin: "https://heyclau.de",
          "user-agent": browser,
        },
        body: JSON.stringify(checkEvent()),
        signal: AbortSignal.timeout(15000),
      });
      problem = verdict(
        response.status,
        (await response.text()).slice(0, 4000),
      );
      if (!problem) {
        console.log(
          "Analytics collection: the relay reached the collector and its database answered.",
        );
        return;
      }
    } catch (error) {
      problem = `the request failed (${error instanceof Error ? error.name : "error"})`;
    }
    if (attempt < 3) await delay(attempt * 10000);
  }
  console.error(`::error title=Analytics collection is failing::${problem}`);
  process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
