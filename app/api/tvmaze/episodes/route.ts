import { NextRequest, NextResponse } from "next/server";
import { getTVMazeShowDetails } from "@/lib/sources";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Full TV show details, seasons, episodes & cast from TVMaze.
 *
 * Query params:
 *   id - numeric TVMaze show ID (e.g. 169 for Breaking Bad)
 */
export async function GET(req: NextRequest) {
  try {
    const idParam = req.nextUrl.searchParams.get("id");
    const id = Number(idParam);
    if (!idParam || !Number.isFinite(id) || id <= 0) {
      return NextResponse.json(
        { code: 400, message: "Valid numeric show id is required" },
        { status: 400 }
      );
    }

    const data = await getTVMazeShowDetails(id);
    if (!data) {
      return NextResponse.json(
        { code: 404, source: "tvmaze", message: "Show not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({ code: 0, source: "tvmaze", data });
  } catch (e) {
    return NextResponse.json(
      { code: 500, source: "tvmaze", message: (e as Error).message },
      { status: 500 }
    );
  }
}
