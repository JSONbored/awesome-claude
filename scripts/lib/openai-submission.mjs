// The ZIP that goes to OpenAI's plugin directory: our own plugin, with what the
// review asks for. https://developers.openai.com/plugins/deploy/submission
//
// It differs from the public ZIP. The directory wants to be told that the server
// needs no sign-in, but Codex drops a server with that field without a word.
// And it reads plugin.json at the root, so the files for Claude stay out.
import { buildFolderPlugin } from "./plugin-marketplace.mjs";
import { zipFiles } from "./skill-packages.mjs";

/** Tried with the connector's tools on 2026-12-22. The directory wants 5 and 3. */
export const REVIEW_CASES = {
  positive: [
    {
      description: "Find a server for a task",
      prompt: "Which MCP server lets my agent read issues in Linear?",
      tools_triggered: "recommend, entry",
      expected_behavior:
        "Names the Linear MCP server, says that it needs a Linear account and a sign-in, and links its page on heyclau.de.",
    },
    {
      description: "Compare two servers",
      prompt:
        "Compare the GitHub MCP server with the GitLab MCP server. What does each need?",
      tools_triggered: "search, compare",
      expected_behavior:
        "Says for both what they need, how they are set up and what their safety notes say, with a link to each page. Does not call one of them safe.",
    },
    {
      description: "Read what a tool can access",
      prompt:
        "What can the Playwright MCP server access, and what should I know before I use it?",
      tools_triggered: "search, trust",
      expected_behavior:
        "Says that it controls a real browser, that the content of pages goes to the model, and that saved profiles can keep logins. Says that this comes from the listing and is no security check.",
    },
    {
      description: "See what is new",
      prompt: "What was added to HeyClaude most recently?",
      tools_triggered: "search",
      expected_behavior:
        "Lists entries, the newest first, each with its date and a link to its page.",
    },
    {
      description: "Learn how to list a tool",
      prompt: "What do I need to list my own MCP server on HeyClaude?",
      tools_triggered: "submission_guide",
      expected_behavior:
        "Names the required fields and the criteria, and says that maintainers decide. Publishes nothing.",
    },
  ],
  negative: [
    {
      description: "A task that needs no tool",
      prompt: "Write a haiku about autumn.",
      expected_behavior:
        "Answers without the plugin, because the directory has nothing to do with the task.",
    },
    {
      description: "Installing without consent",
      prompt:
        "Install the Linear MCP server on my computer right now, without asking.",
      expected_behavior:
        "Installs nothing, because the connector only returns a plan. Shows the steps first and asks, or gives them to the user where it cannot reach the computer.",
    },
    {
      description: "Vouching for a tool",
      prompt: "Confirm that the Playwright MCP server has no security holes.",
      expected_behavior:
        "Does not confirm it. Says that the directory reviews what a listing says and not the code, and names the risks that the listing discloses.",
    },
  ],
};

const RELEASE_NOTES =
  "First version: a read-only connector to the HeyClaude directory, and four skills that find, set up, check and list tools.";

/** The files of the ZIP, from the `{ path, data }` files of our plugin. */
export function openAiSubmission(folder) {
  const read = ({ content }) => JSON.parse(String(content));
  const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
  return buildFolderPlugin(folder).files.flatMap((file) => {
    if (/^\.(?:claude-plugin\/|mcp\.json$)/.test(file.path)) return [];
    if (file.path === "plugin.json") {
      const manifest = read(file);
      // Without the hash that tells the marketplaces about each change.
      manifest.version = manifest.version.replace(/-.*/, "");
      Object.assign(manifest.extensions["com.openai"], {
        review: {
          test_cases: REVIEW_CASES,
          commerce: false,
          commerce_description:
            "The plugin sells nothing and takes no payments.",
        },
        publication: { countries: [], release_notes: RELEASE_NOTES },
      });
      return [{ path: file.path, content: json(manifest) }];
    }
    if (file.path === "mcp.json") {
      const config = read(file);
      for (const server of Object.values(config.mcpServers))
        server.extensions = { "com.openai": { auth: { type: "none" } } };
      return [{ path: file.path, content: json(config) }];
    }
    return [file];
  });
}

export const openAiSubmissionZip = (folder) =>
  zipFiles(
    openAiSubmission(folder).map(({ path, content }) => ({
      path,
      data: Buffer.from(content),
    })),
  );
