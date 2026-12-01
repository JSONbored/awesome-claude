import { definePlugin } from "nitro";
import { fetchService } from "nitro/services";

// Nitro runs its plugins while the Worker starts (createHandler → useNitroApp at module scope). This one hands the
// lazily loaded SSR service a single request object that src/server.ts recognizes by identity, so the service, the
// TanStack server entry and the router's module graph are evaluated as startup work (Workers allow 1 s) rather than
// in the first request an isolate serves (Workers Free allow 10 ms of CPU a request). Nothing is rendered, and a
// failure only leaves the import to the first request, as before.
// fetchService passes a Request through as the same object (h3's toRequest returns it when no init is given), so the
// identity check in src/server.ts holds. A build with no `ssr` service rejects, and the catch keeps that silent.
const SSR_WARMUP = Symbol.for("heyclaude.ssr-warmup");

export default definePlugin(() => {
  const warmup = new Request("https://heyclau.de/__ssr-warmup");
  (globalThis as Record<symbol, unknown>)[SSR_WARMUP] = warmup;
  Promise.resolve()
    .then(() => fetchService("ssr", warmup))
    .catch(() => undefined);
});
