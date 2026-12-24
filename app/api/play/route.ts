import { NextRequest, NextResponse } from "next/server";
import { getDownloads, getPlayInfo, MBStream } from "@/lib/moviebox";
import { getMB01Downloads } from "@/lib/moviebox01";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const subjectId = sp.get("subjectId");
    const detailPath = sp.get("detailPath");
    const se = Number(sp.get("se") ?? "0");
    const ep = Number(sp.get("ep") ?? "0");
    if (!subjectId || !detailPath) {
      return NextResponse.json(
        { code: 400, message: "subjectId and detailPath are required" },
        { status: 400 }
      );
    }

    const [playRes, dlRes, mb01DlRes] = await Promise.allSettled([
      getPlayInfo(subjectId, detailPath, se, ep),
      getDownloads(subjectId, detailPath, se, ep),
      getMB01Downloads(subjectId, detailPath, se, ep),
    ]);

    const play =
      playRes.status === "fulfilled"
        ? playRes.value
        : {
            code: 0,
            data: {
              streams: [] as MBStream[],
              hls: [] as MBStream[],
              dash: [] as MBStream[],
              hasResource: false,
              limited: false,
            },
          };

    if (play.code === 0 && play.data) {
      const existing = play.data.streams || [];
      const merged: MBStream[] = [...existing];
      const existingUrls = new Set(existing.map((s) => s.url).filter(Boolean));
      const existingResWithUrl = new Set(
        existing
          .filter((s) => s.url && !s.vipLocked)
          .map((s) => String(s.resolutions || "").split(",")[0])
      );

      const allDownloads = [
        ...(dlRes.status === "fulfilled" ? dlRes.value?.data?.downloads || [] : []),
        ...(mb01DlRes.status === "fulfilled"
          ? mb01DlRes.value?.data?.downloads || []
          : []),
      ];

      for (const dl of allDownloads) {
        if (!dl.url || existingUrls.has(dl.url)) continue;
        const resStr = String(dl.resolution || "");
        const unlocked: MBStream = {
          format: dl.format || "MP4",
          id: `dl-${dl.id}`,
          url: dl.url,
          resolutions: resStr,
          size: dl.size,
          duration: dl.duration,
          codecName: dl.codecName,
          vipLocked: false,
        };
        if (!existingResWithUrl.has(resStr)) {
          const lockedIdx = merged.findIndex(
            (s) =>
              s.vipLocked &&
              !s.url &&
              String(s.resolutions || "").split(",")[0] === resStr
          );
          if (lockedIdx >= 0) {
            merged[lockedIdx] = unlocked;
          } else {
            merged.push(unlocked);
          }
          existingUrls.add(dl.url);
          existingResWithUrl.add(resStr);
        } else {
          merged.push(unlocked);
          existingUrls.add(dl.url);
        }
      }

      play.data.streams = merged;
      if (merged.length > 0) {
        play.data.hasResource = true;
      }
    }

    return NextResponse.json(play);
  } catch (e) {
    return NextResponse.json(
      { code: 500, message: (e as Error).message },
      { status: 500 }
    );
  }
}
