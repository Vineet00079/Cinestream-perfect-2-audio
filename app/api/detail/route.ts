import { NextRequest, NextResponse } from "next/server";
import { cached, getDetail } from "@/lib/moviebox";
import { getMB01DubsAndMeta, mergeDubs } from "@/lib/moviebox01";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const subjectId = req.nextUrl.searchParams.get("subjectId");
    const detailPathHint = req.nextUrl.searchParams.get("detailPath") || "";
    if (!subjectId) {
      return NextResponse.json(
        { code: 400, message: "subjectId is required" },
        { status: 400 }
      );
    }

    const key = `detail:v2:${subjectId}`;
    const data = await cached(key, async () => {
      const [detailRes, hintMb01] = await Promise.allSettled([
        getDetail(subjectId),
        detailPathHint
          ? getMB01DubsAndMeta(subjectId, detailPathHint)
          : Promise.resolve(null),
      ]);

      if (detailRes.status !== "fulfilled") {
        throw detailRes.reason;
      }

      const detail = detailRes.value;
      const subject = detail?.data?.subject;
      if (!subject) return detail;

      let mb01 = hintMb01.status === "fulfilled" ? hintMb01.value : null;
      const resolvedDp = subject.detailPath || detailPathHint;

      if (!mb01 && resolvedDp) {
        try {
          mb01 = await getMB01DubsAndMeta(subjectId, resolvedDp);
        } catch {
          mb01 = null;
        }
      }

      if (mb01) {
        subject.dubs = mergeDubs(subject.dubs || [], mb01.dubs);
        if (
          (!detail.data.resource?.seasons ||
            detail.data.resource.seasons.length === 0) &&
          mb01.seasons.length > 0
        ) {
          detail.data.resource = {
            ...detail.data.resource,
            seasons: mb01.seasons,
          };
        }
      }

      return detail;
    });

    return NextResponse.json(data);
  } catch (e) {
    return NextResponse.json(
      { code: 500, message: (e as Error).message },
      { status: 500 }
    );
  }
}
