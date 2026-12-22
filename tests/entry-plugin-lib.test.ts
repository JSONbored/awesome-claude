import { describe, expect, it } from "vitest";

import {
  PLUGIN_COMMANDS,
  PLUGIN_MARKETPLACE,
  pluginInstalls,
} from "../apps/web/src/lib/entry-plugin-lib";
import {
  MARKETPLACE_NAME,
  MARKETPLACE_SOURCE,
} from "../scripts/lib/plugin-marketplace.mjs";

describe("PLUGIN_COMMANDS", () => {
  it("installs our own plugin from the published marketplace", () => {
    expect(PLUGIN_MARKETPLACE).toBe(MARKETPLACE_SOURCE);
    expect(PLUGIN_COMMANDS.map(({ command }) => command)).toEqual([
      `claude plugin install heyclaude --marketplace ${MARKETPLACE_SOURCE}`,
      `codex plugin marketplace add ${MARKETPLACE_SOURCE} && codex plugin add heyclaude@${MARKETPLACE_NAME}`,
    ]);
  });
});

describe("pluginInstalls", () => {
  it("offers a skill for Claude Code and Codex, from our marketplace", () => {
    const [claude, codex, ...rest] = pluginInstalls({
      category: "skills",
      pluginName: "trace-audio",
    });
    expect(claude.command).toBe(
      `claude plugin install trace-audio --marketplace ${MARKETPLACE_SOURCE}`,
    );
    expect(codex.command).toBe(
      `codex plugin marketplace add ${MARKETPLACE_SOURCE} && codex plugin add trace-audio@heyclaude`,
    );
    expect(rest).toEqual([]);
    for (const { refresh } of [claude, codex])
      expect(refresh).toContain(MARKETPLACE_NAME);
  });

  it("offers an agent or a command for Claude Code only", () => {
    expect(
      pluginInstalls({ category: "agents", pluginName: "review-agent" }).map(
        (item) => item.id,
      ),
    ).toEqual(["claude-code"]);
  });

  it("offers nothing for an entry that is not in the marketplace", () => {
    expect(pluginInstalls({ category: "skills" })).toEqual([]);
  });
});
