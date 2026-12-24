import { NextRequest, NextResponse } from "next/server";
import { getCinemetaCatalog } from "@/lib/sources";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Browse or search IMDb movies & TV series via Cinemeta v3 (no API key).
 *
 * Query params:
 *   type    - "movie" | "series" (default "movie")
 *   catalog - "top" | "year" | "imdbRating" (default "top")
 *   genre   - optional genre name (e.g. "Action", "Drama", "Sci-Fi")
 *   search  - optional keyword search
 *   skip    - pagination offset (default 0)
 */
export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const type = sp.get("type") === "series" ? "series" : "movie";
    const rawCatalog = sp.get("catalog");
    const catalog =
      rawCatalog === "year" || rawCatalog === "imdbRating" ? rawCatalog : "top";
    const genre = sp.get("genre") || undefined;
    const search = sp.get("search") || undefined;
    const skip = Number(sp.get("skip") || "0");

    const items = await getCinemetaCatalog({
      type,
      catalog,
      genre,
      search,
      skip: Number.isFinite(skip) ? skip : 0,
    });

    return NextResponse.json({
      code: 0,
      source: "cinemeta",
      type,
      catalog,
      count: items.length,
      data: { items },
    });
  } catch (e) {
    return NextResponse.json(
      { code: 500, source: "cinemeta", message: (e as Error).message, data: { items: [] } },
      { status: 500 }
    );
  }
}
