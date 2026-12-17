import {
  Activity,
  BookOpen,
  Bot,
  Cpu,
  FileCode,
  Layers,
  Server,
  Sparkles,
  Terminal,
  Wrench,
  type LucideIcon,
} from "lucide-react";

/** One glyph per directory category, shared by every place that marks a category. */
export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  agents: Bot,
  mcp: Server,
  skills: Sparkles,
  commands: Terminal,
  hooks: Activity,
  rules: BookOpen,
  statuslines: Cpu,
  guides: FileCode,
  collections: Layers,
  tools: Wrench,
};

export function categoryIcon(category: string | undefined): LucideIcon {
  return (category && CATEGORY_ICONS[category]) || Sparkles;
}
