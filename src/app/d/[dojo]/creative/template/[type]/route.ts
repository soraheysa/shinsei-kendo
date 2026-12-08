import { isSkinType } from "@/lib/engine/skins";
import { skinTemplateSvg } from "@/lib/engine/skinTemplates";

/** Downloads the SVG template for one skin type (no member data, so no sign-in needed). */
export async function GET(_: Request, { params }: { params: Promise<{ dojo: string; type: string }> }) {
  const { type } = await params;
  const svg = isSkinType(type) ? skinTemplateSvg(type) : null;
  if (!svg) return new Response("No template for this skin type.", { status: 404 });
  return new Response(svg, {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Content-Disposition": `attachment; filename="template_${type}.svg"`,
      "Cache-Control": "public, max-age=3600",
    },
  });
}
