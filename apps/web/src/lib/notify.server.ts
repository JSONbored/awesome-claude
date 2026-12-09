// Server-only outbound notifications (Discord). Best-effort by design: a failure
// here must never block or fail the request that triggered it.

/** Escape attacker-controlled text before interpolating it into Discord markdown. */
export function escapeDiscordMarkdown(value: string): string {
  return value
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/@/g, "@\u200b")
    .replace(/[\\`*_{}[\]()#+\-.!|>~<>]/g, "\\$&");
}

/** Post a plain message to a Discord webhook. No-ops without a URL; never throws. */
export async function sendDiscordMessage(webhookUrl: string, content: string) {
  if (!webhookUrl) return { accepted: false };
  try {
    const url = new URL(webhookUrl);
    url.searchParams.set("wait", "true");
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return { accepted: false };
    const receipt = (await response.json().catch(() => undefined)) as { id?: unknown } | undefined;
    return {
      accepted: true,
      messageId: typeof receipt?.id === "string" ? receipt.id : undefined,
    };
  } catch {
    return { accepted: false };
  }
}
