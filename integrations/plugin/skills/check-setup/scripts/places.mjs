// Where the coding agents keep their settings, skills and instructions.

import fs from "node:fs";
import path from "node:path";

/** The files and folders to look at, for one computer and one project. */
export function places({ home, cwd, env, platform }) {
  const root = projectRoot(cwd);
  const inHome = (...parts) => path.join(home, ...parts);
  const claude = env.CLAUDE_CONFIG_DIR || inHome(".claude");
  const codex = env.CODEX_HOME || inHome(".codex");
  const config = env.XDG_CONFIG_HOME || inHome(".config");
  const appData =
    platform === "win32"
      ? env.APPDATA || inHome("AppData", "Roaming")
      : platform === "darwin"
        ? inHome("Library", "Application Support")
        : config;

  const user = (app, file, rest) => ({ app, scope: "user", file, ...rest });
  const project = (app, file, rest) => ({
    app,
    scope: "project",
    file: path.join(root, file),
    ...rest,
  });
  // These apps refuse a comment, or a comma at the end of a list.
  const strict = true;

  // One file holds Claude Code's servers for every project and for each one.
  const claudeJson = path.join(
    env.CLAUDE_CONFIG_DIR ? claude : home,
    ".claude.json",
  );
  const isHere = (folder) => [root, cwd].some((own) => sameFolder(folder, own));
  const thisProject = ({ projects }) =>
    Object.entries(projects ?? {}).find(([folder]) => isHere(folder))?.[1];
  const claudeSettings = [
    user("Claude Code", path.join(claude, "settings.json"), { strict }),
    project("Claude Code", ".claude/settings.json", { strict }),
    project("Claude Code", ".claude/settings.local.json", { strict }),
  ];

  const found = {
    // `list` is the name that the app has for its list of servers.
    mcp: [
      user("Claude Code", claudeJson, { list: "mcpServers", strict }),
      {
        ...user("Claude Code", claudeJson, { list: "mcpServers", strict }),
        scope: "local",
        within: thisProject,
      },
      project("Claude Code", ".mcp.json", { list: "mcpServers", strict }),
      user(
        "Claude app",
        path.join(appData, "Claude", "claude_desktop_config.json"),
        { list: "mcpServers", strict },
      ),
      user("Codex", path.join(codex, "config.toml"), { list: "mcp_servers" }),
      project("Codex", ".codex/config.toml", { list: "mcp_servers" }),
      user("Cursor", inHome(".cursor", "mcp.json"), { list: "mcpServers" }),
      project("Cursor", ".cursor/mcp.json", { list: "mcpServers" }),
      user("VS Code", path.join(appData, "Code", "User", "mcp.json"), {
        list: "servers",
      }),
      project("VS Code", ".vscode/mcp.json", { list: "servers" }),
      user("Copilot", inHome(".copilot", "mcp-config.json"), {
        list: "mcpServers",
      }),
      user("Windsurf", inHome(".codeium", "windsurf", "mcp_config.json"), {
        list: "mcpServers",
      }),
      user(
        "Devin",
        path.join(
          platform === "win32" ? appData : config,
          "devin",
          "mcp_config.json",
        ),
        { list: "mcpServers" },
      ),
      project("Devin", ".devin/mcp_config.json", { list: "mcpServers" }),
      user("Gemini CLI", inHome(".gemini", "settings.json"), {
        list: "mcpServers",
      }),
      project("Gemini CLI", ".gemini/settings.json", { list: "mcpServers" }),
    ],
    // Claude Code does not read servers from these files, though many people
    // and some tools write them there.
    notRead: [
      ...claudeSettings,
      ...["mcp.json", ".mcp.json"].flatMap((name) => [
        user("Claude Code", path.join(claude, name)),
        project("Claude Code", `.claude/${name}`),
      ]),
    ],
    // Codex, Cursor, Gemini CLI and others share the folder `.agents/skills`.
    skills: [
      user("Claude Code", path.join(claude, "skills")),
      project("Claude Code", ".claude/skills"),
      user("Codex and others", inHome(".agents", "skills")),
      project("Codex and others", ".agents/skills"),
      user("Codex and others", path.join(codex, "skills")),
      user("Cursor", inHome(".cursor", "skills")),
      project("Cursor", ".cursor/skills"),
    ],
    hooks: [
      ...claudeSettings,
      user("Codex", path.join(codex, "hooks.json"), { strict }),
      project("Codex", ".codex/hooks.json", { strict }),
    ],
    instructions: [
      user("Claude Code", path.join(claude, "CLAUDE.md")),
      project("Claude Code", "CLAUDE.md"),
      project("Claude Code", ".claude/CLAUDE.md"),
      project("Claude Code", "CLAUDE.local.md"),
      user("Codex", path.join(codex, "AGENTS.md")),
      project("Codex", "AGENTS.md"),
    ],
  };
  // In the home folder, a project's files are the user's own files again.
  if (sameFolder(root, home))
    for (const kind of Object.keys(found))
      found[kind] = found[kind].filter((place) => place.scope !== "project");

  return {
    root,
    ...found,
    claudeJson,
    claudeSettings,
    isHere,
    thisProject,
    codexConfig: path.join(codex, "config.toml"),
    claudePlugins: path.join(claude, "plugins", "installed_plugins.json"),
  };
}

function sameFolder(a, b) {
  const real = (folder) => {
    try {
      return fs.realpathSync.native(folder);
    } catch {
      return path.resolve(folder);
    }
  };
  return a === b || real(a) === real(b);
}

/** The folder that holds `.git`, from `cwd` upwards, or `cwd` itself. */
function projectRoot(cwd) {
  for (let folder = cwd; ; folder = path.dirname(folder)) {
    if (fs.existsSync(path.join(folder, ".git"))) return folder;
    if (folder === path.dirname(folder)) return cwd;
  }
}
