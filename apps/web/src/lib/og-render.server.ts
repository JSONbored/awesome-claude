import type { OgCardOptions } from "@/lib/og-render-lib";

// Vite removes the Node renderer from production. The prerender runs it directly.
export async function renderOgPng(opts: OgCardOptions): Promise<Response> {
  if (!import.meta.env.DEV) throw new Error("Social cards are generated at build time");
  const { renderCard } = await import("./og-render-png");
  const png = await renderCard(opts);
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png" } });
}
