"use client";

import { useEffect, useState } from "react";
import {
  MBHomeData,
  MBSubject,
  MBTrendingData,
  GENRES,
  PLATFORMS,
} from "@/lib/moviebox";
import { safeJson } from "@/lib/utils";
import { useApp } from "@/stores/app-store";
import { Hero } from "./Hero";
import { MovieRail } from "./MovieRail";
import { MovieCard } from "./MovieCard";
import { Skeleton } from "@/components/ui/skeleton";
import { Film, Radio, Sparkles, Tv, Database, Activity } from "lucide-react";

interface HomeResponse {
  code: number;
  data?: MBHomeData;
  message?: string;
}

interface TrendingResponse {
  code: number;
  data?: MBTrendingData;
}

export function HomePage() {
  const go = useApp((s) => s.go);
  const [home, setHome] = useState<HomeResponse | null>(null);
  const [trending, setTrending] = useState<TrendingResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        // Use safeJson so empty/invalid upstream responses don't throw
        // "Unexpected end of JSON input". Each response gets a fallback
        // object with code=500 on failure, so the UI degrades gracefully.
        const [h, t] = await Promise.all([
          safeJson<HomeResponse>(await fetch("/api/home"), "Failed to load home feed"),
          safeJson<TrendingResponse>(await fetch("/api/trending"), "Failed to load trending"),
        ]);
        if (!cancelled) {
          setHome(h);
          setTrending(t);
        }
      } catch {
        // Network error — safeJson already handled body parse issues,
        // but a fetch() rejection (e.g. network down) lands here.
        if (!cancelled) {
          setHome({ code: 500, message: "Network error" });
          setTrending({ code: 500 });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Banner items (featured)
  const bannerItems =
    home?.data?.operatingList?.find((o) => o.type === "BANNER")?.banner?.items ??
    [];
  const bannerSubjects: MBSubject[] = bannerItems
    .map((b) => b.subject)
    .filter(Boolean);

  // Other operating lists (curated rails)
  const otherOps =
    home?.data?.operatingList?.filter((o) => o.type !== "BANNER" && o.subjects?.length > 0) ?? [];

  // Trending
  const trendingSubjects = trending?.data?.subjectList ?? [];

  // Genre preview rails
  const popularGenres = GENRES.slice(0, 6);

  return (
    <div className="pb-10">
      {loading ? (
        <>
          <Skeleton className="h-[70vh] min-h-[480px] w-full rounded-none" />
          <div className="mt-8 px-4 sm:px-6 lg:px-10">
            <Skeleton className="h-6 w-48 mb-4" />
            <div className="flex gap-4 overflow-hidden">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="shrink-0 w-[180px] aspect-[2/3] rounded-xl" />
              ))}
            </div>
          </div>
        </>
      ) : (
        <>
          <Hero subjects={bannerSubjects} />

          <div className="mt-8 sm:mt-10 space-y-10">
            {trendingSubjects.length > 0 && (
              <MovieRail
                title="🔥 Trending Now"
                subjects={trendingSubjects}
                onSeeAll={() =>
                  go({ kind: "browse", subjectType: 0, title: "Trending Now" })
                }
              />
            )}

            {otherOps.map((op, i) => (
              <MovieRail
                key={`op-${i}-${op.title}`}
                title={op.title?.replace(/_/g, " ") || "Featured"}
                subjects={op.subjects}
              />
            ))}

            {/* Genre preview rails */}
            {popularGenres.map((g) => (
              <GenreRail key={g} genre={g} />
            ))}

            {/* Multi-Source Hub (28 APIs across 7 live providers) */}
            <MultiSourceGrid />

            {/* Platforms */}
            <PlatformGrid />
          </div>
        </>
      )}
    </div>
  );
}

function GenreRail({ genre }: { genre: string }) {
  const go = useApp((s) => s.go);
  const [items, setItems] = useState<MBSubject[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/filter", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ page: 1, perPage: 30, subjectType: 0, genre, sort: "hot" }),
        });
        // safeJson handles empty/invalid bodies without throwing.
        const json = await safeJson<{ code: number; data?: { items: MBSubject[] } }>(
          res,
          `Failed to load ${genre} movies`
        );
        if (cancelled) return;
        // Filter to actual movies/series/animation only
        const filtered = (json?.data?.items ?? []).filter(
          (s: MBSubject) => [1, 2, 4].includes(s.subjectType)
        );
        setItems(filtered.slice(0, 18));
      } catch {
        if (!cancelled) setItems([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [genre]);

  if (!items || items.length === 0) return null;

  return (
    <MovieRail
      title={genre}
      subjects={items}
      onSeeAll={() =>
        go({ kind: "browse", subjectType: 0, genre, title: `${genre}` })
      }
    />
  );
}

function PlatformGrid() {
  const go = useApp((s) => s.go);
  return (
    <section className="px-4 sm:px-6 lg:px-10 cs-fade-up">
      <h2 className="text-lg sm:text-xl font-bold tracking-tight mb-4">
        Browse by Platform
      </h2>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
        {PLATFORMS.map((p) => (
          <button
            key={p}
            onClick={() =>
              go({
                kind: "browse",
                subjectType: 0,
                title: `${p} Picks`,
                genre: undefined,
              })
            }
            className="group relative overflow-hidden rounded-xl bg-gradient-to-br from-card to-secondary border border-border p-5 h-20 flex items-center justify-center text-center transition-all hover:border-primary hover:shadow-lg hover:shadow-primary/10 hover:-translate-y-0.5"
          >
            <span className="text-sm font-semibold text-foreground/90 group-hover:text-primary transition-colors">
              {p}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

function MultiSourceGrid() {
  const go = useApp((s) => s.go);
  const cards = [
    { tab: "archive", label: "Public Domain", desc: "Direct MP4 classics", icon: Film },
    { tab: "livetv", label: "Live TV (HLS)", desc: "Free public channels", icon: Radio },
    { tab: "anime", label: "Anime Hub", desc: "AniList catalog", icon: Sparkles },
    { tab: "tvmaze", label: "TV Guide", desc: "Schedule & episodes", icon: Tv },
    { tab: "cinemeta", label: "IMDb Catalog", desc: "Cinemeta v3 meta", icon: Database },
    { tab: "apis", label: "31 Live APIs", desc: "Health & explorer", icon: Activity },
  ];

  return (
    <section className="px-4 sm:px-6 lg:px-10 cs-fade-up">
      <div className="flex items-end justify-between mb-4">
        <div>
          <h2 className="text-lg sm:text-xl font-bold tracking-tight">
            More Streaming Sources
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Explore all 8 live sources (including MovieBox01 dubs) and 31 API endpoints
          </p>
        </div>
        <button
          onClick={() => go({ kind: "sources", tab: "apis" })}
          className="text-xs font-medium text-primary hover:underline"
        >
          View all 31 APIs
        </button>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <button
              key={c.tab}
              onClick={() => go({ kind: "sources", tab: c.tab })}
              className="group flex flex-col items-start gap-2 rounded-xl border border-border bg-gradient-to-br from-card to-secondary p-4 text-left transition-all hover:border-primary hover:shadow-lg hover:shadow-primary/10 hover:-translate-y-0.5"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/15 text-primary">
                <Icon className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold group-hover:text-primary transition-colors">
                  {c.label}
                </p>
                <p className="text-[11px] text-muted-foreground">{c.desc}</p>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}

