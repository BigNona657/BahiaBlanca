export const dynamic = "force-dynamic";

import { neon } from "@neondatabase/serverless";
import { NextResponse } from "next/server";

const sql = neon(process.env.DATABASE_URL!);

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ type: string; id: string }> }
) {
  const { type, id } = await params;

  let imageData: string | null = null;
  let isDailyMenu = false;

  try {
    if (type === "product") {
      const rows = await sql`SELECT image_data FROM products WHERE id = ${parseInt(id)} LIMIT 1`;
      imageData = rows[0]?.image_data as string | null;
    } else if (type === "category") {
      const rows = await sql`SELECT image_data FROM categories WHERE id = ${parseInt(id)} LIMIT 1`;
      imageData = rows[0]?.image_data as string | null;
    } else if (type === "setting") {
      const [key, indexStr] = id.split("_idx_");
      isDailyMenu = key === "daily_menus";
      const rows = await sql`SELECT value FROM app_settings WHERE key = ${key} LIMIT 1`;
      if (rows[0]?.value) {
        const raw = rows[0].value as string;
        if (raw.startsWith("data:")) {
          imageData = raw;
        } else {
          try {
            const parsed = JSON.parse(raw);
            if (indexStr !== undefined) {
              imageData = Array.isArray(parsed) ? (parsed[parseInt(indexStr)]?.image_data ?? null) : null;
            } else {
              imageData = parsed?.image_data ?? null;
            }
          } catch {
            imageData = null;
          }
        }
      }
    }
  } catch {
    return new NextResponse(null, { status: 500 });
  }

  if (!imageData) return new NextResponse(null, { status: 404 });

  const mime = imageData.startsWith("data:image/png") ? "image/png"
    : imageData.startsWith("data:image/webp") ? "image/webp"
    : "image/jpeg";

  const base64 = imageData.replace(/^data:image\/\w+;base64,/, "");
  const buffer = Buffer.from(base64, "base64");

  return new NextResponse(buffer, {
    headers: {
      "Content-Type": mime,
      // daily_menus cambia cada día — no cachear en browser
      "Cache-Control": isDailyMenu
        ? "no-store"
        : "public, max-age=86400, stale-while-revalidate=604800",
    },
  });
}
