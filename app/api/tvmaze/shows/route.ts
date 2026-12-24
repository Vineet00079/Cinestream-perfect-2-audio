import { NextRequest, NextResponse } from "next/server";
import {
  getTVMazePopularShows,
  getTVMazeSchedule,
  searchTVMazeShows,
} from "@/lib/sources";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * TVMaze TV show discovery, search & daily broadcast schedule.
 *
 * Query params:
 *   mode    - "popular" | "search" | "schedule" (default "popular")
 *   q       - keyword (when mode=search or provided)
 *   country - ISO 2-letter country code for schedule (default "US")
 *   page    - page number for popular shows (default 0)
 */
export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const q = sp.get("q")?.trim() || "";
    const mode = q ? "search" : sp.get("mode") || "popular";

    if (mode === "search") {
      const shows = await searchTVMazeShows(q);
      return NextResponse.json({
        code: 0,
        source: "tvmaze",
        mode: "search",
        count: shows.length,
        data: { shows },
      });
    }

    if (mode === "schedule") {
      const country = sp.get("country") || "US";
      const schedule = await getTVMazeSchedule(country);
      return NextResponse.json({
        code: 0,
        source: "tvmaze",
        mode: "schedule",
        country,
        count: schedule.length,
        data: { schedule },
      });
    }

    const page = Number(sp.get("page") || "0");
    const shows = await getTVMazePopularShows(Number.isFinite(page) ? page : 0);
    return NextResponse.json({
      code: 0,
      source: "tvmaze",
      mode: "popular",
      count: shows.length,
      data: { shows },
    });
  } catch (e) {
    return NextResponse.json(
      { code: 500, source: "tvmaze", message: (e as Error).message },
      { status: 500 }
    );
  }
}
