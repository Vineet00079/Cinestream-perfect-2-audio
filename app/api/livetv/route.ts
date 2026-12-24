import { NextRequest, NextResponse } from "next/server";
import { getLiveTVChannels, LIVETV_CATEGORIES } from "@/lib/sources";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Free public, non-NSFW HTTPS live TV channels with direct .m3u8 streams
 * powered by IPTV-Org public API.
 *
 * Query params:
 *   category - "all" | "movies" | "series" | "entertainment" | "news" | ...
 *   country  - optional ISO country code (e.g. "US", "GB", "IN")
 *   q        - optional channel name search
 *   limit    - max channels to return (default 36, max 80)
 */
export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const category = sp.get("category") || "all";
    const country = sp.get("country") || undefined;
    const q = sp.get("q") || undefined;
    const limit = Number(sp.get("limit") || "36");

    const data = await getLiveTVChannels({
      category,
      country,
      q,
      limit: Number.isFinite(limit) ? limit : 36,
    });

    return NextResponse.json({
      code: 0,
      source: "iptv-org",
      categories: LIVETV_CATEGORIES,
      data,
    });
  } catch (e) {
    return NextResponse.json(
      {
        code: 500,
        source: "iptv-org",
        message: (e as Error).message,
        data: { channels: [], totalMatched: 0 },
      },
      { status: 500 }
    );
  }
}
