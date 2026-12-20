import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const relay = "https://heyclau.de/u/api/send";
// An analytics site that receives nothing but this check, so the event never
// counts as a visit to the directory.
const checkSite = "3446f1ff-7878-419e-99b3-53061d2883db";
// The collector records nothing for a client it takes for a bot, so the check
// has to look like a browser to exercise the same path a visitor does.
const browser =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";

export function checkEvent(site = checkSite) {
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

/** Null when the collector recorded the event, otherwise what went wrong. */
export function verdict(status, body) {
  if (status !== 200) return `the relay answered ${status}`;
  let parsed;
  try {
    parsed = JSON.parse(body);
  } catch {
    return "the relay answered 200 without JSON";
  }
  if (!parsed || typeof parsed !== "object")
    return "the relay answered 200 without an object";
  if (parsed.beep)
    return "the collector took the check for a bot and recorded nothing";
  if (
    typeof parsed.sessionId !== "string" ||
    typeof parsed.cache !== "string"
  ) {
    return "the collector did not return a session";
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
          "Analytics collection: an event went through the relay and was recorded.",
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
