import { NextResponse } from "next/server";
import { API_REGISTRY } from "@/lib/sources";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface ServiceStatus {
  ok: boolean;
  status: number;
  latencyMs: number;
  error?: string;
}

export async function GET() {
  const check = async (
    url: string,
    init?: RequestInit
  ): Promise<ServiceStatus> => {
    const start = Date.now();
    try {
      const res = await fetch(url, {
        method: "GET",
        ...init,
        signal: AbortSignal.timeout(5000),
        cache: "no-store",
      });
      return { ok: res.ok, status: res.status, latencyMs: Date.now() - start };
    } catch (e) {
      return {
        ok: false,
        status: 0,
        latencyMs: Date.now() - start,
        error: (e as Error).message,
      };
    }
  };

  const [moviebox, moviebox01, opensubtitles, cinemeta, archive, tvmaze, anilist, iptv] =
    await Promise.all([
      check("https://h5-api.aoneroom.com/wefeed-h5api-bff/subject/trending"),
      check("https://moviebox01.com/wefeed-h5api-bff/subject/trending"),
      check("https://opensubtitles-v3.strem.io/subtitles/movie/tt1375666.json"),
      check("https://v3-cinemeta.strem.io/catalog/movie/top.json"),
      check(
        "https://archive.org/advancedsearch.php?q=mediatype:movies&fl[]=identifier&rows=1&output=json"
      ),
      check("https://api.tvmaze.com/shows?page=0"),
      check("https://graphql.anilist.co", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: "{ Page(page:1,perPage:1){ media(type:ANIME){ id } } }",
        }),
      }),
      check("https://iptv-org.github.io/api/categories.json"),
    ]);

  const services = {
    moviebox,
    moviebox01,
    opensubtitles,
    cinemeta,
    archive,
    tvmaze,
    anilist,
    iptv,
    geminiTranslationConfigured: Boolean(process.env.GEMINI_API_KEY),
  };

  const healthyCount = [
    moviebox,
    moviebox01,
    opensubtitles,
    cinemeta,
    archive,
    tvmaze,
    anilist,
    iptv,
  ].filter((s) => s.ok).length;

  return NextResponse.json({
    ok: healthyCount > 0,
    totalEndpoints: API_REGISTRY.length,
    healthySources: healthyCount,
    totalSources: 8,
    services,
    timestamp: new Date().toISOString(),
  });
}
