// Validate the text readers copy, before any normalization can hide a missing transport.
export function configProblem(input) {
  if (!input?.trim())
    return "Include the client configuration for one MCP server.";
  let parsed;
  try {
    parsed = JSON.parse(input);
  } catch {
    return "Paste valid JSON without Markdown fences or comments.";
  }
  const object = (value) =>
    !!value && typeof value === "object" && !Array.isArray(value);
  if (
    !object(parsed) ||
    !object(parsed.mcpServers) ||
    Object.keys(parsed.mcpServers).length !== 1
  )
    return 'Use one named server in the "mcpServers" object.';
  const [[name, server]] = Object.entries(parsed.mcpServers);
  if (!name.trim() || !object(server))
    return "Give the server a name and configuration object.";
  if ("url" in server) {
    if (!["http", "sse"].includes(server.type) || "command" in server)
      return 'For a remote server specify "type": "http" or "type": "sse" and a URL without a command.';
    try {
      const url = new URL(server.url);
      const local = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
      if (
        typeof server.url !== "string" ||
        url.username ||
        url.password ||
        !(url.protocol === "https:" || (local && url.protocol === "http:"))
      )
        throw new Error();
    } catch {
      return "Use HTTPS or a loopback HTTP URL without embedded credentials.";
    }
  } else if (
    typeof server.command !== "string" ||
    !server.command.trim() ||
    ("type" in server && server.type !== "stdio")
  ) {
    return "Specify a local stdio command or a remote HTTP or SSE URL.";
  }
  if (
    "args" in server &&
    (!Array.isArray(server.args) ||
      !server.args.every((arg) => typeof arg === "string"))
  )
    return "Command arguments must be a JSON array of strings.";
  for (const key of ["env", "headers"]) {
    if (
      key in server &&
      (!object(server[key]) ||
        !Object.values(server[key]).every((v) => typeof v === "string"))
    )
      return "Environment variables and headers must be objects with string values.";
  }
  return "";
}
