import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Brand marks for integrations and platforms.
 *
 * Real brand SVG paths sourced from Simple Icons (CC0 1.0) where an official
 * mark exists. Stylized in-house glyphs for protocols/specs without a
 * canonical mark (MCP, RSS, JSON Feed, OpenAPI).
 *
 * Paths are 24x24 viewBox. Defaults to currentColor for theme parity; pass
 * `brand` to use the canonical brand color.
 */

export type MarkId =
  | "raycast"
  | "mcp"
  | "npm"
  | "cursor"
  | "claude"
  | "anthropic"
  | "openai"
  | "rss"
  | "json"
  | "openapi"
  | "github"
  | "zed"
  | "continue"
  | "aider"
  | "gemini"
  | "vscode"
  | "windsurf";

interface BrandSpec {
  label: string;
  /** 24x24 SVG path data. */
  d: string;
  /** Optional brand color (oklch/hex). */
  brand?: string;
  /** Extra opaque sub-path rendered with reduced opacity. */
  shadow?: string;
}

// Path data: official marks from Simple Icons (https://simpleicons.org, CC0).
// Where no canonical mark exists, geometry below is original to HeyClaude.
const MARKS: Record<MarkId, BrandSpec> = {
  raycast: {
    label: "Raycast",
    brand: "#FF6363",
    d: "M6.004 11.21v1.689L0 6.896l.844-.845 5.16 5.16zm1.69 1.685H6.004L12.9 19.79l.844-.845-6.05-6.05zM23.156 11.105L12.896.844l-.85.85L16.275 5.92l-2.34 2.34L9.762 4.09l-.846.846 4.176 4.169-.969.967 1.262 1.262 7.586-7.586-.845-.844-.844.845-1.06-1.06.844-.845 1.06 1.06-.845.844 4.075 4.078zm-12.738 3.43l-.967.964 1.262 1.263 7.591-7.595-.847-.844-1.058 1.06-.847-.85.847-.843 1.058 1.058-.847.844zM3.36 8.55l-.844.844 1.158 1.156h1.265l-.81-.81L3.36 8.55zm10.435 10.436l-.843.846 1.156 1.156v-1.262l-.811-.81zM2.108 9.802l-.844.844L6.043 14.4v-1.69zm15.842 8.95v1.689l4.952-4.95-.846-.844-4.106 4.105zm-7.43-15.067l3.49 3.488-.845.844-2.643-2.645v.001L9.677 4.92zm5.182 13.81L7.092 8.32H5.404v1.689l9.872 9.873.7-.7z",
  },
  npm: {
    label: "npm",
    brand: "#CB3837",
    d: "M1.763 0C.786 0 0 .786 0 1.763v20.474C0 23.214.786 24 1.763 24h20.474c.978 0 1.763-.786 1.763-1.763V1.763C24 .786 23.214 0 22.237 0zM5.13 5.323l13.837.019-.009 13.836h-3.464l.01-10.382h-3.456L12.04 19.17H5.113z",
  },
  github: {
    label: "GitHub",
    brand: "#181717",
    d: "M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12",
  },
  cursor: {
    label: "Cursor",
    brand: "#000000",
    d: "M11.925 24l10.425-6-10.425-6L1.5 18l10.425 6zm10.425-6V6L11.925 0v12l10.425 6zM1.5 18V6l10.425 6v12L1.5 18z",
  },
  claude: {
    label: "Claude",
    brand: "#D97757",
    d: "M4.709 15.955l4.72-2.647.079-.23-.079-.128H9.2l-.79-.048-2.698-.073-2.339-.097-2.266-.122-.571-.121L0 11.784l.055-.352.48-.321.686.06 1.52.103 2.278.158 1.652.097 2.448.255h.389l.055-.157-.134-.098-.103-.097-2.358-1.596-2.552-1.688-1.336-.972-.724-.491-.364-.462-.158-1.008.656-.722.881.06.225.061.893.686 1.908 1.476 2.491 1.833.365.304.146-.103.018-.073-.164-.274-1.355-2.446-1.446-2.49-.644-1.032-.17-.619a2.97 2.97 0 01-.104-.729L6.283.134 6.696 0l.996.134.42.364.62 1.414 1.002 2.229 1.555 3.03.456.898.243.832.091.255h.158V9.01l.128-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.584.28.48.685-.067.444-.286 1.851-.559 2.903-.364 1.942h.212l.243-.242.985-1.306 1.652-2.064.73-.82.85-.904.547-.431h1.033l.76 1.129-.34 1.166-1.064 1.347-.881 1.142-1.264 1.7-.79 1.36.073.11.188-.02 2.856-.606 1.543-.28 1.841-.315.833.388.091.395-.328.807-1.969.486-2.309.462-3.439.813-.042.03.049.061 1.549.146.662.036h1.622l3.02.225.79.522.474.638-.079.485-1.215.62-1.64-.389-3.829-.91-1.312-.329h-.182v.11l1.093 1.068 2.006 1.81 2.509 2.33.127.578-.322.455-.34-.049-2.205-1.657-.851-.747-1.926-1.62h-.128v.17l.444.649 2.345 3.521.122 1.08-.17.353-.608.213-.668-.122-1.374-1.925-1.415-2.167-1.143-1.943-.14.08-.674 7.254-.316.37-.729.28-.607-.461-.322-.747.322-1.476.389-1.924.315-1.53.286-1.9.17-.632-.012-.042-.14.018-1.434 1.967-2.18 2.945-1.726 1.845-.414.164-.717-.37.067-.662.401-.589 2.388-3.036 1.44-1.882.93-1.086-.006-.158h-.055L4.132 18.56l-1.13.146-.487-.456.061-.746.231-.243 1.908-1.312-.006.006z",
  },
  anthropic: {
    label: "Anthropic",
    brand: "#181818",
    d: "M13.827 3.52h3.603L24 20.48h-3.603l-1.343-3.461H11.46l-1.343 3.46H6.514Zm-7.484 0h3.66L2.957 20.48H0Zm6.61 4.872l-2.46 6.327h4.918Z",
  },
  openai: {
    label: "OpenAI",
    brand: "#412991",
    d: "M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.4029-.6813zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z",
  },
  zed: {
    label: "Zed",
    brand: "#084CCF",
    d: "M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm0 1.5c5.799 0 10.5 4.701 10.5 10.5S17.799 22.5 12 22.5 1.5 17.799 1.5 12 6.201 1.5 12 1.5zm-5.25 5.25v3h7.06l-7.06 7.06v.94h10.5v-3h-7.06l7.06-7.06v-.94z",
  },
  continue: {
    label: "Continue",
    brand: "#000000",
    d: "M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zM8.5 6l7 6-7 6V6z",
  },
  aider: {
    label: "Aider",
    brand: "#14B8A6",
    d: "M12 1L2 6v6c0 5 4 9.5 10 11 6-1.5 10-6 10-11V6L12 1zm0 4l5 2.5v3c0 3-2 5.5-5 6.5-3-1-5-3.5-5-6.5v-3L12 5zm-1 4v3h-2v2h2v3h2v-3h2v-2h-2V9h-2z",
  },
  gemini: {
    label: "Gemini",
    brand: "#1C69FF",
    d: "M12 24A14.304 14.304 0 0 0 0 12 14.304 14.304 0 0 0 12 0a14.305 14.305 0 0 0 12 12 14.305 14.305 0 0 0-12 12",
  },
  vscode: {
    label: "VS Code",
    brand: "#007ACC",
    d: "M23.15 2.587L18.21.21a1.494 1.494 0 0 0-1.705.29l-9.46 8.63-4.12-3.128a.999.999 0 0 0-1.276.057L.327 6.96a1 1 0 0 0-.002 1.479L3.9 11.713 0 15.453a1 1 0 0 0 .002 1.479l1.322 1.901a1 1 0 0 0 1.276.057l4.12-3.128 9.46 8.63a1.494 1.494 0 0 0 1.704.29l4.942-2.377A1.5 1.5 0 0 0 24 20.85V3.949a1.5 1.5 0 0 0-.85-1.362zm-5.146 14.861L10.826 12l7.178-5.448v10.896Z",
  },
  windsurf: {
    label: "Devin (Windsurf)",
    brand: "#22B5BF",
    d: "M3 4l6 4-2 5 7-3 5 7 2-13zm0 12l8 4 10-3-9-2z",
  },
  // Protocol marks (no official brand) — stylized in-house glyphs.
  mcp: {
    label: "MCP",
    d: "M12 1.5L2.5 6.75v10.5L12 22.5l9.5-5.25V6.75L12 1.5zm0 2.29l7.5 4.143v8.134L12 20.21l-7.5-4.143V7.933L12 3.79zM9 9v6h1.5v-6H9zm4.5 0v6H15v-6h-1.5zm-2.25 0v6h1.5v-6h-1.5z",
  },
  rss: {
    label: "RSS",
    brand: "#F26522",
    d: "M19.199 24C19.199 13.467 10.533 4.8 0 4.8V0c13.165 0 24 10.835 24 24h-4.801zM3.291 17.415a3.293 3.293 0 1 1 0 6.585 3.293 3.293 0 0 1 0-6.585zM15.909 24h-4.665c0-6.169-5.075-11.244-11.244-11.244V8.09c8.727 0 15.909 7.184 15.909 15.91z",
  },
  json: {
    label: "JSON Feed",
    brand: "#FF8800",
    d: "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2.5 6h2v3h-2V8zm5 0h2v8h-2V8zm-5 5h2v3h-2v-3z",
  },
  openapi: {
    label: "OpenAPI",
    brand: "#6BA539",
    d: "M12 2a10 10 0 100 20 10 10 0 000-20zm0 1.5a8.5 8.5 0 110 17 8.5 8.5 0 010-17zM12 7a2.5 2.5 0 100 5 2.5 2.5 0 000-5zm6 4l-3 6-1.5-.75L16.5 10.25 18 11zm-12 0l3 6 1.5-.75L7.5 10.25 6 11z",
  },
};

export function IntegrationMark({
  name,
  className,
  size = 24,
  brand = false,
  title,
}: {
  name: MarkId;
  className?: string;
  size?: number;
  /** Use the canonical brand color when available. */
  brand?: boolean;
  title?: string;
}) {
  const spec = MARKS[name];
  const fill = brand && spec.brand ? spec.brand : "currentColor";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill}
      className={className}
      role="img"
      aria-label={title ?? spec.label}
    >
      <path d={spec.d} />
      {spec.shadow ? <path d={spec.shadow} opacity={0.55} /> : null}
    </svg>
  );
}

export function IntegrationMarkTile({
  name,
  size = 56,
  className,
  brand = false,
}: {
  /** A brand mark, or "heyclaude" for the site's own icon. */
  name: MarkId | "heyclaude";
  size?: number;
  className?: string;
  brand?: boolean;
}) {
  if (name === "heyclaude") {
    return (
      <img
        src="/icon.svg"
        alt="HeyClaude"
        width={size}
        height={size}
        className={cn("shrink-0 rounded-xl", className)}
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <div
      className={cn(
        "flex shrink-0 items-center justify-center rounded-xl border border-border bg-surface-2 text-ink",
        className,
      )}
      style={{ width: size, height: size }}
    >
      <IntegrationMark name={name} size={Math.round(size * 0.55)} brand={brand} />
    </div>
  );
}

/** Map a Platform id from the registry to a brand mark, when one exists. */
export function platformMark(platform: string): MarkId | null {
  switch (platform) {
    case "claude-code":
    case "claude-desktop":
      return "claude";
    case "cursor":
      return "cursor";
    case "vscode":
      return "vscode";
    case "windsurf":
      return "windsurf";
    case "codex":
      return "openai";
    case "gemini":
      return "gemini";
    case "raycast":
      return "raycast";
    case "aider":
      return "aider";
    case "zed":
      return "zed";
    case "continue":
      return "continue";
    default:
      return null;
  }
}

/**
 * Decorative GitHub mark sized by className, a drop-in for the lucide `Github`
 * icon that lucide-react 1.x removed with its other brand icons.
 */
export function GithubIcon({ className, ...props }: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      className={cn("shrink-0", className)}
      {...props}
    >
      <path d={MARKS.github.d} />
    </svg>
  );
}
