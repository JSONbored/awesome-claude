import { Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils";

/**
 * A one-line pointer to the MCP connect page. Plain text with a link, so it
 * never reads as a sponsor slot or a card.
 */
export function McpConnectLink({ lead, className }: { lead: string; className?: string }) {
  return (
    <p className={cn("text-sm text-ink-muted", className)}>
      {lead}{" "}
      <Link
        to="/integrations/$slug"
        params={{ slug: "mcp-server" }}
        className="font-medium text-ink underline underline-offset-4 hover:no-underline"
      >
        Connect the HeyClaude MCP server
      </Link>
    </p>
  );
}
