/**
 * CineStream — Multi-Source Streaming & Metadata Clients
 *
 * Extends CineStream beyond the original MovieBox + OpenSubtitles APIs with
 * 5 additional live, key-free public sources:
 *   1. Cinemeta v3 (Stremio)   — IMDb movie & series catalogs, search, meta & episodes
 *   2. Internet Archive        — Safe public-domain films with direct playable MP4 streams
 *   3. TVMaze                  — TV show catalog, search, live schedule & episode guide
 *   4. AniList GraphQL         — Anime movies & series (trending, popular, top, airing)
 *   5. IPTV-Org                — Free public, non-NSFW HTTPS live TV HLS (.m3u8) streams
 */

const UA = "CineStream/2.0 (+https://cinestream.app)";

interface CacheEntry<T> {
  at: number;
  data: T;
}

const memCache = new Map<string, CacheEntry<unknown>>();

export async function sourceCached<T>(
  key: string,
  ttlMs: number,
  fn: () => Promise<T>
): Promise<T> {
  const hit = memCache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) {
    return hit.data as T;
  }
  const data = await fn();
  memCache.set(key, { at: Date.now(), data });
  return data;
}

async function fetchJson<T>(
  url: string,
  init?: RequestInit,
  timeoutMs = 10000
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      "User-Agent": UA,
      Accept: "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    throw new Error(`Upstream HTTP ${res.status} for ${url}`);
  }
  return (await res.json()) as T;
}

// ============================================================================
// 1. Cinemeta v3 (Movies & Series IMDb catalog + meta)
// ============================================================================

const CINEMETA_BASE = "https://v3-cinemeta.strem.io";

export interface CinemetaCatalogItem {
  id: string;
  imdb_id?: string;
  type: "movie" | "series";
  name: string;
  poster?: string;
  background?: string;
  releaseInfo?: string;
  imdbRating?: string;
  genres?: string[];
  description?: string;
  runtime?: string;
  cast?: string[];
}

export interface CinemetaMeta extends CinemetaCatalogItem {
  awards?: string;
  country?: string;
  director?: string[];
  writer?: string[];
  trailers?: { source: string; type: string }[];
  videos?: {
    id: string;
    title?: string;
    season?: number;
    episode?: number;
    released?: string;
    thumbnail?: string;
    overview?: string;
  }[];
}

export async function getCinemetaCatalog(params: {
  type: "movie" | "series";
  catalog?: "top" | "year" | "imdbRating";
  genre?: string;
  search?: string;
  skip?: number;
}): Promise<CinemetaCatalogItem[]> {
  const catalog = params.catalog || "top";
  const extras: string[] = [];
  if (params.search?.trim()) {
    extras.push(`search=${encodeURIComponent(params.search.trim())}`);
  } else if (params.genre?.trim()) {
    extras.push(`genre=${encodeURIComponent(params.genre.trim())}`);
  }
  if (params.skip && params.skip > 0) {
    extras.push(`skip=${params.skip}`);
  }
  const extraPath = extras.length > 0 ? `/${extras.join("&")}` : "";
  const url = `${CINEMETA_BASE}/catalog/${params.type}/${catalog}${extraPath}.json`;
  const key = `cinemeta:cat:${url}`;

  return sourceCached(key, 5 * 60_000, async () => {
    const json = await fetchJson<{ metas?: CinemetaCatalogItem[] }>(url);
    return (json.metas || []).filter((m) => Boolean(m.name && m.id));
  });
}

export async function getCinemetaMeta(
  type: "movie" | "series",
  id: string
): Promise<CinemetaMeta | null> {
  const cleanId = id.trim();
  if (!cleanId) return null;
  const url = `${CINEMETA_BASE}/meta/${type}/${encodeURIComponent(cleanId)}.json`;
  return sourceCached(`cinemeta:meta:${url}`, 10 * 60_000, async () => {
    const json = await fetchJson<{ meta?: CinemetaMeta }>(url);
    return json.meta ?? null;
  });
}

// ============================================================================
// 2. Internet Archive (Public-Domain Movies with direct playable MP4 streams)
// ============================================================================

export interface ArchiveMovieItem {
  id: string;
  title: string;
  year?: string;
  description?: string;
  downloads: number;
  collection: string[];
  poster: string;
  pageUrl: string;
}

export interface ArchiveStreamFile {
  name: string;
  format: string;
  url: string;
  sizeBytes: number;
  durationSec?: number;
  width?: number;
  height?: number;
  qualityLabel: string;
}

export interface ArchivePlayData {
  id: string;
  title: string;
  description?: string;
  year?: string;
  creator?: string;
  poster: string;
  pageUrl: string;
  streams: ArchiveStreamFile[];
}

export const ARCHIVE_COLLECTIONS = [
  { id: "all", label: "All Classics" },
  { id: "feature_films", label: "Feature Films" },
  { id: "Comedy_Films", label: "Comedy" },
  { id: "SciFi_Horror", label: "Sci-Fi & Horror" },
  { id: "Film_Noir", label: "Film Noir" },
  { id: "classic_cartoons", label: "Cartoons" },
  { id: "documentary", label: "Documentaries" },
] as const;

const SAFE_ARCHIVE_EXCLUSIONS =
  "-subject:(sex OR erotica OR adult OR exploitation OR porn OR nudity OR stag OR xxx OR nsfw) -title:(sex OR nude OR nudist OR erotic OR strip OR playboy OR porn OR x-rated)";

export async function searchArchiveMovies(params: {
  q?: string;
  collection?: string;
  sort?: "downloads" | "date" | "title";
  page?: number;
  rows?: number;
}): Promise<{ items: ArchiveMovieItem[]; total: number; page: number }> {
  const page = Math.max(1, params.page || 1);
  const rows = Math.min(40, Math.max(1, params.rows || 24));
  const collectionFilter =
    params.collection && params.collection !== "all"
      ? `collection:${params.collection.replace(/[^a-zA-Z0-9_-]/g, "")}`
      : "collection:(feature_films OR classic_cartoons OR SciFi_Horror OR Film_Noir OR Comedy_Films)";

  const queryParts = [
    "mediatype:movies",
    collectionFilter,
    "format:MPEG4",
    SAFE_ARCHIVE_EXCLUSIONS,
  ];
  if (params.q?.trim()) {
    const safeQ = params.q.trim().replace(/[()":]/g, " ").trim();
    if (safeQ) {
      queryParts.push(`(title:(${safeQ}) OR description:(${safeQ}))`);
    }
  }

  const sortField =
    params.sort === "date"
      ? "publicdate desc"
      : params.sort === "title"
        ? "titleSorter asc"
        : "downloads desc";

  const qs = new URLSearchParams({
    q: queryParts.join(" AND "),
    sort: sortField,
    rows: String(rows),
    page: String(page),
    output: "json",
  });
  ["identifier", "title", "year", "description", "downloads", "collection"].forEach(
    (f) => qs.append("fl[]", f)
  );

  const url = `https://archive.org/advancedsearch.php?${qs.toString()}`;
  return sourceCached(`archive:search:${url}`, 5 * 60_000, async () => {
    const json = await fetchJson<{
      response?: {
        numFound?: number;
        docs?: Array<{
          identifier: string;
          title?: string | string[];
          year?: string | number;
          description?: string | string[];
          downloads?: number;
          collection?: string | string[];
        }>;
      };
    }>(url, undefined, 12000);

    const docs = json.response?.docs || [];
    const items: ArchiveMovieItem[] = docs
      .filter((d) => Boolean(d.identifier))
      .map((d) => {
        const titleRaw = Array.isArray(d.title) ? d.title[0] : d.title;
        const descRaw = Array.isArray(d.description)
          ? d.description.join(" ")
          : d.description;
        const coll = Array.isArray(d.collection)
          ? d.collection
          : d.collection
            ? [d.collection]
            : [];
        return {
          id: d.identifier,
          title: titleRaw || d.identifier,
          year: d.year ? String(d.year) : undefined,
          description: descRaw ? descRaw.replace(/<[^>]*>/g, "").slice(0, 280) : undefined,
          downloads: d.downloads || 0,
          collection: coll.slice(0, 4),
          poster: `https://archive.org/services/img/${encodeURIComponent(d.identifier)}`,
          pageUrl: `https://archive.org/details/${encodeURIComponent(d.identifier)}`,
        };
      });

    return {
      items,
      total: json.response?.numFound || items.length,
      page,
    };
  });
}

export async function getArchivePlayData(
  id: string
): Promise<ArchivePlayData | null> {
  const cleanId = id.trim();
  if (!cleanId || !/^[a-zA-Z0-9._-]+$/.test(cleanId)) return null;
  const url = `https://archive.org/metadata/${encodeURIComponent(cleanId)}`;

  return sourceCached(`archive:play:${cleanId}`, 10 * 60_000, async () => {
    const json = await fetchJson<{
      is_dark?: boolean;
      metadata?: {
        title?: string | string[];
        description?: string | string[];
        year?: string | number;
        creator?: string | string[];
      };
      files?: Array<{
        name: string;
        format?: string;
        size?: string;
        length?: string;
        width?: string;
        height?: string;
      }>;
    }>(url, undefined, 12000);

    if (json.is_dark) return null;
    const files = json.files || [];
    const streams: ArchiveStreamFile[] = files
      .filter((f) => {
        const lower = (f.name || "").toLowerCase();
        return lower.endsWith(".mp4") || lower.endsWith(".webm");
      })
      .map((f) => {
        const height = f.height ? Number(f.height) : undefined;
        const width = f.width ? Number(f.width) : undefined;
        const isSmall = f.name.toLowerCase().includes("512kb");
        const qualityLabel = height
          ? `${height}p`
          : isSmall
            ? "SD (512kb)"
            : f.name.toLowerCase().endsWith(".webm")
              ? "WebM"
              : "MP4 HD";
        return {
          name: f.name,
          format: f.format || (f.name.toLowerCase().endsWith(".webm") ? "WebM" : "MPEG4"),
          url: `https://archive.org/download/${encodeURIComponent(cleanId)}/${f.name
            .split("/")
            .map(encodeURIComponent)
            .join("/")}`,
          sizeBytes: Number(f.size || 0),
          durationSec: f.length ? Number(f.length) : undefined,
          width,
          height,
          qualityLabel,
        };
      })
      .sort((a, b) => (b.height || 0) - (a.height || 0) || b.sizeBytes - a.sizeBytes)
      .slice(0, 6);

    const meta = json.metadata || {};
    const titleRaw = Array.isArray(meta.title) ? meta.title[0] : meta.title;
    const descRaw = Array.isArray(meta.description)
      ? meta.description.join(" ")
      : meta.description;
    const creatorRaw = Array.isArray(meta.creator)
      ? meta.creator.join(", ")
      : meta.creator;

    return {
      id: cleanId,
      title: titleRaw || cleanId,
      description: descRaw ? descRaw.replace(/<[^>]*>/g, "").slice(0, 500) : undefined,
      year: meta.year ? String(meta.year) : undefined,
      creator: creatorRaw,
      poster: `https://archive.org/services/img/${encodeURIComponent(cleanId)}`,
      pageUrl: `https://archive.org/details/${encodeURIComponent(cleanId)}`,
      streams,
    };
  });
}

// ============================================================================
// 3. TVMaze (TV Show Catalog, Search, Live Schedule & Episode Guide)
// ============================================================================

export interface TVMazeShow {
  id: number;
  name: string;
  type?: string;
  language?: string;
  genres: string[];
  status?: string;
  premiered?: string;
  rating?: number | null;
  network?: string;
  image?: string;
  summary?: string;
  officialSite?: string | null;
  runtime?: number | null;
  imdbId?: string | null;
}

export interface TVMazeEpisode {
  id: number;
  name: string;
  season: number;
  number: number;
  airdate?: string;
  airtime?: string;
  runtime?: number | null;
  image?: string;
  summary?: string;
  showName?: string;
  showId?: number;
  showImage?: string;
  network?: string;
}

function stripHtml(html?: string | null): string | undefined {
  if (!html) return undefined;
  return html.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
}

interface RawTVMazeShow {
  id: number;
  name: string;
  type?: string;
  language?: string;
  genres?: string[];
  status?: string;
  premiered?: string;
  runtime?: number | null;
  averageRuntime?: number | null;
  officialSite?: string | null;
  rating?: { average?: number | null };
  network?: { name?: string } | null;
  webChannel?: { name?: string } | null;
  image?: { medium?: string; original?: string } | null;
  summary?: string | null;
  externals?: { imdb?: string | null };
}

function mapTVMazeShow(raw: RawTVMazeShow): TVMazeShow {
  return {
    id: raw.id,
    name: raw.name,
    type: raw.type,
    language: raw.language,
    genres: raw.genres || [],
    status: raw.status,
    premiered: raw.premiered,
    rating: raw.rating?.average ?? null,
    network: raw.network?.name || raw.webChannel?.name || undefined,
    image: raw.image?.original || raw.image?.medium || undefined,
    summary: stripHtml(raw.summary),
    officialSite: raw.officialSite,
    runtime: raw.runtime ?? raw.averageRuntime ?? null,
    imdbId: raw.externals?.imdb ?? null,
  };
}

export async function searchTVMazeShows(q: string): Promise<TVMazeShow[]> {
  const url = `https://api.tvmaze.com/search/shows?q=${encodeURIComponent(q)}`;
  return sourceCached(`tvmaze:search:${q.toLowerCase()}`, 5 * 60_000, async () => {
    const json = await fetchJson<Array<{ score: number; show: RawTVMazeShow }>>(url);
    return (json || []).map((entry) => mapTVMazeShow(entry.show));
  });
}

export async function getTVMazePopularShows(page = 0): Promise<TVMazeShow[]> {
  const safePage = Math.max(0, Math.min(50, page));
  const url = `https://api.tvmaze.com/shows?page=${safePage}`;
  return sourceCached(`tvmaze:popular:${safePage}`, 10 * 60_000, async () => {
    const json = await fetchJson<RawTVMazeShow[]>(url);
    return (json || [])
      .filter((s) => Boolean(s.image?.medium))
      .sort((a, b) => (b.rating?.average || 0) - (a.rating?.average || 0))
      .slice(0, 36)
      .map(mapTVMazeShow);
  });
}

export async function getTVMazeSchedule(
  country = "US"
): Promise<TVMazeEpisode[]> {
  const safeCountry = country.replace(/[^A-Z]/gi, "").toUpperCase().slice(0, 2) || "US";
  const url = `https://api.tvmaze.com/schedule?country=${safeCountry}`;
  return sourceCached(`tvmaze:sched:${safeCountry}`, 10 * 60_000, async () => {
    const json = await fetchJson<
      Array<{
        id: number;
        name: string;
        season: number;
        number: number;
        airdate?: string;
        airtime?: string;
        runtime?: number | null;
        image?: { medium?: string; original?: string } | null;
        summary?: string | null;
        show?: RawTVMazeShow;
      }>
    >(url);
    return (json || []).slice(0, 40).map((ep) => ({
      id: ep.id,
      name: ep.name,
      season: ep.season,
      number: ep.number,
      airdate: ep.airdate,
      airtime: ep.airtime,
      runtime: ep.runtime,
      image: ep.image?.medium || ep.show?.image?.medium || undefined,
      summary: stripHtml(ep.summary || ep.show?.summary),
      showName: ep.show?.name,
      showId: ep.show?.id,
      showImage: ep.show?.image?.medium,
      network: ep.show?.network?.name || ep.show?.webChannel?.name,
    }));
  });
}

export async function getTVMazeShowDetails(id: number): Promise<{
  show: TVMazeShow;
  episodes: TVMazeEpisode[];
  cast: Array<{ name: string; character: string; image?: string }>;
} | null> {
  if (!Number.isFinite(id) || id <= 0) return null;
  const url = `https://api.tvmaze.com/shows/${id}?embed[]=episodes&embed[]=cast`;
  return sourceCached(`tvmaze:detail:${id}`, 10 * 60_000, async () => {
    const json = await fetchJson<
      RawTVMazeShow & {
        _embedded?: {
          episodes?: Array<{
            id: number;
            name: string;
            season: number;
            number: number;
            airdate?: string;
            airtime?: string;
            runtime?: number | null;
            image?: { medium?: string } | null;
            summary?: string | null;
          }>;
          cast?: Array<{
            person?: { name?: string; image?: { medium?: string } | null };
            character?: { name?: string };
          }>;
        };
      }
    >(url);

    return {
      show: mapTVMazeShow(json),
      episodes: (json._embedded?.episodes || []).map((ep) => ({
        id: ep.id,
        name: ep.name,
        season: ep.season,
        number: ep.number,
        airdate: ep.airdate,
        airtime: ep.airtime,
        runtime: ep.runtime,
        image: ep.image?.medium,
        summary: stripHtml(ep.summary),
      })),
      cast: (json._embedded?.cast || []).slice(0, 12).map((c) => ({
        name: c.person?.name || "Unknown",
        character: c.character?.name || "",
        image: c.person?.image?.medium,
      })),
    };
  });
}

// ============================================================================
// 4. AniList GraphQL (Anime Movies & TV Series)
// ============================================================================

export interface AniListMedia {
  id: number;
  title: string;
  nativeTitle?: string;
  format?: string;
  status?: string;
  episodes?: number | null;
  duration?: number | null;
  score?: number | null;
  year?: number | null;
  genres: string[];
  description?: string;
  cover?: string;
  banner?: string;
  trailer?: { id: string; site: string } | null;
  siteUrl?: string;
}

export async function fetchAniList(params: {
  mode?: "trending" | "popular" | "top" | "airing" | "search";
  q?: string;
  genre?: string;
  format?: string;
  page?: number;
  perPage?: number;
}): Promise<{ items: AniListMedia[]; hasNextPage: boolean }> {
  const mode = params.q?.trim() ? "search" : params.mode || "trending";
  const page = Math.max(1, params.page || 1);
  const perPage = Math.min(30, Math.max(1, params.perPage || 20));

  const sortMap: Record<string, string> = {
    trending: "TRENDING_DESC",
    popular: "POPULARITY_DESC",
    top: "SCORE_DESC",
    airing: "TRENDING_DESC",
    search: "SEARCH_MATCH",
  };
  const sort = sortMap[mode] || "TRENDING_DESC";

  const variables: Record<string, unknown> = { page, perPage, isAdult: false };
  const filters: string[] = ["type: ANIME", "isAdult: $isAdult", `sort: ${sort}`];
  const varDefs: string[] = ["$page: Int", "$perPage: Int", "$isAdult: Boolean"];

  if (mode === "airing") {
    filters.push("status: RELEASING");
  }
  if (params.q?.trim()) {
    varDefs.push("$search: String");
    filters.push("search: $search");
    variables.search = params.q.trim();
  }
  if (params.genre?.trim()) {
    varDefs.push("$genre: String");
    filters.push("genre: $genre");
    variables.genre = params.genre.trim();
  }
  if (params.format && ["TV", "MOVIE", "OVA", "ONA", "SPECIAL"].includes(params.format)) {
    filters.push(`format: ${params.format}`);
  }

  const query = `
    query (${varDefs.join(", ")}) {
      Page(page: $page, perPage: $perPage) {
        pageInfo { hasNextPage }
        media(${filters.join(", ")}) {
          id
          title { english romaji native }
          format
          status
          episodes
          duration
          averageScore
          seasonYear
          genres
          description(asHtml: false)
          coverImage { extraLarge large }
          bannerImage
          trailer { id site }
          siteUrl
        }
      }
    }
  `;

  const cacheKey = `anilist:${JSON.stringify({ mode, q: params.q, genre: params.genre, format: params.format, page, perPage })}`;
  return sourceCached(cacheKey, 5 * 60_000, async () => {
    const json = await fetchJson<{
      data?: {
        Page?: {
          pageInfo?: { hasNextPage?: boolean };
          media?: Array<{
            id: number;
            title?: { english?: string; romaji?: string; native?: string };
            format?: string;
            status?: string;
            episodes?: number | null;
            duration?: number | null;
            averageScore?: number | null;
            seasonYear?: number | null;
            genres?: string[];
            description?: string | null;
            coverImage?: { extraLarge?: string; large?: string };
            bannerImage?: string | null;
            trailer?: { id: string; site: string } | null;
            siteUrl?: string;
          }>;
        };
      };
    }>("https://graphql.anilist.co", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables }),
    });

    const media = json.data?.Page?.media || [];
    return {
      hasNextPage: Boolean(json.data?.Page?.pageInfo?.hasNextPage),
      items: media.map((m) => ({
        id: m.id,
        title: m.title?.english || m.title?.romaji || "Untitled",
        nativeTitle: m.title?.native,
        format: m.format,
        status: m.status,
        episodes: m.episodes,
        duration: m.duration,
        score: m.averageScore,
        year: m.seasonYear,
        genres: m.genres || [],
        description: stripHtml(m.description)?.slice(0, 320),
        cover: m.coverImage?.extraLarge || m.coverImage?.large,
        banner: m.bannerImage || undefined,
        trailer: m.trailer,
        siteUrl: m.siteUrl,
      })),
    };
  });
}

// ============================================================================
// 5. IPTV-Org (Public Legal Live TV Channels & HTTPS HLS Streams)
// ============================================================================

export interface LiveTVChannel {
  id: string;
  name: string;
  country: string;
  categories: string[];
  logo?: string;
  url: string;
  quality?: string | null;
  website?: string | null;
}

export const LIVETV_CATEGORIES = [
  "all",
  "movies",
  "series",
  "entertainment",
  "news",
  "documentary",
  "animation",
  "music",
  "sports",
  "kids",
  "science",
  "comedy",
] as const;

async function loadLiveTVIndex(): Promise<LiveTVChannel[]> {
  return sourceCached("iptv:index", 30 * 60_000, async () => {
    const [channels, streams] = await Promise.all([
      fetchJson<
        Array<{
          id: string;
          name: string;
          country?: string;
          categories?: string[];
          is_nsfw?: boolean;
          closed?: string | null;
          website?: string | null;
          logo?: string | null;
        }>
      >("https://iptv-org.github.io/api/channels.json", undefined, 15000),
      fetchJson<
        Array<{
          channel?: string | null;
          url?: string;
          quality?: string | null;
          labels?: string[];
        }>
      >("https://iptv-org.github.io/api/streams.json", undefined, 15000),
    ]);

    const streamByChannel = new Map<string, { url: string; quality?: string | null }>();
    for (const s of streams) {
      if (!s.channel || !s.url) continue;
      if (!s.url.startsWith("https://")) continue;
      if (!s.url.includes(".m3u8")) continue;
      if (!streamByChannel.has(s.channel)) {
        streamByChannel.set(s.channel, { url: s.url, quality: s.quality ?? null });
      }
    }

    const result: LiveTVChannel[] = [];
    for (const ch of channels) {
      if (ch.is_nsfw || ch.closed) continue;
      const st = streamByChannel.get(ch.id);
      if (!st) continue;
      const cats = (ch.categories || []).map((c) => c.toLowerCase());
      if (cats.includes("xxx") || cats.includes("adult")) continue;
      result.push({
        id: ch.id,
        name: ch.name,
        country: ch.country || "INT",
        categories: cats.length ? cats : ["general"],
        logo: ch.logo || undefined,
        url: st.url,
        quality: st.quality,
        website: ch.website,
      });
    }
    return result;
  });
}

export async function getLiveTVChannels(params: {
  category?: string;
  country?: string;
  q?: string;
  limit?: number;
}): Promise<{ channels: LiveTVChannel[]; totalMatched: number }> {
  const all = await loadLiveTVIndex();
  const cat = params.category?.toLowerCase().trim();
  const country = params.country?.toUpperCase().trim();
  const q = params.q?.toLowerCase().trim();
  const limit = Math.min(80, Math.max(1, params.limit || 36));

  const filtered = all.filter((ch) => {
    if (cat && cat !== "all" && !ch.categories.includes(cat)) return false;
    if (country && country !== "ALL" && ch.country.toUpperCase() !== country) return false;
    if (q && !ch.name.toLowerCase().includes(q) && !ch.categories.some((c) => c.includes(q))) {
      return false;
    }
    return true;
  });

  // Prefer channels with HD quality labels first
  const sorted = [...filtered].sort((a, b) => {
    const score = (c: LiveTVChannel) =>
      (c.quality?.includes("1080") ? 3 : c.quality?.includes("720") ? 2 : 0) +
      (c.logo ? 1 : 0);
    return score(b) - score(a);
  });

  return {
    totalMatched: sorted.length,
    channels: sorted.slice(0, limit),
  };
}

// ============================================================================
// API Registry (all 28 live routes across 7 upstream sources)
// ============================================================================

export interface ApiEndpointInfo {
  method: "GET" | "POST" | "DELETE";
  path: string;
  source: string;
  category: "Streaming" | "Catalog" | "Search" | "Subtitles" | "Live TV" | "Party" | "System";
  description: string;
  sampleUrl?: string;
}

export const API_REGISTRY: ApiEndpointInfo[] = [
  // Original 18 endpoints
  { method: "GET", path: "/api", source: "System", category: "System", description: "API root status response", sampleUrl: "/api" },
  { method: "GET", path: "/api/health", source: "System", category: "System", description: "Live health check across all 7 upstream services", sampleUrl: "/api/health" },
  { method: "GET", path: "/api/home", source: "MovieBox", category: "Catalog", description: "Curated home banners and rails", sampleUrl: "/api/home" },
  { method: "GET", path: "/api/trending", source: "MovieBox", category: "Catalog", description: "Trending movies & series", sampleUrl: "/api/trending" },
  { method: "POST", path: "/api/search", source: "MovieBox", category: "Search", description: "Keyword search across MovieBox titles" },
  { method: "GET", path: "/api/detail", source: "MovieBox", category: "Catalog", description: "Title detail, cast, seasons & dubs" },
  { method: "POST", path: "/api/filter", source: "MovieBox", category: "Catalog", description: "Filter by genre, type, sort & year" },
  { method: "GET", path: "/api/recommendations", source: "MovieBox", category: "Catalog", description: "Related title recommendations" },
  { method: "GET", path: "/api/play", source: "MovieBox", category: "Streaming", description: "Merged MP4/DASH stream & download resolver" },
  { method: "GET", path: "/api/stream", source: "Proxy", category: "Streaming", description: "HTTP Range streaming proxy for MovieBox & Archive.org" },
  { method: "GET", path: "/api/download", source: "MovieBox", category: "Streaming", description: "Direct MP4 download mirror list" },
  { method: "GET", path: "/api/dash-manifest", source: "MovieBox", category: "Streaming", description: "DASH MPD proxy with on-the-fly URL rewriting" },
  { method: "GET", path: "/api/dash-segment", source: "MovieBox", category: "Streaming", description: "Authenticated DASH init/media segment proxy" },
  { method: "GET", path: "/api/caption", source: "MovieBox + OpenSubtitles", category: "Subtitles", description: "Merged subtitle tracks from MovieBox & OpenSubtitles" },
  { method: "GET", path: "/api/subtitle", source: "Proxy", category: "Subtitles", description: "SRT-to-WebVTT proxy with CORS headers" },
  { method: "GET", path: "/api/subtitles/search", source: "OpenSubtitles v3", category: "Subtitles", description: "IMDb + OpenSubtitles v3 track search", sampleUrl: "/api/subtitles/search?title=Inception&subjectType=1" },
  { method: "POST", path: "/api/translate-subtitle", source: "Gemini", category: "Subtitles", description: "AI-powered WebVTT subtitle translation" },
  { method: "GET", path: "/api/party", source: "Watch Party", category: "Party", description: "Synchronized watch-party room state & chat" },
  // New 10 multi-source endpoints (total = 28)
  { method: "GET", path: "/api/sources", source: "System", category: "System", description: "Registry of all 28 API routes & 7 upstream sources", sampleUrl: "/api/sources" },
  { method: "GET", path: "/api/cinemeta/catalog", source: "Cinemeta v3", category: "Catalog", description: "IMDb top movies & series catalog by genre or search", sampleUrl: "/api/cinemeta/catalog?type=movie&catalog=top" },
  { method: "GET", path: "/api/cinemeta/meta", source: "Cinemeta v3", category: "Catalog", description: "Full IMDb metadata, cast, director, awards & episodes", sampleUrl: "/api/cinemeta/meta?type=movie&id=tt1375666" },
  { method: "GET", path: "/api/archive/movies", source: "Internet Archive", category: "Streaming", description: "Safe public-domain feature films, sci-fi & cartoons", sampleUrl: "/api/archive/movies?collection=feature_films&rows=12" },
  { method: "GET", path: "/api/archive/play", source: "Internet Archive", category: "Streaming", description: "Direct playable MP4/WebM stream resolver for Archive films", sampleUrl: "/api/archive/play?id=his_girl_friday" },
  { method: "GET", path: "/api/tvmaze/shows", source: "TVMaze", category: "Catalog", description: "TV show search, popular shows & today's air schedule", sampleUrl: "/api/tvmaze/shows?mode=popular" },
  { method: "GET", path: "/api/tvmaze/episodes", source: "TVMaze", category: "Catalog", description: "Full show details, seasons, episodes & cast", sampleUrl: "/api/tvmaze/episodes?id=169" },
  { method: "GET", path: "/api/anime", source: "AniList", category: "Catalog", description: "Trending, popular, top-rated & airing anime catalog", sampleUrl: "/api/anime?mode=trending&perPage=12" },
  { method: "GET", path: "/api/livetv", source: "IPTV-Org", category: "Live TV", description: "Free public HTTPS live TV channels with .m3u8 streams", sampleUrl: "/api/livetv?category=movies&limit=12" },
  { method: "GET", path: "/api/search/all", source: "Federated (6 sources)", category: "Search", description: "Parallel search across MovieBox, Cinemeta, Archive, TVMaze, AniList & IPTV-Org", sampleUrl: "/api/search/all?q=matrix" },
  { method: "GET", path: "/api/moviebox01/dubs", source: "MovieBox01.com", category: "Catalog", description: "All audio dubs, subbed versions & seasons from moviebox01.com SSR", sampleUrl: "/api/moviebox01/dubs?subjectId=3089349649006742360&detailPath=squid-game-4CyZm1LfdG3" },
  { method: "GET", path: "/api/moviebox01/home", source: "MovieBox01.com", category: "Catalog", description: "Parallel home feed from moviebox01.com", sampleUrl: "/api/moviebox01/home" },
  { method: "GET", path: "/api/moviebox01/trending", source: "MovieBox01.com", category: "Catalog", description: "Parallel trending feed from moviebox01.com", sampleUrl: "/api/moviebox01/trending" },
];
