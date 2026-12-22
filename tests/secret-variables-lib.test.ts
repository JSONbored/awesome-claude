import { describe, expect, it } from "vitest";

import { buildMcpHarnessVariants } from "../packages/registry/src/mcp-harness-variants-lib.js";
import { nameSecretVariables } from "../packages/registry/src/secret-variables-lib.js";

const config = (settings: object, name = "acme") =>
  JSON.stringify({ mcpServers: { [name]: settings } }, null, 2);
const named = (settings: object, name = "acme") =>
  JSON.parse(nameSecretVariables(config(settings, name))).mcpServers[name];

describe("nameSecretVariables", () => {
  it("puts the name of a variable in the place of a key", () => {
    const env = {
      ACME_API_KEY: "YOUR_API_KEY",
      ACME_TOKEN: "<your token>",
      ACME_DB_PASSWORD: "password",
      AWS_ACCESS_KEY_ID: "your-id",
      ACME_URL: "https://your-instance.example.com",
      MAX_TOKENS: "50000",
      TAG_KEY: "your-tag-key",
      ACME_SECRET: "",
      OTHER_KEY: "${MINE}",
      AUTH_TOKEN: "Bearer YOUR_TOKEN",
    };
    expect(named({ command: "npx", args: ["-y", "acme"], env })).toEqual({
      command: "npx",
      args: ["-y", "acme"],
      env: {
        ...env,
        ACME_API_KEY: "${ACME_API_KEY}",
        ACME_TOKEN: "${ACME_TOKEN}",
        ACME_DB_PASSWORD: "${ACME_DB_PASSWORD}",
        AWS_ACCESS_KEY_ID: "${AWS_ACCESS_KEY_ID}",
      },
    });
  });

  it("leaves an example where a variable could do harm", () => {
    for (const env of [
      // Other programs use these names too.
      { API_TOKEN: "YOUR_TOKEN" },
      { API_KEY: "YOUR_KEY" },
      { DB_PASSWORD: "your-password" },
      { PAT_VALUE: "your_pat_value" },
      // The reader picks one for this server, not the one that is there.
      { SOLANA_PRIVATE_KEY: "<dedicated-wallet-private-key>" },
      // Without a key, Claude Code would hand on the text "${ACME_KEY}".
      { ACME_KEY: "YOUR_OPTIONAL_KEY" },
      // Not Amazon, so it must not get the keys for Amazon.
      { AWS_ACCESS_KEY_ID: "YOUR_ID", AWS_ENDPOINT_URL_S3: "https://a.dev" },
    ])
      expect(named({ command: "npx", env }).env).toEqual(env);
  });

  it("names the key in a header after its service", () => {
    for (const [header, value, result, server] of [
      ["Authorization", "Bearer YOUR_ALPIC_TOKEN", "Bearer ${ALPIC_TOKEN}"],
      ["Authorization", "Bearer YOUR_API_KEY", "Bearer ${ACME_API_KEY}"],
      ["Authorization", "Bearer <YOUR_TOKEN>", "Bearer ${ACME_TOKEN}"],
      ["Authorization", "Bearer acme_live_...", "Bearer ${ACME_API_KEY}"],
      ["Authorization", "YOUR_ACCESS_PASSWORD", "${ACME_PASSWORD}"],
      ["x-api-key", "YOUR_KEY", "${BROWSER_USE_API_KEY}", "browser-use"],
      ["api_key", "YOUR_KEY", "${_12HAPPY_API_KEY}", "12happy"],
      ["Authorization", "Bearer ${MINE}", "Bearer ${MINE}"],
      // Codex could not send this one from a variable.
      ["Authorization", "Token YOUR_KEY", "Token YOUR_KEY"],
      ["x-region", "YOUR_REGION", "YOUR_REGION"],
    ])
      expect(
        named(
          { type: "http", url: "https://a", headers: { [header]: value } },
          server,
        ).headers,
      ).toEqual({ [header]: result });
  });

  it("leaves any other text as it is", () => {
    for (const snippet of [
      undefined,
      "",
      "claude mcp add acme -e ACME_API_KEY=YOUR_API_KEY -- npx acme",
      '{ "servers": { "a": { "env": { "A_KEY": "b" } } } }',
      '{"mcpServers":{"a":{"command":"npx"},"b":null,"c":{"env":[]}}}',
    ])
      expect(nameSecretVariables(snippet)).toBe(snippet);
  });

  it("reaches every app in its own form", () => {
    const snippet = nameSecretVariables(
      config({
        command: "npx",
        args: ["acme"],
        env: { ACME_KEY: "YOUR_KEY", ACME_TOKEN: "YOUR_TOKEN" },
      }),
    );
    const variants = buildMcpHarnessVariants({ configSnippet: snippet })!;
    expect(variants["claude-code"].note).toBe(
      "The config takes ACME_KEY and ACME_TOKEN from your environment. Set them first, in your shell or under env in ~/.claude/settings.json, and take out the ones that you do not use.",
    );
    expect(variants.codex!.configSnippet).toContain(
      'env_vars = ["ACME_KEY", "ACME_TOKEN"]',
    );
    expect(variants.codex!.note).toContain("Set them first, in your shell,");
    expect(variants.cursor!.configSnippet).toContain('"${env:ACME_KEY}"');
    expect(variants.gemini!.configSnippet).toContain('"${ACME_KEY}"');
    // The Claude app replaces nothing, so it shows what to fill in.
    expect(variants["claude-desktop"]!.configSnippet).toContain('"<ACME_KEY>"');
    expect(variants["claude-desktop"]!.note).toContain("in the place of each");
    // Nothing to set, nothing to say.
    expect(
      buildMcpHarnessVariants({ configSnippet: config({ command: "npx" }) }),
    ).toMatchObject({
      "claude-code": {},
      cursor: { note: expect.not.stringContaining("environment") },
    });
  });
});
