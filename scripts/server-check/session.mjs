// One MCP session with a server that is being checked: says hello, asks for
// the tools and keeps their names. `send` passes a message on and resolves to
// the answer with its id. The server is somebody else's program, so nothing
// it says is taken over except for names and numbers of a fixed form.

const TOOL_NAME = /^[\w.-]{1,64}$/;
const VERSION = /^v?\d[\w.+-]{0,30}$/;
const MAX_TOOLS = 500;
const NO_SUCH_METHOD = -32601;
const MAX_PAGES = 20;

/** Why a server did not start, as far as its last words tell. */
export function reasonFor(output) {
  if (
    /\bE404\b|No matching distribution|not found in the package registry|manifest unknown|pull access denied|does not exist or may require|versions of \S+ were yanked/.test(
      output,
    )
  )
    return "no such package";
  // Before that it prints what it installs, and what calls what.
  const words = output
    .replace(/^npm warn .*$/gm, "")
    .trim()
    .slice(-600);
  if (
    /\b(?:ENOTFOUND|EAI_AGAIN|ECONNRESET)\b|Temporary failure in name/.test(
      words,
    )
  )
    return "no network";
  if (/(?:ModuleNotFound|Import|Attribute)Error|MODULE_NOT_FOUND/.test(words))
    return "broken package";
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
 * `{ status: "starts" }` for one that says hello and has none to show. A list
 * with an error on one of its pages is none.
 *
 * With `describe`, for the review of a submission, the answer also has what the
 * server says about itself and each tool, as text that nobody has checked.
 */
export async function askForTools(send, { describe = false } = {}) {
  const hello = await send("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "heyclaude-server-check", version: "1.0.0" },
  });
  if (!hello?.result)
    return {
      status: "failed",
      reason: "refused",
      words: String(hello?.error?.message ?? ""),
    };
  await send("notifications/initialized");
  const tools = [];
  const about = [];
  let size = 0;
  let cursor;
  for (let page = 0; page < MAX_PAGES; page++) {
    const answer = await send("tools/list", cursor ? { cursor } : {});
    if (answer?.error?.code === NO_SUCH_METHOD) break;
    const found = answer?.result?.tools;
    if (!Array.isArray(found))
      return {
        status: "failed",
        reason: "refused",
        words: String(answer?.error?.message ?? ""),
      };
    size += JSON.stringify(
      found.map((tool) => [tool?.name, tool?.description, tool?.inputSchema]),
    ).length;
    if (describe)
      about.push(
        ...found.map((tool) => ({
          name: String(tool?.name ?? "").slice(0, 64),
          description: String(tool?.description ?? "").slice(0, 1500),
          hints: tool?.annotations,
        })),
      );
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
    ...(describe
      ? {
          instructions: String(hello.result.instructions ?? "").slice(0, 4000),
          about: about.slice(0, MAX_TOOLS),
        }
      : {}),
  };
}
