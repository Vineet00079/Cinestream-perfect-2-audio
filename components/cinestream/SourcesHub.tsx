"use client";

import { useEffect, useRef, useState } from "react";
import { safeJson } from "@/lib/utils";
import { useApp } from "@/stores/app-store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Film,
  Radio,
  Sparkles,
  Tv,
  Database,
  Play,
  Search,
  Star,
  Activity,
  ExternalLink,
  CheckCircle2,
  XCircle,
  Loader2,
  Globe,
  Calendar,
  Layers,
  Clock,
} from "lucide-react";

type HubTab = "archive" | "livetv" | "anime" | "tvmaze" | "cinemeta" | "apis";

interface ArchiveMovie {
  id: string;
  title: string;
  year?: string;
  description?: string;
  downloads: number;
  poster: string;
  pageUrl: string;
}

interface ArchivePlayData {
  id: string;
  title: string;
  description?: string;
  year?: string;
  poster: string;
  pageUrl: string;
  streams: Array<{
    name: string;
    format: string;
    url: string;
    sizeBytes: number;
    qualityLabel: string;
  }>;
}

interface LiveTVChannel {
  id: string;
  name: string;
  country: string;
  categories: string[];
  logo?: string;
  url: string;
  quality?: string | null;
}

interface AniListItem {
  id: number;
  title: string;
  format?: string;
  status?: string;
  episodes?: number | null;
  score?: number | null;
  year?: number | null;
  genres: string[];
  description?: string;
  cover?: string;
  banner?: string;
  trailer?: { id: string; site: string } | null;
  siteUrl?: string;
}

interface TVMazeShow {
  id: number;
  name: string;
  genres: string[];
  status?: string;
  premiered?: string;
  rating?: number | null;
  network?: string;
  image?: string;
  summary?: string;
}

interface TVMazeEpisode {
  id: number;
  name: string;
  season: number;
  number: number;
  airdate?: string;
  airtime?: string;
  runtime?: number | null;
  showName?: string;
  showId?: number;
  image?: string;
  network?: string;
}

interface CinemetaItem {
  id: string;
  imdb_id?: string;
  type: "movie" | "series";
  name: string;
  poster?: string;
  releaseInfo?: string;
  imdbRating?: string;
  genres?: string[];
  description?: string;
}

interface CinemetaMeta extends CinemetaItem {
  awards?: string;
  country?: string;
  director?: string[];
  cast?: string[];
  runtime?: string;
  videos?: Array<{
    id: string;
    title?: string;
    season?: number;
    episode?: number;
    released?: string;
  }>;
}

interface EndpointInfo {
  method: string;
  path: string;
  source: string;
  category: string;
  description: string;
  sampleUrl?: string;
}

interface HealthResponse {
  ok: boolean;
  totalEndpoints: number;
  healthySources: number;
  totalSources: number;
  services: Record<string, { ok?: boolean; status?: number; latencyMs?: number; error?: string } | boolean>;
}

const ARCHIVE_CATS = [
  { id: "all", label: "All Classics" },
  { id: "feature_films", label: "Feature Films" },
  { id: "Comedy_Films", label: "Comedy" },
  { id: "SciFi_Horror", label: "Sci-Fi & Horror" },
  { id: "Film_Noir", label: "Film Noir" },
  { id: "classic_cartoons", label: "Cartoons" },
  { id: "documentary", label: "Docs" },
];

const LIVETV_CATS = [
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
  "comedy",
];

function HlsVideoPlayer({ src, title }: { src: string; title: string }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !src) return;
    setError(null);

    let player: { destroy: () => Promise<unknown> } | null = null;
    let cancelled = false;

    const load = async () => {
      if (video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = src;
        video.play().catch(() => {});
        return;
      }
      try {
        const shakaMod = await import("shaka-player/dist/shaka-player.compiled");
        const shaka = shakaMod.default || shakaMod;
        if (cancelled) return;
        shaka.polyfill?.installAll?.();
        if (!shaka.Player?.isBrowserSupported?.()) {
          video.src = src;
          return;
        }
        const instance = new shaka.Player();
        player = instance;
        await instance.attach(video);
        await instance.load(src);
        video.play().catch(() => {});
      } catch {
        if (!cancelled) {
          setError("This live stream may be offline or blocked by CORS from your browser.");
        }
      }
    };

    load();
    return () => {
      cancelled = true;
      if (player) {
        player.destroy().catch(() => {});
      }
    };
  }, [src]);

  return (
    <div className="space-y-2">
      <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-black">
        <video
          ref={videoRef}
          controls
          autoPlay
          playsInline
          className="h-full w-full"
          aria-label={title}
        />
      </div>
      {error && (
        <p className="text-xs text-amber-400">{error}</p>
      )}
    </div>
  );
}

export function SourcesHub({ initialTab }: { initialTab?: string }) {
  const validTab = (t?: string): HubTab => {
    if (
      t === "archive" ||
      t === "livetv" ||
      t === "anime" ||
      t === "tvmaze" ||
      t === "cinemeta" ||
      t === "apis"
    ) {
      return t;
    }
    return "archive";
  };

  const [tab, setTab] = useState<HubTab>(validTab(initialTab));

  const tabs: Array<{ id: HubTab; label: string; icon: typeof Film; badge?: string }> = [
    { id: "archive", label: "Public Domain", icon: Film, badge: "Playable" },
    { id: "livetv", label: "Live TV", icon: Radio, badge: "HLS" },
    { id: "anime", label: "Anime", icon: Sparkles },
    { id: "tvmaze", label: "TV Guide", icon: Tv },
    { id: "cinemeta", label: "IMDb Catalog", icon: Database },
    { id: "apis", label: "All 31 APIs", icon: Activity },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10 py-6 space-y-6">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/15 text-primary">
            <Layers className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              Multi-Source Hub
            </h1>
            <p className="text-sm text-muted-foreground">
              8 live streaming, multi-dub, catalog &amp; subtitle sources powering 31 server-side API endpoints.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 pt-2">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium transition-all ${
                  active
                    ? "border-primary bg-primary/15 text-primary"
                    : "border-border bg-card/60 text-foreground/75 hover:bg-secondary hover:text-foreground"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{t.label}</span>
                {t.badge && (
                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                    {t.badge}
                  </Badge>
                )}
              </button>
            );
          })}
        </div>
      </header>

      {tab === "archive" && <ArchivePanel />}
      {tab === "livetv" && <LiveTVPanel />}
      {tab === "anime" && <AnimePanel />}
      {tab === "tvmaze" && <TVMazePanel />}
      {tab === "cinemeta" && <CinemetaPanel />}
      {tab === "apis" && <ApiExplorerPanel />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 1. Internet Archive Public-Domain Movies (Direct MP4 Streaming)     */
/* ------------------------------------------------------------------ */

function ArchivePanel() {
  const [items, setItems] = useState<ArchiveMovie[]>([]);
  const [collection, setCollection] = useState("all");
  const [query, setQuery] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [loading, setLoading] = useState(true);
  const [activeMovie, setActiveMovie] = useState<ArchivePlayData | null>(null);
  const [playLoading, setPlayLoading] = useState(false);
  const [selectedStreamUrl, setSelectedStreamUrl] = useState<string>("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const qs = new URLSearchParams({ collection, rows: "24" });
        if (searchTerm) qs.set("q", searchTerm);
        const res = await safeJson<{
          code: number;
          data?: { items: ArchiveMovie[] };
        }>(await fetch(`/api/archive/movies?${qs.toString()}`));
        if (!cancelled) setItems(res.data?.items || []);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [collection, searchTerm]);

  const openPlayer = async (movie: ArchiveMovie) => {
    setPlayLoading(true);
    setActiveMovie({
      id: movie.id,
      title: movie.title,
      description: movie.description,
      year: movie.year,
      poster: movie.poster,
      pageUrl: movie.pageUrl,
      streams: [],
    });
    setSelectedStreamUrl("");
    try {
      const res = await safeJson<{ code: number; data?: ArchivePlayData }>(
        await fetch(`/api/archive/play?id=${encodeURIComponent(movie.id)}`)
      );
      if (res.data) {
        setActiveMovie(res.data);
        setSelectedStreamUrl(res.data.streams[0]?.url || "");
      }
    } finally {
      setPlayLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {ARCHIVE_CATS.map((c) => (
            <button
              key={c.id}
              onClick={() => setCollection(c.id)}
              className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                collection === c.id
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card/60 text-muted-foreground hover:text-foreground"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSearchTerm(query.trim());
          }}
          className="flex gap-2"
        >
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search classic films..."
            className="h-9 w-56 bg-card/60"
          />
          <Button type="submit" size="sm" variant="secondary">
            <Search className="h-4 w-4" />
          </Button>
        </form>
      </div>

      {loading ? (
        <GridSkeleton />
      ) : items.length === 0 ? (
        <EmptyMessage text="No public-domain movies matched that search." />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
          {items.map((m) => (
            <button
              key={m.id}
              onClick={() => openPlayer(m)}
              className="group flex flex-col overflow-hidden rounded-xl border border-border bg-card text-left transition-all hover:border-primary hover:-translate-y-0.5"
            >
              <div className="relative aspect-[2/3] w-full overflow-hidden bg-secondary">
                <img
                  src={m.poster}
                  alt={m.title}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                  <div className="flex h-11 w-11 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg">
                    <Play className="h-5 w-5 fill-current ml-0.5" />
                  </div>
                </div>
                {m.year && (
                  <span className="absolute top-2 right-2 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    {m.year}
                  </span>
                )}
              </div>
              <div className="p-2.5">
                <p className="text-xs font-semibold line-clamp-1">{m.title}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  MP4 Stream
                </p>
              </div>
            </button>
          ))}
        </div>
      )}

      <Dialog open={Boolean(activeMovie)} onOpenChange={(o) => !o && setActiveMovie(null)}>
        <DialogContent className="max-w-3xl bg-card border-border">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 pr-6">
              <span>{activeMovie?.title}</span>
              {activeMovie?.year && (
                <Badge variant="outline" className="text-xs">
                  {activeMovie.year}
                </Badge>
              )}
            </DialogTitle>
          </DialogHeader>
          {playLoading ? (
            <div className="flex h-64 items-center justify-center">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : selectedStreamUrl ? (
            <div className="space-y-3">
              <div className="aspect-video w-full overflow-hidden rounded-lg bg-black">
                <video
                  key={selectedStreamUrl}
                  src={selectedStreamUrl}
                  poster={activeMovie?.poster}
                  controls
                  autoPlay
                  playsInline
                  className="h-full w-full"
                />
              </div>
              {activeMovie && activeMovie.streams.length > 1 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-muted-foreground">Quality:</span>
                  {activeMovie.streams.map((s) => (
                    <button
                      key={s.url}
                      onClick={() => setSelectedStreamUrl(s.url)}
                      className={`rounded border px-2.5 py-1 text-xs transition-colors ${
                        selectedStreamUrl === s.url
                          ? "border-primary bg-primary/15 text-primary"
                          : "border-border text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {s.qualityLabel}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <EmptyMessage text="No direct MP4 stream found for this item." />
          )}
          {activeMovie?.description && (
            <p className="text-xs text-muted-foreground line-clamp-4">
              {activeMovie.description}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 2. IPTV-Org Live TV (Free Public HTTPS HLS Streams)                 */
/* ------------------------------------------------------------------ */

function LiveTVPanel() {
  const [channels, setChannels] = useState<LiveTVChannel[]>([]);
  const [totalMatched, setTotalMatched] = useState(0);
  const [category, setCategory] = useState("movies");
  const [query, setQuery] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [loading, setLoading] = useState(true);
  const [activeChannel, setActiveChannel] = useState<LiveTVChannel | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const qs = new URLSearchParams({ category, limit: "36" });
        if (searchTerm) qs.set("q", searchTerm);
        const res = await safeJson<{
          code: number;
          data?: { channels: LiveTVChannel[]; totalMatched: number };
        }>(await fetch(`/api/livetv?${qs.toString()}`));
        if (!cancelled) {
          setChannels(res.data?.channels || []);
          setTotalMatched(res.data?.totalMatched || 0);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [category, searchTerm]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {LIVETV_CATS.map((c) => (
            <button
              key={c}
              onClick={() => setCategory(c)}
              className={`rounded-md border px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                category === c
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card/60 text-muted-foreground hover:text-foreground"
              }`}
            >
              {c}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSearchTerm(query.trim());
          }}
          className="flex gap-2"
        >
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter channels..."
            className="h-9 w-48 bg-card/60"
          />
          <Button type="submit" size="sm" variant="secondary">
            <Search className="h-4 w-4" />
          </Button>
        </form>
      </div>

      {!loading && (
        <p className="text-xs text-muted-foreground">
          Showing {channels.length} of {totalMatched.toLocaleString()} public HTTPS live channels.
        </p>
      )}

      {loading ? (
        <GridSkeleton tall={false} />
      ) : channels.length === 0 ? (
        <EmptyMessage text="No live channels found for this filter." />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
          {channels.map((ch) => (
            <button
              key={ch.id}
              onClick={() => setActiveChannel(ch)}
              className="group flex items-center gap-3 rounded-xl border border-border bg-card p-3.5 text-left transition-all hover:border-primary hover:bg-secondary/60"
            >
              <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-secondary border border-border/50">
                {ch.logo ? (
                  <img
                    src={ch.logo}
                    alt={ch.name}
                    className="h-full w-full object-contain p-1"
                    loading="lazy"
                  />
                ) : (
                  <Radio className="h-5 w-5 text-primary" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold truncate">{ch.name}</p>
                <div className="flex items-center gap-2 mt-1 text-[11px] text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <Globe className="h-3 w-3" /> {ch.country}
                  </span>
                  {ch.quality && (
                    <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                      {ch.quality}
                    </Badge>
                  )}
                </div>
              </div>
              <Play className="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-primary" />
            </button>
          ))}
        </div>
      )}

      <Dialog open={Boolean(activeChannel)} onOpenChange={(o) => !o && setActiveChannel(null)}>
        <DialogContent className="max-w-3xl bg-card border-border">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Radio className="h-4 w-4 text-primary" />
              <span>{activeChannel?.name}</span>
              {activeChannel?.country && (
                <Badge variant="outline" className="text-xs">
                  {activeChannel.country}
                </Badge>
              )}
            </DialogTitle>
          </DialogHeader>
          {activeChannel && (
            <HlsVideoPlayer src={activeChannel.url} title={activeChannel.name} />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 3. AniList Anime Catalog                                            */
/* ------------------------------------------------------------------ */

function AnimePanel() {
  const go = useApp((s) => s.go);
  const [items, setItems] = useState<AniListItem[]>([]);
  const [mode, setMode] = useState<"trending" | "popular" | "top" | "airing">("trending");
  const [query, setQuery] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<AniListItem | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const qs = new URLSearchParams({ mode, perPage: "24" });
        if (searchTerm) qs.set("q", searchTerm);
        const res = await safeJson<{
          code: number;
          data?: { items: AniListItem[] };
        }>(await fetch(`/api/anime?${qs.toString()}`));
        if (!cancelled) setItems(res.data?.items || []);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mode, searchTerm]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {(["trending", "popular", "top", "airing"] as const).map((m) => (
            <button
              key={m}
              onClick={() => {
                setSearchTerm("");
                setMode(m);
              }}
              className={`rounded-md border px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                !searchTerm && mode === m
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card/60 text-muted-foreground hover:text-foreground"
              }`}
            >
              {m === "top" ? "Top Rated" : m === "airing" ? "Airing Now" : m}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSearchTerm(query.trim());
          }}
          className="flex gap-2"
        >
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search anime..."
            className="h-9 w-52 bg-card/60"
          />
          <Button type="submit" size="sm" variant="secondary">
            <Search className="h-4 w-4" />
          </Button>
        </form>
      </div>

      {loading ? (
        <GridSkeleton />
      ) : items.length === 0 ? (
        <EmptyMessage text="No anime matched that query." />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
          {items.map((a) => (
            <button
              key={a.id}
              onClick={() => setSelected(a)}
              className="group flex flex-col overflow-hidden rounded-xl border border-border bg-card text-left transition-all hover:border-primary hover:-translate-y-0.5"
            >
              <div className="relative aspect-[2/3] w-full overflow-hidden bg-secondary">
                {a.cover && (
                  <img
                    src={a.cover}
                    alt={a.title}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                )}
                {a.score && (
                  <span className="absolute top-2 left-2 flex items-center gap-1 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-amber-400">
                    <Star className="h-2.5 w-2.5 fill-current" />
                    {(a.score / 10).toFixed(1)}
                  </span>
                )}
                {a.format && (
                  <span className="absolute top-2 right-2 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    {a.format}
                  </span>
                )}
              </div>
              <div className="p-2.5">
                <p className="text-xs font-semibold line-clamp-1">{a.title}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  {a.year || "Anime"}
                  {a.episodes ? ` · ${a.episodes} ep` : ""}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}

      <Dialog open={Boolean(selected)} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="max-w-2xl bg-card border-border">
          <DialogHeader>
            <DialogTitle>{selected?.title}</DialogTitle>
          </DialogHeader>
          {selected && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row gap-4">
                {selected.cover && (
                  <img
                    src={selected.cover}
                    alt={selected.title}
                    className="w-32 shrink-0 rounded-lg object-cover aspect-[2/3]"
                  />
                )}
                <div className="space-y-2 text-sm">
                  <div className="flex flex-wrap gap-1.5">
                    {selected.format && <Badge variant="secondary">{selected.format}</Badge>}
                    {selected.year && <Badge variant="outline">{selected.year}</Badge>}
                    {selected.episodes && <Badge variant="outline">{selected.episodes} Episodes</Badge>}
                    {selected.score && (
                      <Badge variant="outline" className="text-amber-400">
                        {(selected.score / 10).toFixed(1)} / 10
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {selected.description || "No synopsis available."}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {selected.genres.map((g) => (
                      <span key={g} className="rounded bg-secondary px-2 py-0.5 text-[10px]">
                        {g}
                      </span>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2 pt-2">
                    <Button
                      size="sm"
                      onClick={() => {
                        setSelected(null);
                        go({ kind: "search", keyword: selected.title });
                      }}
                    >
                      <Play className="h-3.5 w-3.5 mr-1.5" /> Search Stream in CineStream
                    </Button>
                    {selected.siteUrl && (
                      <a
                        href={selected.siteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-border px-3 py-1.5 text-xs hover:bg-secondary"
                      >
                        AniList <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 4. TVMaze TV Guide & Broadcast Schedule                             */
/* ------------------------------------------------------------------ */

function TVMazePanel() {
  const go = useApp((s) => s.go);
  const [mode, setMode] = useState<"popular" | "schedule">("popular");
  const [shows, setShows] = useState<TVMazeShow[]>([]);
  const [schedule, setSchedule] = useState<TVMazeEpisode[]>([]);
  const [query, setQuery] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<{
    show: TVMazeShow;
    episodes: TVMazeEpisode[];
  } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const qs = new URLSearchParams();
        if (searchTerm) {
          qs.set("mode", "search");
          qs.set("q", searchTerm);
        } else {
          qs.set("mode", mode);
        }
        const res = await safeJson<{
          code: number;
          data?: { shows?: TVMazeShow[]; schedule?: TVMazeEpisode[] };
        }>(await fetch(`/api/tvmaze/shows?${qs.toString()}`));
        if (!cancelled) {
          setShows(res.data?.shows || []);
          setSchedule(res.data?.schedule || []);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mode, searchTerm]);

  const openShow = async (id: number) => {
    setDetailLoading(true);
    try {
      const res = await safeJson<{
        code: number;
        data?: { show: TVMazeShow; episodes: TVMazeEpisode[] };
      }>(await fetch(`/api/tvmaze/episodes?id=${id}`));
      if (res.data) setDetail(res.data);
    } finally {
      setDetailLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => {
              setSearchTerm("");
              setMode("popular");
            }}
            className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
              !searchTerm && mode === "popular"
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card/60 text-muted-foreground hover:text-foreground"
            }`}
          >
            Popular Shows
          </button>
          <button
            onClick={() => {
              setSearchTerm("");
              setMode("schedule");
            }}
            className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
              !searchTerm && mode === "schedule"
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card/60 text-muted-foreground hover:text-foreground"
            }`}
          >
            Today&apos;s Schedule
          </button>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSearchTerm(query.trim());
          }}
          className="flex gap-2"
        >
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search TV shows..."
            className="h-9 w-52 bg-card/60"
          />
          <Button type="submit" size="sm" variant="secondary">
            <Search className="h-4 w-4" />
          </Button>
        </form>
      </div>

      {loading ? (
        <GridSkeleton tall={mode === "popular" || Boolean(searchTerm)} />
      ) : !searchTerm && mode === "schedule" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {schedule.map((ep) => (
            <button
              key={ep.id}
              onClick={() => ep.showId && openShow(ep.showId)}
              className="flex gap-3 rounded-xl border border-border bg-card p-3 text-left hover:border-primary transition-colors"
            >
              {ep.image && (
                <img
                  src={ep.image}
                  alt={ep.showName || ep.name}
                  className="h-16 w-12 shrink-0 rounded object-cover"
                />
              )}
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">{ep.showName}</p>
                <p className="text-xs text-muted-foreground truncate">
                  S{ep.season}E{ep.number} · {ep.name}
                </p>
                <div className="flex items-center gap-2 mt-1 text-[11px] text-primary">
                  <Clock className="h-3 w-3" /> {ep.airtime || "TBA"}
                  {ep.network && <span className="text-muted-foreground">· {ep.network}</span>}
                </div>
              </div>
            </button>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
          {shows.map((s) => (
            <button
              key={s.id}
              onClick={() => openShow(s.id)}
              className="group flex flex-col overflow-hidden rounded-xl border border-border bg-card text-left transition-all hover:border-primary hover:-translate-y-0.5"
            >
              <div className="relative aspect-[2/3] w-full overflow-hidden bg-secondary">
                {s.image && (
                  <img
                    src={s.image}
                    alt={s.name}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                )}
                {s.rating && (
                  <span className="absolute top-2 left-2 flex items-center gap-1 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-amber-400">
                    <Star className="h-2.5 w-2.5 fill-current" />
                    {s.rating.toFixed(1)}
                  </span>
                )}
              </div>
              <div className="p-2.5">
                <p className="text-xs font-semibold line-clamp-1">{s.name}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
                  {s.network || s.status || "TV Series"}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}

      <Dialog open={Boolean(detail) || detailLoading} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="max-w-2xl bg-card border-border max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{detail?.show.name || "Loading show..."}</DialogTitle>
          </DialogHeader>
          {detailLoading && !detail ? (
            <div className="flex h-40 items-center justify-center">
              <Loader2 className="h-7 w-7 animate-spin text-primary" />
            </div>
          ) : (
            detail && (
              <div className="space-y-4">
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {detail.show.summary}
                </p>
                <Button
                  size="sm"
                  onClick={() => {
                    const name = detail.show.name;
                    setDetail(null);
                    go({ kind: "search", keyword: name });
                  }}
                >
                  <Play className="h-3.5 w-3.5 mr-1.5" /> Search Stream in CineStream
                </Button>
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Episodes ({detail.episodes.length})
                  </p>
                  <div className="max-h-64 overflow-y-auto space-y-1 pr-1">
                    {detail.episodes.slice(0, 60).map((ep) => (
                      <div
                        key={ep.id}
                        className="flex items-center justify-between rounded-md border border-border/60 bg-secondary/40 px-3 py-1.5 text-xs"
                      >
                        <span className="truncate pr-2">
                          <span className="text-primary font-medium mr-2">
                            S{ep.season}E{ep.number}
                          </span>
                          {ep.name}
                        </span>
                        <span className="shrink-0 text-[11px] text-muted-foreground">
                          {ep.airdate || ""}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 5. Cinemeta v3 IMDb Catalog                                         */
/* ------------------------------------------------------------------ */

function CinemetaPanel() {
  const go = useApp((s) => s.go);
  const [type, setType] = useState<"movie" | "series">("movie");
  const [items, setItems] = useState<CinemetaItem[]>([]);
  const [query, setQuery] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [loading, setLoading] = useState(true);
  const [meta, setMeta] = useState<CinemetaMeta | null>(null);
  const [metaLoading, setMetaLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const qs = new URLSearchParams({ type, catalog: "top" });
        if (searchTerm) qs.set("search", searchTerm);
        const res = await safeJson<{
          code: number;
          data?: { items: CinemetaItem[] };
        }>(await fetch(`/api/cinemeta/catalog?${qs.toString()}`));
        if (!cancelled) setItems((res.data?.items || []).slice(0, 36));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [type, searchTerm]);

  const openMeta = async (item: CinemetaItem) => {
    setMetaLoading(true);
    setMeta(null);
    try {
      const id = item.imdb_id || item.id;
      const res = await safeJson<{ code: number; data?: CinemetaMeta }>(
        await fetch(`/api/cinemeta/meta?type=${item.type}&id=${encodeURIComponent(id)}`)
      );
      if (res.data) setMeta(res.data);
    } finally {
      setMetaLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
        <div className="flex gap-1.5">
          {(["movie", "series"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setType(t)}
              className={`rounded-md border px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                type === t
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card/60 text-muted-foreground hover:text-foreground"
              }`}
            >
              Top {t === "movie" ? "Movies" : "Series"}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSearchTerm(query.trim());
          }}
          className="flex gap-2"
        >
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search IMDb ${type}s...`}
            className="h-9 w-52 bg-card/60"
          />
          <Button type="submit" size="sm" variant="secondary">
            <Search className="h-4 w-4" />
          </Button>
        </form>
      </div>

      {loading ? (
        <GridSkeleton />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
          {items.map((item) => (
            <button
              key={item.id}
              onClick={() => openMeta(item)}
              className="group flex flex-col overflow-hidden rounded-xl border border-border bg-card text-left transition-all hover:border-primary hover:-translate-y-0.5"
            >
              <div className="relative aspect-[2/3] w-full overflow-hidden bg-secondary">
                {item.poster && (
                  <img
                    src={item.poster}
                    alt={item.name}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                )}
                {item.imdbRating && (
                  <span className="absolute top-2 left-2 flex items-center gap-1 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-amber-400">
                    <Star className="h-2.5 w-2.5 fill-current" />
                    {item.imdbRating}
                  </span>
                )}
              </div>
              <div className="p-2.5">
                <p className="text-xs font-semibold line-clamp-1">{item.name}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  {item.releaseInfo || item.type}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}

      <Dialog open={Boolean(meta) || metaLoading} onOpenChange={(o) => !o && setMeta(null)}>
        <DialogContent className="max-w-2xl bg-card border-border">
          <DialogHeader>
            <DialogTitle>{meta?.name || "Loading IMDb details..."}</DialogTitle>
          </DialogHeader>
          {metaLoading && !meta ? (
            <div className="flex h-40 items-center justify-center">
              <Loader2 className="h-7 w-7 animate-spin text-primary" />
            </div>
          ) : (
            meta && (
              <div className="space-y-3 text-sm">
                <div className="flex flex-wrap gap-2 text-xs">
                  {meta.releaseInfo && (
                    <Badge variant="outline">
                      <Calendar className="h-3 w-3 mr-1" /> {meta.releaseInfo}
                    </Badge>
                  )}
                  {meta.imdbRating && (
                    <Badge variant="outline" className="text-amber-400">
                      IMDb {meta.imdbRating}
                    </Badge>
                  )}
                  {meta.runtime && <Badge variant="secondary">{meta.runtime}</Badge>}
                  {meta.country && <Badge variant="secondary">{meta.country}</Badge>}
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {meta.description}
                </p>
                {meta.awards && (
                  <p className="text-xs text-amber-300/90">{meta.awards}</p>
                )}
                {meta.cast && meta.cast.length > 0 && (
                  <p className="text-xs">
                    <span className="text-muted-foreground">Cast: </span>
                    {meta.cast.slice(0, 6).join(", ")}
                  </p>
                )}
                <Button
                  size="sm"
                  onClick={() => {
                    const name = meta.name;
                    setMeta(null);
                    go({ kind: "search", keyword: name });
                  }}
                >
                  <Play className="h-3.5 w-3.5 mr-1.5" /> Search Stream in CineStream
                </Button>
              </div>
            )
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 6. API Explorer & Live Health Monitor (All 28 APIs / 7 Sources)     */
/* ------------------------------------------------------------------ */

function ApiExplorerPanel() {
  const [endpoints, setEndpoints] = useState<EndpointInfo[]>([]);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [testingPath, setTestingPath] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{ path: string; ok: boolean; snippet: string } | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [sRes, hRes] = await Promise.all([
        safeJson<{ code: number; endpoints?: EndpointInfo[] }>(await fetch("/api/sources")),
        safeJson<HealthResponse & { code: number }>(await fetch("/api/health")),
      ]);
      setEndpoints(sRes.endpoints || []);
      setHealth(hRes);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [sRes, hRes] = await Promise.all([
          safeJson<{ code: number; endpoints?: EndpointInfo[] }>(await fetch("/api/sources")),
          safeJson<HealthResponse & { code: number }>(await fetch("/api/health")),
        ]);
        if (!cancelled) {
          setEndpoints(sRes.endpoints || []);
          setHealth(hRes);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const runSample = async (ep: EndpointInfo) => {
    if (!ep.sampleUrl) return;
    setTestingPath(ep.path);
    setTestResult(null);
    try {
      const res = await fetch(ep.sampleUrl);
      const text = await res.text();
      setTestResult({
        path: ep.path,
        ok: res.ok,
        snippet: text.slice(0, 600),
      });
    } catch (e) {
      setTestResult({ path: ep.path, ok: false, snippet: (e as Error).message });
    } finally {
      setTestingPath(null);
    }
  };

  const serviceKeys = [
    { key: "moviebox", label: "MovieBox" },
    { key: "moviebox01", label: "MovieBox01 (Dubs)" },
    { key: "cinemeta", label: "Cinemeta v3" },
    { key: "archive", label: "Internet Archive" },
    { key: "tvmaze", label: "TVMaze" },
    { key: "anilist", label: "AniList GraphQL" },
    { key: "iptv", label: "IPTV-Org" },
    { key: "opensubtitles", label: "OpenSubtitles v3" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">
            Live Source Health ({health?.healthySources ?? "—"}/8 Online · {endpoints.length || 31} APIs)
          </h2>
          <p className="text-xs text-muted-foreground">
            Server-side proxied endpoints with caching and zero exposed API keys.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={load} disabled={loading}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : null}
          Re-check Health
        </Button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {serviceKeys.map((s) => {
          const val = health?.services?.[s.key];
          const info = typeof val === "object" && val !== null ? val : null;
          return (
            <div
              key={s.key}
              className="rounded-xl border border-border bg-card p-3.5 flex items-center justify-between"
            >
              <div>
                <p className="text-xs font-semibold">{s.label}</p>
                <p className="text-[11px] text-muted-foreground">
                  {info ? `${info.latencyMs ?? 0}ms · HTTP ${info.status}` : "Checking..."}
                </p>
              </div>
              {info?.ok ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
              ) : (
                <XCircle className="h-5 w-5 text-rose-400 shrink-0" />
              )}
            </div>
          );
        })}
      </div>

      {testResult && (
        <div className="rounded-xl border border-border bg-secondary/50 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">
              Live Test: <code>{testResult.path}</code>
            </span>
            <Badge variant={testResult.ok ? "secondary" : "destructive"}>
              {testResult.ok ? "200 OK" : "Error"}
            </Badge>
          </div>
          <pre className="text-[11px] text-muted-foreground overflow-x-auto max-h-40 whitespace-pre-wrap">
            {testResult.snippet}
          </pre>
        </div>
      )}

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-secondary/50 text-muted-foreground">
              <tr>
                <th className="px-3.5 py-2.5 font-medium">Method</th>
                <th className="px-3.5 py-2.5 font-medium">Endpoint</th>
                <th className="px-3.5 py-2.5 font-medium">Source</th>
                <th className="px-3.5 py-2.5 font-medium">Category</th>
                <th className="px-3.5 py-2.5 font-medium">Description</th>
                <th className="px-3.5 py-2.5 font-medium text-right">Test</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {endpoints.map((ep) => (
                <tr key={`${ep.method}-${ep.path}`} className="hover:bg-secondary/30">
                  <td className="px-3.5 py-2.5">
                    <Badge variant="outline" className="text-[10px] font-mono">
                      {ep.method}
                    </Badge>
                  </td>
                  <td className="px-3.5 py-2.5 font-mono text-primary whitespace-nowrap">
                    {ep.path}
                  </td>
                  <td className="px-3.5 py-2.5 whitespace-nowrap">{ep.source}</td>
                  <td className="px-3.5 py-2.5 text-muted-foreground whitespace-nowrap">
                    {ep.category}
                  </td>
                  <td className="px-3.5 py-2.5 text-muted-foreground">{ep.description}</td>
                  <td className="px-3.5 py-2.5 text-right">
                    {ep.sampleUrl ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 text-xs"
                        disabled={testingPath === ep.path}
                        onClick={() => runSample(ep)}
                      >
                        {testingPath === ep.path ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          "Fetch"
                        )}
                      </Button>
                    ) : (
                      <span className="text-[11px] text-muted-foreground/60">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function GridSkeleton({ tall = true }: { tall?: boolean }) {
  return (
    <div
      className={
        tall
          ? "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4"
          : "grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3"
      }
    >
      {Array.from({ length: 12 }).map((_, i) => (
        <Skeleton key={i} className={tall ? "aspect-[2/3] rounded-xl" : "h-20 rounded-xl"} />
      ))}
    </div>
  );
}

function EmptyMessage({ text }: { text: string }) {
  return (
    <div className="rounded-xl border border-dashed border-border bg-card/40 py-12 text-center text-sm text-muted-foreground">
      {text}
    </div>
  );
}
