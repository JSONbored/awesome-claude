// One SQL statement on the site's D1 database, over Cloudflare's REST API. It
// imports nothing, so a step that holds the token runs no dependency code.
const ACCOUNT_ID =
  process.env.CLOUDFLARE_ACCOUNT_ID ?? "918f0f0e2eb26709d1cf4fb76085c8fb";
const DATABASE_ID =
  process.env.SITE_DB_ID ?? "2897db33-c0c7-4d15-af73-618cb83a0a33";

/** The response of D1, also when it reports an error of its own. */
export async function querySiteDb(sql, params = []) {
  const token = process.env.CLOUDFLARE_API_TOKEN ?? "";
  if (!token) throw new Error("CLOUDFLARE_API_TOKEN is not set.");
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/d1/database/${DATABASE_ID}/query`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ sql, params }),
      signal: AbortSignal.timeout(30_000),
    },
  );
  const payload = await response.json().catch(() => null);
  if (!response.ok && !payload)
    throw new Error(`D1 answered ${response.status}.`);
  return payload;
}

/** The rows of a response. Throws when the statement did not succeed. */
export function rowsOf(payload, what) {
  const rows = payload?.result?.[0]?.results;
  if (payload?.success === true && Array.isArray(rows)) return rows;
  const message = payload?.errors?.[0]?.message;
  throw new Error(`D1 did not return ${what}${message ? `: ${message}` : "."}`);
}
