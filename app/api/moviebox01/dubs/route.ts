import { NextRequest, NextResponse } from "next/server";
import { getMB01DubsAndMeta } from "@/lib/moviebox01";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const subjectId = sp.get("subjectId")?.trim();
    const detailPath = sp.get("detailPath")?.trim();
    if (!subjectId || !detailPath) {
      return NextResponse.json(
        { code: 400, message: "subjectId and detailPath are required" },
        { status: 400 }
      );
    }
    const data = await getMB01DubsAndMeta(subjectId, detailPath);
    const audioDubs = data.dubs.filter((d) => d.type === 0);
    const subVersions = data.dubs.filter((d) => d.type !== 0);
    return NextResponse.json({
      code: 0,
      source: "moviebox01.com",
      audioDubCount: audioDubs.length,
      subVersionCount: subVersions.length,
      data: {
        dubs: data.dubs,
        audioDubs,
        subVersions,
        seasons: data.seasons,
        sourceUrl: data.sourceUrl,
      },
    });
  } catch (e) {
    return NextResponse.json(
      { code: 500, source: "moviebox01.com", message: (e as Error).message },
      { status: 500 }
    );
  }
}
