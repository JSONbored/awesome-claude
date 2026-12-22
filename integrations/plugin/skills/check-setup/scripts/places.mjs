// Where the coding agents keep their settings, skills and instructions.

import fs from "node:fs";
import path from "node:path";

const mcpServers = (settings) => settings.mcpServers;

/** The files and folders to look at, for one computer and one project. */
export function places({ home, cwd, env, platform }) {
  const root = projectRoot(cwd);
  const claude = env.CLAUDE_CONFIG_DIR || path.join(home, ".claude");
  const codex = env.CODEX_HOME || path.join(home, ".codex");
  const config = env.XDG_CONFIG_HOME || path.join(home, ".config");
  const appData = {
    darwin: path.join(home, "Library", "Application Support"),
    win32: env.APPDATA || path.join(home, "AppData", "Roaming"),
  };
  const user = (app, file, rest) => ({ app, scope: "user", file, ...rest });
  const project = (app, file, rest) => ({
    app,
    scope: "project",
    file: path.join(root, file),
    ...rest,
  });

  // One file holds Claude Code's servers for every project and for one of them.
  const claudeJson = path.join(
    env.CLAUDE_CONFIG_DIR ? claude : home,
    ".claude.json",
  );
  const ofThisProject = ({ projects }) =>
    Object.entries(projects ?? {}).find(([folder]) =>
      [root, cwd].some((own) => sameFolder(folder, own)),
    )?.[1]?.mcpServers;

  const found = {
    // `servers` picks the servers out of the file. `strict` marks an app that
    // refuses comments.
    mcp: [
      user("Claude Code", claudeJson, { servers: mcpServers, strict: true }),
      {
        ...user("Claude Code", claudeJson, { servers: ofThisProject }),
        scope: "local",
        strict: true,
      },
      project("Claude Code", ".mcp.json", {
        servers: mcpServers,
        strict: true,
      }),
      user(
        "Claude app",
        path.join(
          appData[platform] ?? config,
          "Claude",
          "claude_desktop_config.json",
        ),
        { servers: mcpServers },
      ),
      user("Codex", path.join(codex, "config.toml"), {
        servers: (settings) => settings.mcp_servers,
      }),
      project("Codex", ".codex/config.toml", {
        servers: (settings) => settings.mcp_servers,
      }),
      user("Cursor", path.join(home, ".cursor", "mcp.json"), {
        servers: mcpServers,
      }),
      project("Cursor", ".cursor/mcp.json", { servers: mcpServers }),
      project("VS Code", ".vscode/mcp.json", {
        servers: (settings) => settings.servers,
      }),
      user("Copilot", path.join(home, ".copilot", "mcp-config.json"), {
        servers: mcpServers,
      }),
      user(
        "Windsurf",
        path.join(home, ".codeium", "windsurf", "mcp_config.json"),
        { servers: mcpServers },
      ),
      user("Devin", path.join(config, "devin", "mcp_config.json"), {
        servers: mcpServers,
      }),
      project("Devin", ".devin/mcp_config.json", { servers: mcpServers }),
      user("Gemini CLI", path.join(home, ".gemini", "settings.json"), {
        servers: mcpServers,
      }),
      project("Gemini CLI", ".gemini/settings.json", { servers: mcpServers }),
    ],
    // Codex, Cursor, Gemini CLI and others share the folder `.agents/skills`.
    skills: [
      user("Claude Code", path.join(claude, "skills")),
      project("Claude Code", ".claude/skills"),
      user("Codex and others", path.join(home, ".agents", "skills")),
      project("Codex and others", ".agents/skills"),
      user("Codex and others", path.join(codex, "skills")),
      user("Cursor", path.join(home, ".cursor", "skills")),
      project("Cursor", ".cursor/skills"),
    ],
    hooks: [
      user("Claude Code", path.join(claude, "settings.json")),
      project("Claude Code", ".claude/settings.json"),
      project("Claude Code", ".claude/settings.local.json"),
      user("Codex", path.join(codex, "hooks.json")),
      project("Codex", ".codex/hooks.json"),
    ],
    instructions: [
      user("Claude Code", path.join(claude, "CLAUDE.md")),
      project("Claude Code", "CLAUDE.md"),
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
