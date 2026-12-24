import { NextRequest, NextResponse } from "next/server";
import { getCinemetaMeta } from "@/lib/sources";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Full IMDb metadata, cast, director, awards & episodes via Cinemeta v3.
 *
 * Query params:
 *   type - "movie" | "series" (default "movie")
 *   id   - IMDb ID (e.g. "tt1375666")
 */
export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const type = sp.get("type") === "series" ? "series" : "movie";
    const id = sp.get("id")?.trim();
    if (!id) {
      return NextResponse.json(
        { code: 400, message: "id is required (e.g. tt1375666)" },
        { status: 400 }
      );
    }

    const meta = await getCinemetaMeta(type, id);
    if (!meta) {
      return NextResponse.json(
        { code: 404, source: "cinemeta", message: "Title not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({ code: 0, source: "cinemeta", data: meta });
  } catch (e) {
    return NextResponse.json(
      { code: 500, source: "cinemeta", message: (e as Error).message },
      { status: 500 }
    );
  }
}
