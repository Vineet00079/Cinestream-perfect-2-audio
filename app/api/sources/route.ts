import { NextResponse } from "next/server";
import { API_REGISTRY, ARCHIVE_COLLECTIONS, LIVETV_CATEGORIES } from "@/lib/sources";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Lists all 28 active CineStream API endpoints and all 7 upstream sources.
 */
export async function GET() {
  const sources = [
    {
      id: "moviebox",
      name: "MovieBox",
      type: "Movies & TV Streaming",
      playable: true,
      requiresKey: false,
      endpoints: 9,
      description: "Primary HD movie and series catalog with MP4 & 1080p DASH streams.",
    },
    {
      id: "moviebox01",
      name: "MovieBox01.com",
      type: "Parallel Mirror (All Dubs & Subs)",
      playable: true,
      requiresKey: false,
      endpoints: 3,
      description: "Parallel MovieBox mirror supplying complete audio dub lists (English, Hindi, Tamil, Telugu, Spanish, etc.), subbed editions, MP4 mirrors & embedded subtitles.",
    },
    {
      id: "cinemeta",
      name: "Cinemeta v3",
      type: "IMDb Catalog & Metadata",
      playable: false,
      requiresKey: false,
      endpoints: 2,
      description: "Top/new movie and series catalogs, search, cast, awards & episode lists.",
    },
    {
      id: "archive",
      name: "Internet Archive",
      type: "Public-Domain Movies",
      playable: true,
      requiresKey: false,
      endpoints: 2,
      description: "Safe public-domain feature films, comedy, sci-fi & cartoons with direct MP4 streams.",
    },
    {
      id: "tvmaze",
      name: "TVMaze",
      type: "TV Guide & Schedule",
      playable: false,
      requiresKey: false,
      endpoints: 2,
      description: "TV show search, popular shows, live daily broadcast schedule & full episode guide.",
    },
    {
      id: "anilist",
      name: "AniList GraphQL",
      type: "Anime Movies & Series",
      playable: false,
      requiresKey: false,
      endpoints: 1,
      description: "Trending, popular, top-rated and airing anime with trailers & metadata.",
    },
    {
      id: "iptv",
      name: "IPTV-Org Live TV",
      type: "Public Live TV (HLS)",
      playable: true,
      requiresKey: false,
      endpoints: 1,
      description: "Free legal, non-NSFW HTTPS live TV channels with direct .m3u8 streams.",
    },
    {
      id: "opensubtitles",
      name: "OpenSubtitles v3",
      type: "Subtitles & Captions",
      playable: false,
      requiresKey: false,
      endpoints: 2,
      description: "Multi-language subtitles merged with MovieBox captions + Gemini translation.",
    },
  ];

  return NextResponse.json({
    code: 0,
    totalEndpoints: API_REGISTRY.length,
    totalSources: sources.length,
    sources,
    archiveCollections: ARCHIVE_COLLECTIONS,
    liveTvCategories: LIVETV_CATEGORIES,
    endpoints: API_REGISTRY,
    timestamp: new Date().toISOString(),
  });
}
