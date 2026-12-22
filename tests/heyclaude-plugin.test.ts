import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  MARKETPLACE_SOURCE,
  buildFolderPlugin,
  buildMarketplace,
  checkMarketplaceFiles,
  pluginZip,
} from "../scripts/lib/plugin-marketplace.mjs";
import { readFiles } from "../scripts/lib/skill-packages.mjs";

const files = readFiles(
  fileURLToPath(new URL("../integrations/plugin", import.meta.url)),
);
const text = (name: string) =>
  String(files.find((file) => file.path === name)!.data);
const json = (name: string) => JSON.parse(text(name));

describe("our own plugin", () => {
  it("tells every app the same about itself", () => {
    const claude = json(".claude-plugin/plugin.json");
    const open = json("plugin.json");
    for (const field of [
      "name",
      "version",
      "description",
      "author",
      "homepage",
      "repository",
      "license",
      "keywords",
    ])
      expect(open[field], field).toEqual(claude[field]);
    const listing = open.extensions["com.openai"].interface;
    expect(listing).toMatchObject({
      displayName: claude.displayName,
      websiteURL: claude.homepage,
      supportURL: claude.supportUrl,
      privacyPolicyURL: claude.privacyPolicyUrl,
      termsOfServiceURL: claude.termsOfServiceUrl,
      logo: claude.icon,
    });
    // The limits of OpenAI's directory.
    expect(listing.shortDescription.length).toBeLessThanOrEqual(30);
    expect(listing.defaultPrompt).toHaveLength(3);
  });

  it("points every app at the same connector", () => {
    const { url } = json(".mcp.json").mcpServers.heyclaude;
    expect(url).toBe("https://heyclau.de/api/mcp");
    // The open format allows nothing else here. Codex drops a server that has
    // one more field, and says nothing.
    expect(json("mcp.json").mcpServers.heyclaude).toEqual({
      type: "streamable-http",
      url,
    });
  });

  it("names only files that it has", () => {
    const paths = files.map((file) => file.path);
    const named = JSON.stringify(json("plugin.json")).match(/\.\/[\w./-]+/g)!;
    for (const file of named) expect(paths).toContain(file.slice(2));
    expect(paths).not.toContain("hooks/hooks.json");
    for (const skill of paths.filter((file) => file.endsWith("/SKILL.md")))
      expect(text("README.md")).toContain(`\`${skill.split("/")[1]}\``);
  });

  it("ships as it is, with a version that follows its files", () => {
    const plugin = buildFolderPlugin(files);
    const versions = ["plugin.json", ".claude-plugin/plugin.json"].map(
      (name) =>
        JSON.parse(plugin.files.find((file) => file.path === name)!.content)
          .version,
    );
    expect(versions[0]).toMatch(/^1\.0\.0-r[0-9a-f]{12}$/);
    expect(versions[1]).toBe(versions[0]);
    const changed = buildFolderPlugin(
      files.map((file) =>
        file.path === "README.md" ? { ...file, data: Buffer.from("x") } : file,
      ),
    );
    expect(changed.files[0].content).not.toBe(plugin.files[0].content);
    for (const { path: name, data } of files)
      if (!name.endsWith("plugin.json"))
        expect(plugin.files.find((file) => file.path === name)!.content).toBe(
          data,
        );
    // One folder, as the apps that take a ZIP want it.
    const zip = pluginZip(plugin).toString("latin1");
    for (const { path: name } of files)
      expect(zip).toContain(`heyclaude/${name}`);
  });

  it("can be published, and says how to install it", () => {
    const { files: published } = buildMarketplace([], {
      firstPartyAuthors: [],
      folderPlugins: [buildFolderPlugin(files)],
    });
    expect(checkMarketplaceFiles(published)).toEqual([]);
    expect(text("README.md")).toContain(
      `claude plugin install heyclaude --marketplace ${MARKETPLACE_SOURCE}`,
    );
    expect(text("README.md")).toContain("codex plugin add heyclaude@heyclaude");
  });
});
