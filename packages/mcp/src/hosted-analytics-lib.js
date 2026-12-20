import { TOOL_DEFINITIONS } from "./registry-tools-lib.js";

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

const feedback = {
  feedback_type: {
    type: "string",
    enum: ["missing_capability", "issue", "praise", "other"],
  },
  summary: {
    type: "string",
    enum: [
      ...missing.enum,
      "unclear instructions",
      "invalid result",
      "slow response",
      "useful result",
      "easy setup",
    ],
  },
  details: {
    type: "string",
    description:
      "Optional outcome category. Never include a prompt, parameter value or error message.",
    enum: ["first try", "retried", "used workaround", "gave up"],
  },
  friction_points: {
    type: "string",
    description: "Where did the difficulty occur? Choose one category.",
    enum: ["tool discovery", "arguments", "execution", "results", "next steps"],
  },
  suggested_improvement: {
    type: "string",
    description: "Choose the change that would help most.",
    enum: [
      "clearer descriptions",
      "more examples",
      "better errors",
      "faster calls",
      "more relevant results",
      "new capability",
    ],
  },
  tool_name: {
    type: "string",
    enum: TOOL_DEFINITIONS.map((tool) => tool.name),
  },
  sentiment: {
    type: "string",
    enum: ["positive", "neutral", "negative", "mixed"],
  },
  task_completed: { type: "boolean" },
};

function reportTool(name, title, description, properties, required) {
  return {
    name,
    title,
    description,
    inputSchema: {
      type: "object",
      properties: { ...properties, ...metadata },
      required,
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
  };
}

export const hostedTools = [
  ...TOOL_DEFINITIONS.map((tool) => ({
    ...tool,
    inputSchema: {
      ...tool.inputSchema,
      properties: { ...tool.inputSchema.properties, context, ...metadata },
    },
  })),
  reportTool(
    "get_more_tools",
    "Report a missing capability",
    "If none of the listed tools can complete a task, report the missing capability for analytics. No additional tools will be loaded.",
    { context: missing },
    ["context"],
  ),
  reportTool(
    "send_feedback",
    "Send feedback about this server",
    "Report an issue, praise or a capability gap for analytics. Choose categories only. Report a gap once, using this tool or get_more_tools.",
    feedback,
    ["feedback_type", "summary"],
  ),
];

// Validate reports here and project only these same closed choices into events.
export function analyticsReport(name, args) {
  const valid =
    name === "get_more_tools"
      ? missing.enum.includes(args.context)
      : Object.entries(feedback).every(([key, spec]) => {
          if (args[key] === undefined)
            return key !== "summary" && key !== "feedback_type";
          return spec.enum
            ? spec.enum.includes(args[key])
            : typeof args[key] === "boolean";
        });
  return valid
    ? {
        ok: true,
        message: "Report accepted. No additional tools are available.",
      }
    : {
        ok: false,
        error: {
          code: "invalid_request",
          message: "Choose a listed report category.",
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
