import { NextRequest, NextResponse } from "next/server";
import { getArchivePlayData } from "@/lib/sources";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Resolves direct playable MP4/WebM streams for an Internet Archive movie.
 *
 * Query params:
 *   id - Internet Archive identifier (e.g. "his_girl_friday")
 */
export async function GET(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get("id")?.trim();
    if (!id) {
      return NextResponse.json(
        { code: 400, message: "id is required" },
        { status: 400 }
      );
    }

    const data = await getArchivePlayData(id);
    if (!data) {
      return NextResponse.json(
        { code: 404, source: "archive.org", message: "Movie unavailable or removed" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      code: 0,
      source: "archive.org",
      data,
    });
  } catch (e) {
    return NextResponse.json(
      { code: 500, source: "archive.org", message: (e as Error).message },
      { status: 500 }
    );
  }
}
