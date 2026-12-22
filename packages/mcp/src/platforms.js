/**
 * MCP platform helpers surface.
 *
 * Pure platform slug and compatibility helpers live in `platforms-lib.js`, and
 * the install setup of an entry for one platform in
 * `registry-platform-install-lib.js`. This module re-exports both, as
 * `@heyclaude/mcp/platforms`.
 */
export {
  SITE_URL,
  buildSkillPlatformCompatibility,
  platformFeedSlug,
} from "./platforms-lib.js";
export { forInstallPlatform } from "./registry-platform-install-lib.js";
