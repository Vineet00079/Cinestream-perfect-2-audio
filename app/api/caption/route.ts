import { NextRequest, NextResponse } from "next/server";
import { getCaptions, MBCaption } from "@/lib/moviebox";
import {
  getMB01Captions,
  getMB01Downloads,
  normalizeLanCode,
} from "@/lib/moviebox01";
import { fetchOpenSubtitles } from "@/lib/subtitles";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const streamId = sp.get("streamId") || "";
    const subjectId = sp.get("subjectId") || "";
    const detailPath = sp.get("detailPath") || "";
    const title = sp.get("title") || "";
    const year = sp.get("year") || "";
    const subjectType = Number(sp.get("subjectType") ?? "1");
    const se = Number(sp.get("se") ?? "0");
    const ep = Number(sp.get("ep") ?? "0");
    const dubIdsParam = sp.get("dubIds") || "";

    if (!streamId && !subjectId && !title) {
      return NextResponse.json(
        { code: 400, message: "streamId+subjectId or title is required" },
        { status: 400 }
      );
    }

    const siblingDubs = dubIdsParam
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean)
      .map((entry) => {
        const [id, ...rest] = entry.split(":");
        return { id: id?.trim() || "", dp: rest.join(":").trim() };
      })
      .filter((d) => d.id && d.dp && d.id !== subjectId)
      .slice(0, 3);

    const [mbResult, mb01CapResult, mb01DlResult, osResult, ...siblingResults] =
      await Promise.allSettled([
        streamId && subjectId
          ? getCaptions(streamId, subjectId, detailPath)
          : Promise.resolve({ code: 0, data: { captions: [] as MBCaption[] } }),
        streamId && subjectId && detailPath
          ? getMB01Captions(streamId, subjectId, detailPath)
          : Promise.resolve({ code: 0, data: { captions: [] as MBCaption[] } }),
        subjectId && detailPath
          ? getMB01Downloads(subjectId, detailPath, se, ep)
          : Promise.resolve({
              code: 0,
              data: { downloads: [], captions: [] as MBCaption[] },
            }),
        title
          ? fetchOpenSubtitles({
              title,
              year: year || undefined,
              subjectType,
              se,
              ep,
            })
          : Promise.resolve([] as MBCaption[]),
        ...siblingDubs.map((d) => getMB01Downloads(d.id, d.dp, se, ep)),
      ]);

    const merged: MBCaption[] = [];
    const seenLan = new Set<string>();

    const pushCaption = (c: MBCaption, sourceLabel: MBCaption["source"]) => {
      if (!c?.url) return;
      const lanKey = normalizeLanCode(c.lan);
      if (lanKey && seenLan.has(lanKey)) return;
      merged.push({ ...c, lan: lanKey || c.lan, source: sourceLabel });
      if (lanKey) seenLan.add(lanKey);
    };

    if (mbResult.status === "fulfilled" && mbResult.value?.data?.captions) {
      for (const c of mbResult.value.data.captions) pushCaption(c, "moviebox");
    }
    if (
      mb01CapResult.status === "fulfilled" &&
      mb01CapResult.value?.data?.captions
    ) {
      for (const c of mb01CapResult.value.data.captions)
        pushCaption(c, "moviebox");
    }
    if (
      mb01DlResult.status === "fulfilled" &&
      mb01DlResult.value?.data?.captions
    ) {
      for (const c of mb01DlResult.value.data.captions)
        pushCaption(c, "moviebox");
    }
    for (const sRes of siblingResults) {
      if (
        sRes.status === "fulfilled" &&
        sRes.value &&
        "data" in sRes.value &&
        Array.isArray(sRes.value.data?.captions)
      ) {
        for (const c of sRes.value.data.captions) pushCaption(c, "moviebox");
      }
    }
    if (osResult.status === "fulfilled" && Array.isArray(osResult.value)) {
      for (const c of osResult.value) pushCaption(c, "opensubtitles");
    }

    return NextResponse.json({
      code: 0,
      message: "ok",
      count: merged.length,
      data: { captions: merged },
    });
  } catch (e) {
    return NextResponse.json(
      { code: 500, message: (e as Error).message },
      { status: 500 }
    );
  }
}
