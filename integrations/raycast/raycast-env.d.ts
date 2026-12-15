/// <reference types="@raycast/api">

/* 🚧 🚧 🚧
 * This file is auto-generated from the extension's manifest.
 * Do not modify manually. Instead, update the `package.json` file.
 * 🚧 🚧 🚧 */

/* eslint-disable @typescript-eslint/ban-types */

type ExtensionPreferences = {
  /** Preferred App - Show this app first when a compatible installer is available. You can still choose another app. */
  "preferredApp": "choose" | "claude-code" | "codex" | "cursor" | "antigravity",
  /** List Layout - Toggle details at any time using the action panel. */
  "showDetails": boolean,
  /** Claude Code Project - Project folder for agents, commands, rules, hooks and statuslines. Leave blank for personal text resources. Scripts require a project. */
  "claudeProject"?: string,
  /** Claude Code Skills Folder - Destination for verified skills. Use a project skills folder for project scope. */
  "claudeSkills"?: string,
  /** Codex Skills Folder - Destination for verified skills. Use a project skills folder for project scope. */
  "codexSkills"?: string,
  /** Claude Code Executable - Optional absolute path to the Claude Code CLI for MCP installs. */
  "claudeCli"?: string,
  /** Codex Executable - Optional absolute path to the Codex CLI for MCP installs. */
  "codexCli"?: string,
  /** Cursor MCP File - Optional JSON file for Cursor MCP installs. */
  "cursorConfig"?: string,
  /** Antigravity MCP File - Optional JSON file for Antigravity MCP installs. */
  "antigravityConfig"?: string,
  /** Saved Resources Folder - Save full references here for offline reading. */
  "libraryPath"?: string,
  /** Feed URL Override - Optional advanced feed URL for preview deployments or local ray develop smoke tests. Must end with /data/raycast-index.json. */
  "feedUrlOverride"?: string
}

/** Preferences accessible in all the extension's commands */
declare type Preferences = ExtensionPreferences

declare namespace Preferences {
  /** Preferences accessible in the `search` command */
  export type Search = ExtensionPreferences & {}
  /** Preferences accessible in the `search-agents` command */
  export type SearchAgents = ExtensionPreferences & {}
  /** Preferences accessible in the `search-mcp` command */
  export type SearchMcp = ExtensionPreferences & {}
  /** Preferences accessible in the `search-tools` command */
  export type SearchTools = ExtensionPreferences & {}
  /** Preferences accessible in the `search-skills` command */
  export type SearchSkills = ExtensionPreferences & {}
  /** Preferences accessible in the `search-rules` command */
  export type SearchRules = ExtensionPreferences & {}
  /** Preferences accessible in the `search-commands` command */
  export type SearchCommands = ExtensionPreferences & {}
  /** Preferences accessible in the `search-hooks` command */
  export type SearchHooks = ExtensionPreferences & {}
  /** Preferences accessible in the `search-guides` command */
  export type SearchGuides = ExtensionPreferences & {}
  /** Preferences accessible in the `search-collections` command */
  export type SearchCollections = ExtensionPreferences & {}
  /** Preferences accessible in the `search-statuslines` command */
  export type SearchStatuslines = ExtensionPreferences & {}
  /** Preferences accessible in the `trending` command */
  export type Trending = ExtensionPreferences & {}
  /** Preferences accessible in the `recent-updates` command */
  export type RecentUpdates = ExtensionPreferences & {}
  /** Preferences accessible in the `jobs` command */
  export type Jobs = ExtensionPreferences & {}
  /** Preferences accessible in the `submit-content` command */
  export type SubmitContent = ExtensionPreferences & {}
  /** Preferences accessible in the `get-involved` command */
  export type GetInvolved = ExtensionPreferences & {}
}

declare namespace Preferences {
  namespace Widgets {
    export type Discover = ExtensionPreferences & {
  /** Show - Choose the resources shown in Root Search. */
  "source": "mcp" | "trending" | "recent"
}
  }
}

declare namespace Arguments {
  /** Arguments passed to the `search` command */
  export type Search = {}
  /** Arguments passed to the `search-agents` command */
  export type SearchAgents = {}
  /** Arguments passed to the `search-mcp` command */
  export type SearchMcp = {}
  /** Arguments passed to the `search-tools` command */
  export type SearchTools = {}
  /** Arguments passed to the `search-skills` command */
  export type SearchSkills = {}
  /** Arguments passed to the `search-rules` command */
  export type SearchRules = {}
  /** Arguments passed to the `search-commands` command */
  export type SearchCommands = {}
  /** Arguments passed to the `search-hooks` command */
  export type SearchHooks = {}
  /** Arguments passed to the `search-guides` command */
  export type SearchGuides = {}
  /** Arguments passed to the `search-collections` command */
  export type SearchCollections = {}
  /** Arguments passed to the `search-statuslines` command */
  export type SearchStatuslines = {}
  /** Arguments passed to the `trending` command */
  export type Trending = {}
  /** Arguments passed to the `recent-updates` command */
  export type RecentUpdates = {}
  /** Arguments passed to the `jobs` command */
  export type Jobs = {}
  /** Arguments passed to the `submit-content` command */
  export type SubmitContent = {}
  /** Arguments passed to the `get-involved` command */
  export type GetInvolved = {}
}

