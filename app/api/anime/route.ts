import { NextRequest, NextResponse } from "next/server";
import { fetchAniList } from "@/lib/sources";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Anime movies & series catalog powered by AniList GraphQL (no API key).
 *
 * Query params:
 *   mode    - "trending" | "popular" | "top" | "airing" | "search"
 *   q       - optional keyword search
 *   genre   - optional genre (e.g. "Action", "Fantasy", "Sci-Fi")
 *   format  - "TV" | "MOVIE" | "OVA" | "ONA" | "SPECIAL"
 *   page    - page number (default 1)
 *   perPage - items per page (default 20, max 30)
 */
export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const rawMode = sp.get("mode");
    const mode =
      rawMode === "popular" ||
      rawMode === "top" ||
      rawMode === "airing" ||
      rawMode === "search"
        ? rawMode
        : "trending";
    const q = sp.get("q") || undefined;
    const genre = sp.get("genre") || undefined;
    const format = sp.get("format") || undefined;
    const page = Number(sp.get("page") || "1");
    const perPage = Number(sp.get("perPage") || "20");

    const data = await fetchAniList({
      mode,
      q,
      genre,
      format,
      page: Number.isFinite(page) ? page : 1,
      perPage: Number.isFinite(perPage) ? perPage : 20,
    });

    return NextResponse.json({
      code: 0,
      source: "anilist",
      count: data.items.length,
      data,
    });
  } catch (e) {
    return NextResponse.json(
      {
        code: 500,
        source: "anilist",
        message: (e as Error).message,
        data: { items: [], hasNextPage: false },
      },
      { status: 500 }
    );
  }
}
