import { describe, expect, it } from "vitest";

import { runWithCloudflareRuntime } from "@/lib/cloudflare-env.server";
import {
  DEFAULT_OG_CARD_PATH,
  defaultOgCardResponse,
  ogRendersOnRequest,
} from "@/lib/og-on-request.server";

function assets(files: Record<string, string>) {
  const seen: string[] = [];
  return {
    seen,
    binding: {
      fetch: async (request: Request) => {
        const path = new URL(request.url).pathname;
        seen.push(path);
        const body = files[path];
        return body === undefined
          ? new Response("not found", { status: 404 })
          : new Response(body, { status: 200 });
      },
    },
  };
}

const request = new Request("https://heyclau.de/og?title=never-built");

describe("OG cards on request", () => {
  it("renders where no static assets are bound (development, tests)", () => {
    expect(
      runWithCloudflareRuntime(request, {}, undefined, () =>
        ogRendersOnRequest(),
      ),
    ).toBe(true);
  });

  it("renders nothing in production, where the static assets are bound", () => {
    const { binding } = assets({});
    expect(
      runWithCloudflareRuntime(request, { ASSETS: binding }, undefined, () =>
        ogRendersOnRequest(),
      ),
    ).toBe(false);
  });

  it("renders when the assets are bound but cannot answer a card", () => {
    expect(
      runWithCloudflareRuntime(request, { ASSETS: {} }, undefined, () =>
        ogRendersOnRequest(),
      ),
    ).toBe(true);
  });

  it("keeps the old build flag from enabling rendering on a Worker", () => {
    const { binding } = assets({});
    expect(
      runWithCloudflareRuntime(
        request,
        { ASSETS: binding, OG_RENDER_ON_REQUEST: "1" },
        undefined,
        () => ogRendersOnRequest(),
      ),
    ).toBe(false);
    expect(
      runWithCloudflareRuntime(
        request,
        { ASSETS: binding, OG_RENDER_ON_REQUEST: "true" },
        undefined,
        () => ogRendersOnRequest(),
      ),
    ).toBe(false);
  });

  it("answers an unbuilt card with the default card from the static assets", async () => {
    const { binding, seen } = assets({ [DEFAULT_OG_CARD_PATH]: "default-png" });
    const response = await runWithCloudflareRuntime(
      request,
      { ASSETS: binding },
      undefined,
      () => defaultOgCardResponse(request),
    );
    expect(seen).toEqual([DEFAULT_OG_CARD_PATH]);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toBe("public, max-age=3600");
    expect(await response.text()).toBe("default-png");
  });

  it("redirects to the default card when the assets cannot answer it", async () => {
    const { binding } = assets({});
    const response = await runWithCloudflareRuntime(
      request,
      { ASSETS: binding },
      undefined,
      () => defaultOgCardResponse(request),
    );
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(
      `https://heyclau.de${DEFAULT_OG_CARD_PATH}`,
    );
  });
});
