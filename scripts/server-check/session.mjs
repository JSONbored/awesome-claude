// One MCP session with a server that is being checked: says hello, asks for
// the tools and keeps their names. `send` passes a message on and resolves to
// the answer with its id. The server is somebody else's program, so nothing
// it says is taken over except for names and numbers of a fixed form.

const TOOL_NAME = /^[\w.\-/:]{1,64}$/;
const VERSION = /^v?\d[\w.+-]{0,30}$/;
const MAX_TOOLS = 1000;
const MAX_PAGES = 20;

/** Why a server did not start, as far as its last words tell. */
export function reasonFor(words) {
  if (
    /E404|No matching distribution|not found in the package registry|manifest unknown|pull access denied|does not exist or may require/i.test(
      words,
    )
  )
    return "no such package";
  if (/ENOTFOUND|EAI_AGAIN|dns error|Temporary failure in name/i.test(words))
    return "no network";
  if (
    /api[_ -]?key|token|credential|unauthori[sz]ed|authenticat|password|secret|log ?in|environment variable/i.test(
      words,
    )
  )
    return "wants a real key";
  if (/usage:|required (?:option|argument)|missing required/i.test(words))
    return "wants an argument";
  return "stopped";
}

/**
 * Asks a server for its tools: `{ status: "ok", tools, size, version }`, where
 * `size` is the length of what an app tells the model about them, or
 * `{ status: "starts" }` for one that says hello and has none to show.
 */
export async function askForTools(send) {
  const hello = await send("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "heyclaude-server-check", version: "1.0.0" },
  });
  if (!hello?.result) return { status: "failed", reason: "refused" };
  await send("notifications/initialized");
  const tools = [];
  let size = 0;
  let cursor;
  for (let page = 0; page < MAX_PAGES; page++) {
    const answer = await send("tools/list", cursor ? { cursor } : {});
    const found = answer?.result?.tools;
    if (!Array.isArray(found)) break;
    size += JSON.stringify(
      found.map((tool) => [tool?.name, tool?.description, tool?.inputSchema]),
    ).length;
    tools.push(
      ...found
        .map((tool) => String(tool?.name ?? ""))
        .filter((name) => TOOL_NAME.test(name)),
    );
    cursor = answer.result.nextCursor;
    if (!cursor || tools.length > MAX_TOOLS) break;
  }
  const version = String(hello.result.serverInfo?.version ?? "");
  return {
    ...(tools.length
      ? { status: "ok", tools: [...new Set(tools)].slice(0, MAX_TOOLS), size }
      : { status: "starts" }),
    ...(VERSION.test(version) ? { version } : {}),
  };
}
