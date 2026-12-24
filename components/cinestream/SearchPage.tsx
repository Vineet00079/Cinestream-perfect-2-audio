"use client";

import { useEffect, useState } from "react";
import { MBSubject, GENRES } from "@/lib/moviebox";
import { safeJson } from "@/lib/utils";
import { MovieCard } from "./MovieCard";
import { Skeleton } from "@/components/ui/skeleton";
import { useApp } from "@/stores/app-store";
import { Search as SearchIcon, Loader2, Layers } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

interface SearchPageProps {
  keyword: string;
}

interface SearchResponse {
  code: number;
  data?: {
    pager: { hasMore: boolean; nextPage: string };
    items: MBSubject[];
  };
  error?: string;
}

export function SearchPage({ keyword }: SearchPageProps) {
  const go = useApp((s) => s.go);
  const [items, setItems] = useState<MBSubject[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [localKeyword, setLocalKeyword] = useState(keyword);
  const [fedCounts, setFedCounts] = useState<{
    cinemeta: number;
    archive: number;
    tvmaze: number;
    anilist: number;
    livetv: number;
  } | null>(null);

  // Sync from URL and reset pagination on new keyword
  useEffect(() => {
    setLocalKeyword(keyword);
    setPage(1);
    setFedCounts(null);
  }, [keyword]);

  // Federated lookup across the other 5 sources in parallel
  useEffect(() => {
    if (!keyword) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await safeJson<{
          code: number;
          data?: {
            cinemeta?: unknown[];
            archive?: unknown[];
            tvmaze?: unknown[];
            anilist?: unknown[];
            livetv?: unknown[];
          };
        }>(await fetch(`/api/search/all?q=${encodeURIComponent(keyword)}&limit=6`));
        if (!cancelled && res.data) {
          setFedCounts({
            cinemeta: res.data.cinemeta?.length ?? 0,
            archive: res.data.archive?.length ?? 0,
            tvmaze: res.data.tvmaze?.length ?? 0,
            anilist: res.data.anilist?.length ?? 0,
            livetv: res.data.livetv?.length ?? 0,
          });
        }
      } catch {
        // non-blocking supplementary lookup
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [keyword]);

  useEffect(() => {
    let cancelled = false;
    if (!keyword) {
      setItems([]);
      setLoading(false);
      return;
    }
    (async () => {
      if (page === 1) setLoading(true);
      else setLoadingMore(true);
      try {
        const res = await fetch("/api/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ keyword, page, perPage: 24, subjectType: 0 }),
        });
        // safeJson handles empty/invalid bodies without throwing
        // "Unexpected end of JSON input".
        const json = await safeJson<SearchResponse>(res, "Search failed");
        if (cancelled) return;
        const newItems = json?.data?.items ?? [];
        setItems((prev) => (page === 1 ? newItems : [...prev, ...newItems]));
        setHasMore(Boolean(json?.data?.pager?.hasMore));
      } catch {
        // Network error — safeJson already handled body parse issues.
        if (!cancelled) {
          if (page === 1) setItems([]);
          setHasMore(false);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [keyword, page]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = localKeyword.trim();
    if (q && q !== keyword) {
      go({ kind: "search", keyword: q });
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10 py-6">
      <header className="mb-6">
        <form onSubmit={submit} className="relative max-w-xl">
          <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
          <Input
            type="text"
            autoFocus
            value={localKeyword}
            onChange={(e) => setLocalKeyword(e.target.value)}
            placeholder="Search movies, series, actors..."
            className="pl-10 pr-4 h-12 bg-card/60 border-border text-base"
          />
        </form>
      </header>

      {keyword && (
        <div className="mb-6 space-y-2.5">
          <p className="text-sm text-muted-foreground">
            {loading
              ? `Searching for "${keyword}"...`
              : items.length > 0
                ? `Showing MovieBox results for "${keyword}"`
                : `No MovieBox results found for "${keyword}"`}
          </p>
          {fedCounts && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 text-muted-foreground">
                <Layers className="h-3.5 w-3.5" /> Also found in:
              </span>
              {[
                { tab: "archive", label: "Public Domain", count: fedCounts.archive },
                { tab: "cinemeta", label: "IMDb", count: fedCounts.cinemeta },
                { tab: "tvmaze", label: "TV Guide", count: fedCounts.tvmaze },
                { tab: "anime", label: "Anime", count: fedCounts.anilist },
                { tab: "livetv", label: "Live TV", count: fedCounts.livetv },
              ]
                .filter((s) => s.count > 0)
                .map((s) => (
                  <button
                    key={s.tab}
                    onClick={() => go({ kind: "sources", tab: s.tab })}
                    className="rounded-md border border-border bg-card px-2.5 py-1 hover:border-primary hover:text-primary transition-colors"
                  >
                    {s.label} ({s.count}+)
                  </button>
                ))}
            </div>
          )}
        </div>
      )}

      {!keyword ? (
        <div className="py-12 text-center">
          <h2 className="text-xl font-bold mb-2">Start typing to search</h2>
          <p className="text-sm text-muted-foreground mb-6">
            Find movies and series across thousands of titles
          </p>
          <div className="flex flex-wrap gap-2 justify-center max-w-xl mx-auto">
            {["Avatar", "Marvel", "Stranger Things", "Action", "Comedy", "2024"].map(
              (t) => (
                <Button
                  key={t}
                  variant="outline"
                  size="sm"
                  className="rounded-full"
                  onClick={() => {
                    setLocalKeyword(t);
                    go({ kind: "search", keyword: t });
                  }}
                >
                  {t}
                </Button>
              )
            )}
          </div>
        </div>
      ) : loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 sm:gap-4">
          {Array.from({ length: 12 }).map((_, i) => (
            <Skeleton key={i} className="aspect-[2/3] rounded-xl" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="py-12 text-center">
          <p className="text-base text-muted-foreground">
            No matches. Try a different keyword.
          </p>
          <p className="text-xs mt-2 text-muted-foreground">
            Tip: search for franchise names like &quot;Avengers&quot; or actors like
            &quot;Tom Cruise&quot;.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 sm:gap-4">
            {items
              .filter(
                (s, i, arr) =>
                  arr.findIndex((x) => x.subjectId === s.subjectId) === i
              )
              .map((s, i) => (
                <MovieCard key={`${s.subjectId}-${i}`} subject={s} index={i} />
              ))}
          </div>
          {hasMore && (
            <div className="mt-8 flex justify-center">
              <Button
                size="lg"
                variant="outline"
                disabled={loadingMore}
                onClick={() => setPage((p) => p + 1)}
                className="min-w-40"
              >
                {loadingMore ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Loading...
                  </>
                ) : (
                  "Load More"
                )}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
