import { afterEach, describe, expect, it, vi } from "vitest";

import { escapeDiscordMarkdown, sendDiscordMessage } from "@/lib/notify.server";

describe("Discord notifications", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("disables Discord mention parsing on webhook messages", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response('{"id":"discord-message"}', { status: 200 }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      sendDiscordMessage(
        "https://discord.example/webhook",
        "@everyone hello <@&123>",
      ),
    ).resolves.toEqual({ accepted: true, messageId: "discord-message" });

    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(url.searchParams.get("wait")).toBe("true");
    expect(JSON.parse(String(init.body))).toEqual({
      content: "@everyone hello <@&123>",
      allowed_mentions: { parse: [] },
    });
  });

  it("escapes untrusted text before Discord markdown interpolation", () => {
    expect(escapeDiscordMarkdown("@everyone **urgent** <@&123>")).toBe(
      "@\u200beveryone \\*\\*urgent\\*\\* \\<@\u200b&123\\>",
    );
  });

  it("treats missing or unreachable Discord webhooks as best effort", async () => {
    await expect(sendDiscordMessage("", "hello")).resolves.toEqual({
      accepted: false,
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );

    await expect(
      sendDiscordMessage("https://discord.example/webhook", "hello"),
    ).resolves.toEqual({ accepted: false });
  });
});
