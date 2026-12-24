import { NextRequest, NextResponse } from "next/server";
import { ARCHIVE_COLLECTIONS, searchArchiveMovies } from "@/lib/sources";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Search and browse safe public-domain feature films, comedy, sci-fi,
 * film noir, cartoons & documentaries from the Internet Archive.
 *
 * Query params:
 *   q          - optional search keyword
 *   collection - collection id (default "all")
 *   sort       - "downloads" | "date" | "title" (default "downloads")
 *   page       - page number (default 1)
 *   rows       - items per page (default 24, max 40)
 */
export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const q = sp.get("q") || undefined;
    const collection = sp.get("collection") || "all";
    const rawSort = sp.get("sort");
    const sort =
      rawSort === "date" || rawSort === "title" ? rawSort : "downloads";
    const page = Number(sp.get("page") || "1");
    const rows = Number(sp.get("rows") || "24");

    const data = await searchArchiveMovies({
      q,
      collection,
      sort,
      page: Number.isFinite(page) ? page : 1,
      rows: Number.isFinite(rows) ? rows : 24,
    });

    return NextResponse.json({
      code: 0,
      source: "archive.org",
      collections: ARCHIVE_COLLECTIONS,
      data,
    });
  } catch (e) {
    return NextResponse.json(
      {
        code: 500,
        source: "archive.org",
        message: (e as Error).message,
        data: { items: [], total: 0, page: 1 },
      },
      { status: 500 }
    );
  }
}
