import satori from "satori";
import { html } from "satori-html";
import sharp from "sharp";
import { getOgFonts } from "./og-fonts";
import { buildOgCardHtml, type OgCardOptions } from "./og-render-lib";
import { OG_HEIGHT, OG_WIDTH } from "./og-image";

export async function renderCard(options: OgCardOptions) {
  const svg = await satori(
    { ...html(buildOgCardHtml(options)), key: null },
    {
      width: OG_WIDTH,
      height: OG_HEIGHT,
      fonts: getOgFonts(),
    },
  );
  return sharp(Buffer.from(svg)).png({ compressionLevel: 3 }).toBuffer();
}
