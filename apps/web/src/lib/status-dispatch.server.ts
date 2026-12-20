/**
 * Starts the status probe (.github/workflows/status-probe.yml) from the Worker's cron. GitHub's own scheduler starts
 * this repository's scheduled workflows hours late or not at all, so the Worker asks for each run instead. The checks
 * themselves still run in GitHub Actions, outside Cloudflare.
 */
export const STATUS_PROBE_CRON = "*/10 * * * *";
export const STATUS_PROBE_DISPATCH_URL =
  "https://api.github.com/repos/JSONbored/awesome-claude/actions/workflows/status-probe.yml/dispatches";

export type StatusProbeDispatch = "dispatched" | "no-token" | `failed ${string}`;

/**
 * Ask GitHub to run the probe on main. `token` is STATUS_PROBE_GITHUB_TOKEN, a fine-grained token with Actions
 * read and write on this repository only. Never throws: a failed request is one missed check.
 */
export async function dispatchStatusProbe(
  token: string,
  fetcher: typeof fetch = fetch,
): Promise<StatusProbeDispatch> {
  if (!token) return "no-token";
  try {
    const response = await fetcher(STATUS_PROBE_DISPATCH_URL, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/vnd.github+json",
        "content-type": "application/json",
        "user-agent": "heyclaude-status-probe",
        "x-github-api-version": "2022-11-28",
      },
      body: JSON.stringify({ ref: "main" }),
      signal: AbortSignal.timeout(10_000),
    });
    return response.ok ? "dispatched" : `failed HTTP ${response.status}`;
  } catch {
    return "failed no response";
  }
}
