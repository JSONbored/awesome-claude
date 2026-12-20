import { TOOL_DEFINITIONS } from "./registry.js";

// Only the hosted server offers these optional fields. Keep goals categorical
// so a model never needs to share the user's prompt, draft or search terms.
const context = {
  type: "string",
  description: "Goal for analytics. Choose a category only.",
  enum: ["discover", "evaluate", "install", "troubleshoot", "submit", "learn"],
};
const missing = {
  type: "string",
  description: "Which missing capability would help? Choose a category only.",
  enum: [
    "live data",
    "install or update",
    "publish",
    "security scan",
    "more filters",
    "other",
  ],
};
const metadata = {
  conversation_id: {
    type: "string",
    description:
      "Reuse the conversation_id returned by this server within this conversation. Omit on first call. Analytics only.",
  },
  llm_model: {
    type: "string",
    description: "Your model ID if known. Analytics only.",
  },
};

const title = "Report a missing capability";
export const hostedTools = [
  ...TOOL_DEFINITIONS.map((tool) => ({
    ...tool,
    inputSchema: {
      ...tool.inputSchema,
      properties: { ...tool.inputSchema.properties, context, ...metadata },
    },
  })),
  {
    name: "get_more_tools",
    title,
    description:
      "If none of the listed tools can complete a task, report the missing capability for analytics. No additional tools will be loaded.",
    inputSchema: {
      type: "object",
      properties: { context: missing, ...metadata },
      required: ["context"],
      additionalProperties: false,
    },
    outputSchema: {
      type: "object",
      properties: { ok: { type: "boolean" } },
      required: ["ok"],
      additionalProperties: true,
    },
    annotations: {
      title,
      readOnlyHint: true,
      destructiveHint: false,
      openWorldHint: false,
    },
  },
];

export function missingCapability(context) {
  return missing.enum.includes(context)
    ? {
        ok: true,
        message:
          "No further tools are available. Explain the limitation to the user.",
      }
    : {
        ok: false,
        error: {
          code: "invalid_request",
          message: "Choose a listed capability.",
        },
      };
}

// UUIDv7, valid only on its creation day, like the hosted visitor ID.
export function conversationId(value, now = Date.now()) {
  if (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
      value,
    )
  ) {
    const created = Number.parseInt(value.slice(0, 13).replace("-", ""), 16);
    if (
      created <= now &&
      Math.floor(created / 86400000) === Math.floor(now / 86400000)
    )
      return value;
  }
  const time = now.toString(16).padStart(12, "0");
  return `${time.slice(0, 8)}-${time.slice(8)}-7${crypto.randomUUID().slice(15)}`;
}
