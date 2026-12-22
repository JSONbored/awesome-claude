import { cn } from "@/lib/utils";

/** Picks the coding agent an install command is shown for. Renders nothing for a single one. */
export function ClientToggle({
  clients,
  activeId,
  onSelect,
}: {
  clients: { id: string; label: string }[];
  activeId: string;
  onSelect: (id: string) => void;
}) {
  if (clients.length < 2) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Coding agent">
      {clients.map((client) => (
        <button
          key={client.id}
          type="button"
          aria-pressed={client.id === activeId}
          onClick={() => onSelect(client.id)}
          className={cn(
            "h-7 rounded-md border px-2.5 text-xs transition-colors",
            client.id === activeId
              ? "border-ink bg-ink text-background"
              : "border-border bg-background text-ink-muted hover:border-ink/20 hover:text-ink",
          )}
        >
          {client.label}
        </button>
      ))}
    </div>
  );
}
