import {
  Activity,
  BookOpen,
  Bot,
  Cpu,
  FileCode,
  Layers,
  Puzzle,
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
  plugins: Puzzle,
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

/**
 * One hue per category (OKLCH degrees), spread around the wheel so two
 * categories never read as the same colour in a mixed list.
 */
const CATEGORY_HUES: Record<string, number> = {
  agents: 265,
  mcp: 215,
  skills: 310,
  plugins: 125,
  commands: 150,
  hooks: 25,
  rules: 60,
  statuslines: 185,
  guides: 240,
  collections: 345,
  tools: 95,
};

export function categoryHue(category: string | undefined): number | undefined {
  return category ? CATEGORY_HUES[category] : undefined;
}
