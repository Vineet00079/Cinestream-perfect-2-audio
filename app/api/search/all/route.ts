import { NextRequest, NextResponse } from "next/server";
import { searchSubjects } from "@/lib/moviebox";
import {
  fetchAniList,
  getCinemetaCatalog,
  getLiveTVChannels,
  searchArchiveMovies,
  searchTVMazeShows,
} from "@/lib/sources";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Federated multi-source search querying 6 live upstream APIs in parallel:
 *   MovieBox, Cinemeta v3 (movies + series), Internet Archive,
 *   TVMaze, AniList, and IPTV-Org Live TV.
 *
 * Query params:
 *   q     - search keyword (required)
 *   limit - max items per source (default 8, max 20)
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const q = sp.get("q")?.trim() || "";
  if (!q) {
    return NextResponse.json(
      { code: 400, message: "q parameter is required" },
      { status: 400 }
    );
  }
  const limit = Math.min(20, Math.max(1, Number(sp.get("limit") || "8")));

  const [mb, cmMovies, cmSeries, archive, tvmaze, anilist, livetv] =
    await Promise.allSettled([
      searchSubjects(q, 1, limit, 0),
      getCinemetaCatalog({ type: "movie", search: q }),
      getCinemetaCatalog({ type: "series", search: q }),
      searchArchiveMovies({ q, rows: limit }),
      searchTVMazeShows(q),
      fetchAniList({ mode: "search", q, perPage: limit }),
      getLiveTVChannels({ q, limit }),
    ]);

  const movieboxItems =
    mb.status === "fulfilled" ? (mb.value?.data?.items || []).slice(0, limit) : [];
  const cinemetaItems = [
    ...(cmMovies.status === "fulfilled" ? cmMovies.value.slice(0, Math.ceil(limit / 2)) : []),
    ...(cmSeries.status === "fulfilled" ? cmSeries.value.slice(0, Math.ceil(limit / 2)) : []),
  ];
  const archiveItems =
    archive.status === "fulfilled" ? archive.value.items.slice(0, limit) : [];
  const tvmazeItems =
    tvmaze.status === "fulfilled" ? tvmaze.value.slice(0, limit) : [];
  const animeItems =
    anilist.status === "fulfilled" ? anilist.value.items.slice(0, limit) : [];
  const liveTvItems =
    livetv.status === "fulfilled" ? livetv.value.channels.slice(0, limit) : [];

  const totalResults =
    movieboxItems.length +
    cinemetaItems.length +
    archiveItems.length +
    tvmazeItems.length +
    animeItems.length +
    liveTvItems.length;

  return NextResponse.json({
    code: 0,
    query: q,
    totalResults,
    sourcesStatus: {
      moviebox: mb.status === "fulfilled",
      cinemeta: cmMovies.status === "fulfilled" || cmSeries.status === "fulfilled",
      archive: archive.status === "fulfilled",
      tvmaze: tvmaze.status === "fulfilled",
      anilist: anilist.status === "fulfilled",
      iptv: livetv.status === "fulfilled",
    },
    data: {
      moviebox: movieboxItems,
      cinemeta: cinemetaItems,
      archive: archiveItems,
      tvmaze: tvmazeItems,
      anilist: animeItems,
      livetv: liveTvItems,
    },
  });
}
