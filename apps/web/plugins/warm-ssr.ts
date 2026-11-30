import { definePlugin } from "nitro";

// Nitro runs its plugins while the Worker starts (createHandler → useNitroApp at module scope). This one hands the
// lazily loaded SSR service a single request object that src/server.ts recognizes by identity, so the service, the
// TanStack server entry and the router's module graph are evaluated as startup work (Workers allow 1 s) rather than
// in the first request an isolate serves (Workers Free allow 10 ms of CPU a request). Nothing is rendered, and a
// failure only leaves the import to the first request, as before.
const SSR_WARMUP = Symbol.for("heyclaude.ssr-warmup");

type SsrService = { fetch: (request: Request) => Promise<Response> | Response };

export default definePlugin(() => {
  const ssr = (globalThis as { __nitro_vite_envs__?: { ssr?: SsrService } }).__nitro_vite_envs__
    ?.ssr;
  if (typeof ssr?.fetch !== "function") return;
  const warmup = new Request("https://heyclau.de/__ssr-warmup");
  (globalThis as Record<symbol, unknown>)[SSR_WARMUP] = warmup;
  Promise.resolve()
    .then(() => ssr.fetch(warmup))
    .catch(() => undefined);
});
