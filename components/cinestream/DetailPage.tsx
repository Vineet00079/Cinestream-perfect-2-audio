"use client";

import { useEffect, useState } from "react";
import {
  MBDetailData,
  MBSubject,
  MBDub,
  formatDuration,
  subjectTypeLabel,
} from "@/lib/moviebox";
import { safeJson } from "@/lib/utils";
import { useApp } from "@/stores/app-store";
import { VideoPlayer } from "./VideoPlayer";
import { MovieCard } from "./MovieCard";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Star, Calendar, Clock, Globe, Play, ChevronLeft, AlertCircle, Languages, Check } from "lucide-react";

interface DetailPageProps {
  subjectId: string;
  subjectType: number;
}

interface DetailResponse {
  code: number;
  data?: MBDetailData;
  message?: string;
}

interface RecResponse {
  code: number;
  data?: { items: MBSubject[] };
}

interface AltDub {
  id: string;
  identifier: string;
  title: string;
  lanCode: string;
  lanName: string;
  url: string;
  qualityLabel: string;
  durationSec: number;
  sizeBytes: number;
  pageUrl: string;
  source: "archive.org";
}

export function DetailPage({ subjectId, subjectType }: DetailPageProps) {
  const go = useApp((s) => s.go);
  const back = useApp((s) => s.back);
  const [detail, setDetail] = useState<DetailResponse | null>(null);
  const [recs, setRecs] = useState<MBSubject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [altDubs, setAltDubs] = useState<AltDub[]>([]);
  const [altDubsLoading, setAltDubsLoading] = useState(false);
  const [activeAltDub, setActiveAltDub] = useState<AltDub | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setDetail(null);
    setRecs([]);
    setAltDubs([]);
    setActiveAltDub(null);
    (async () => {
      try {
        // Fetch detail + recommendations in parallel. Use safeJson so
        // that an empty or invalid response body doesn't throw an
        // unhandled "Unexpected end of JSON input" error.
        const [d, r] = await Promise.all([
          safeJson<DetailResponse>(
            await fetch(`/api/detail?subjectId=${subjectId}`),
            "Failed to load title details"
          ),
          safeJson<RecResponse>(
            await fetch(
              `/api/recommendations?subjectId=${subjectId}&subjectType=${subjectType}`
            ),
            "Failed to load recommendations"
          ),
        ]);
        if (cancelled) return;
        if (d.code !== 0 || !d.data) {
          setError(d.message || "This title could not be loaded.");
          return;
        }
        setDetail(d);
        setRecs(r?.data?.items ?? []);
      } catch (e) {
        if (!cancelled) {
          setError((e as Error).message || "Failed to load title.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [subjectId, subjectType]);

  // Discover verified full-length alternate dubs (e.g. Hindi, Spanish, 1080p)
  // from Internet Archive for movies so titles missing dubs on MovieBox01
  // still have selectable audio tracks.
  const loadedTitle = detail?.data?.subject?.title || "";
  const loadedYear = detail?.data?.subject?.releaseDate?.slice(0, 4) || "";
  const loadedDuration = detail?.data?.subject?.duration || 0;
  const loadedType = detail?.data?.subject?.subjectType ?? subjectType;
  useEffect(() => {
    if (!loadedTitle || loadedType === 2) return;
    let cancelled = false;
    (async () => {
      setAltDubsLoading(true);
      try {
        const qs = new URLSearchParams({
          title: loadedTitle,
          year: loadedYear,
          duration: String(loadedDuration),
          subjectType: String(loadedType),
        });
        const res = await fetch(`/api/alt-dubs?${qs.toString()}`);
        const json = await safeJson<{ code: number; data?: { dubs: AltDub[] } }>(
          res,
          "Failed to search alternate dubs"
        );
        if (!cancelled && json.code === 0 && Array.isArray(json.data?.dubs)) {
          setAltDubs(json.data.dubs);
        }
      } catch {
        // non-fatal
      } finally {
        if (!cancelled) setAltDubsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadedTitle, loadedYear, loadedDuration, loadedType]);

  if (loading || (!detail && !error)) {
    return (
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-10 py-6">
        <Skeleton className="h-8 w-24 mb-6" />
        <div className="grid lg:grid-cols-3 gap-6">
          <Skeleton className="aspect-video lg:col-span-2 rounded-xl" />
          <Skeleton className="aspect-[2/3] rounded-xl" />
        </div>
        <Skeleton className="h-6 w-48 mt-8 mb-4" />
        <Skeleton className="h-4 w-full mb-2" />
        <Skeleton className="h-4 w-3/4 mb-2" />
        <Skeleton className="h-4 w-2/3" />
      </div>
    );
  }

  if (error || !detail?.data) {
    return (
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-10 py-6">
        <Button
          variant="ghost"
          size="sm"
          onClick={back}
          className="mb-4 -ml-2 text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="h-4 w-4" />
          Back
        </Button>
        <div className="flex flex-col items-center justify-center gap-3 py-20 text-center">
          <AlertCircle className="h-10 w-10 text-destructive" />
          <p className="text-sm text-foreground max-w-md">
            {error || "This title could not be loaded. It may have been removed or is temporarily unavailable."}
          </p>
          <Button size="sm" variant="outline" onClick={() => go({ kind: "home" })}>
            Back to Home
          </Button>
        </div>
      </div>
    );
  }

  const subject = detail.data.subject;
  const stars = detail.data.stars || [];
  const seasons = detail.data.resource?.seasons || [];
  const trailerUrl = subject.trailer?.videoAddress?.url;
  const dubs: MBDub[] = subject.dubs || [];
  const subtitles = subject.subtitles || "";

  const year = subject.releaseDate?.slice(0, 4) || "";
  const duration = formatDuration(subject.duration);
  const genres = (subject.genre || "").split(",").filter(Boolean);
  // Deduplicate by staffId (some titles return the same person twice) and
  // use a stable composite key when rendering so React never sees two
  // children with the same key.
  const directors = stars
    .filter((s) => s.staffType === 2)
    .filter((s, i, arr) => arr.findIndex((x) => x.staffId === s.staffId) === i)
    .slice(0, 3);
  const actors = stars
    .filter((s) => s.staffType === 1)
    .filter((s, i, arr) => arr.findIndex((x) => x.staffId === s.staffId) === i)
    .slice(0, 12);
  const rating = subject.imdbRatingValue;

  return (
    <div className="mx-auto max-w-6xl px-3 sm:px-6 lg:px-10 py-6 pb-16 min-w-0">
      {/* Back button */}
      <Button
        variant="ghost"
        size="sm"
        onClick={back}
        className="mb-4 -ml-2 text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="h-4 w-4" />
        Back
      </Button>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-8 min-w-0">
        {/* Player column (2/3 width on desktop) */}
        <div className="lg:col-span-2 min-w-0 space-y-4">
          <VideoPlayer
            subjectId={subjectId}
            detailPath={subject.detailPath || ""}
            subjectType={subject.subjectType}
            seasons={seasons}
            trailerUrl={trailerUrl}
            posterUrl={subject.cover?.url}
            title={subject.title}
            year={year}
            dubs={dubs}
            subtitles={subtitles}
            overrideStream={
              activeAltDub
                ? {
                    id: activeAltDub.id,
                    url: activeAltDub.url,
                    label: `${activeAltDub.lanName} (${activeAltDub.qualityLabel})`,
                    qualityLabel: activeAltDub.qualityLabel,
                    durationSec: activeAltDub.durationSec,
                  }
                : null
            }
          />

          {/* Prominent Audio / Dubbed Language Switcher */}
          <DubLanguageBar
            dubs={dubs}
            activeSubjectId={subjectId}
            subjectType={subject.subjectType}
            altDubs={altDubs}
            altDubsLoading={altDubsLoading}
            activeAltDubId={activeAltDub?.id || null}
            onSelect={(dub) => {
              setActiveAltDub(null);
              if (dub.subjectId === subjectId) return;
              go({
                kind: "detail",
                subjectId: dub.subjectId,
                subjectType: subject.subjectType,
              });
            }}
            onSelectAlt={(alt) => setActiveAltDub(alt)}
            onSelectPrimary={() => setActiveAltDub(null)}
          />
        </div>

        {/* Info column */}
        <div className="space-y-5">
          {/* Poster + meta */}
          <div className="flex gap-4">
            {subject.cover?.url && (
              <div className="shrink-0 w-28 sm:w-36">
                <img
                  src={subject.cover.url}
                  alt={subject.title}
                  className="w-full aspect-[2/3] object-cover rounded-lg ring-1 ring-border"
                />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight leading-tight">
                {subject.title}
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <Badge variant="secondary" className="text-[10px]">
                    {subjectTypeLabel(subject.subjectType)}
                  </Badge>
                </span>
                {year && (
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3 w-3" />
                    {year}
                  </span>
                )}
                {duration && (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {duration}
                  </span>
                )}
              </div>

              {rating && (
                <div className="mt-3 flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-md bg-primary/15 text-primary px-2 py-1 text-sm font-bold">
                    <Star className="h-3.5 w-3.5 fill-current" />
                    {rating}
                  </span>
                  {subject.imdbRatingCount ? (
                    <span className="text-xs text-muted-foreground">
                      ({subject.imdbRatingCount.toLocaleString()} votes)
                    </span>
                  ) : null}
                </div>
              )}

              {genres.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {genres.map((g) => (
                    <Badge
                      key={g}
                      variant="outline"
                      className="cursor-pointer hover:border-primary hover:text-primary"
                      onClick={() =>
                        go({
                          kind: "browse",
                          subjectType: 0,
                          genre: g,
                          title: g,
                        })
                      }
                    >
                      {g}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Description */}
          {subject.description && (
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                Overview
              </h2>
              <p className="text-sm text-foreground/85 leading-relaxed">
                {subject.description}
              </p>
            </div>
          )}

          {/* Country */}
          {subject.countryName && (
            <div className="flex items-center gap-2 text-sm">
              <Globe className="h-4 w-4 text-muted-foreground" />
              <span className="text-muted-foreground">Country:</span>
              <span className="text-foreground">{subject.countryName}</span>
            </div>
          )}

          {/* Subtitles */}
          {subject.subtitles && (
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                Subtitles
              </h2>
              <div className="flex flex-wrap gap-1.5">
                {subject.subtitles
                  .split(",")
                  .filter(Boolean)
                  .map((s) => (
                    <Badge
                      key={s}
                      variant="outline"
                      className="text-[10px] font-normal"
                    >
                      {s}
                    </Badge>
                  ))}
              </div>
            </div>
          )}

          {/* Director(s) */}
          {directors.length > 0 && (
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                Director{directors.length > 1 ? "s" : ""}
              </h2>
              <div className="flex flex-wrap gap-2">
                {directors.map((d, i) => (
                  <span key={`${d.staffId}-${i}`} className="text-sm text-foreground">
                    {d.name}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Cast */}
          {actors.length > 0 && (
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">
                Cast
              </h2>
              <div className="flex gap-3 overflow-x-auto no-scrollbar pb-2">
                {actors.map((a, i) => (
                  <div key={`${a.staffId}-${i}`} className="shrink-0 w-16 text-center">
                    <div className="w-16 h-16 rounded-full overflow-hidden bg-card ring-1 ring-border">
                      {a.avatarUrl ? (
                        <img
                          src={a.avatarUrl}
                          alt={a.name}
                          className="w-full h-full object-cover"
                          loading="lazy"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-xs text-muted-foreground">
                          {a.name.charAt(0)}
                        </div>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] font-medium text-foreground line-clamp-1">
                      {a.name}
                    </p>
                    {a.character && (
                      <p className="text-[10px] text-muted-foreground line-clamp-1">
                        {a.character}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Source attribution */}
          {detail.data.resource?.source && (
            <div className="pt-3 border-t border-border">
              <p className="text-[11px] text-muted-foreground">
                Source: {detail.data.resource.source}
                {detail.data.resource.uploadBy &&
                  ` • Uploaded by ${detail.data.resource.uploadBy}`}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Recommendations */}
      {recs.length > 1 && (
        <section className="mt-12">
          <h2 className="text-lg sm:text-xl font-bold tracking-tight mb-4">
            You Might Also Like
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 sm:gap-4">
            {recs
              .filter((r) => r.subjectId !== subjectId)
              .filter(
                (r, i, arr) =>
                  arr.findIndex((x) => x.subjectId === r.subjectId) === i
              )
              .slice(0, 12)
              .map((s, i) => (
                <MovieCard key={`${s.subjectId}-${i}`} subject={s} index={i} />
              ))}
          </div>
        </section>
      )}
    </div>
  );
}

const DUB_ENGLISH_NAMES: Record<string, string> = {
  en: "English",
  hi: "Hindi",
  ta: "Tamil",
  te: "Telugu",
  ml: "Malayalam",
  kn: "Kannada",
  mr: "Marathi",
  pa: "Punjabi",
  bn: "Bengali",
  ur: "Urdu",
  es: "Spanish",
  esla: "Spanish (Latino)",
  fr: "French",
  pt: "Portuguese",
  ptbr: "Portuguese (BR)",
  ru: "Russian",
  ar: "Arabic",
  id: "Indonesian",
  in_id: "Indonesian",
  tl: "Tagalog",
  fil: "Filipino",
  ja: "Japanese",
  ko: "Korean",
  zh: "Chinese",
  zht: "Chinese (Trad)",
  de: "German",
  it: "Italian",
  tr: "Turkish",
  vi: "Vietnamese",
  th: "Thai",
  ms: "Malay",
  ku: "Kurdish",
  fa: "Persian",
  pl: "Polish",
  nl: "Dutch",
  uk: "Ukrainian",
  ro: "Romanian",
  und: "Original",
};

function formatDubLabel(d: MBDub): string {
  const code = (d.lanCode || "").toLowerCase();
  const base = DUB_ENGLISH_NAMES[code] || d.lanName.replace(/\s*(dub|sub)$/i, "");
  if (d.original) return `${base} (Original)`;
  return base;
}

function DubLanguageBar({
  dubs,
  activeSubjectId,
  subjectType,
  altDubs,
  altDubsLoading,
  activeAltDubId,
  onSelect,
  onSelectAlt,
  onSelectPrimary,
}: {
  dubs: MBDub[];
  activeSubjectId: string;
  subjectType: number;
  altDubs: AltDub[];
  altDubsLoading: boolean;
  activeAltDubId: string | null;
  onSelect: (dub: MBDub) => void;
  onSelectAlt: (alt: AltDub) => void;
  onSelectPrimary: () => void;
}) {
  const audioDubs = dubs.filter((d) => d.type === 0);
  const subEditions = dubs.filter((d) => d.type !== 0);

  if (dubs.length === 0 && altDubs.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-card/60 px-4 py-3 flex items-center gap-2 text-xs text-muted-foreground">
        <Languages className="h-4 w-4 shrink-0" />
        <span>
          {altDubsLoading
            ? "Checking MovieBox01 & Archive.org for additional dubbed audio tracks…"
            : `Only the original audio track is currently listed for this ${
                subjectType === 2 ? "series" : "movie"
              }. Use the CC button in the player for subtitles & auto-translation.`}
        </span>
      </div>
    );
  }

  return (
    <section
      aria-label="Audio and dubbed languages"
      className="rounded-xl border border-border bg-card/80 p-4 space-y-3"
    >
      {audioDubs.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-foreground">
              <Languages className="h-4 w-4 text-primary" />
              Audio / Dubbed Languages ({audioDubs.length})
            </h2>
            <span className="text-[11px] text-muted-foreground">
              Click any language to switch dub
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {[...audioDubs]
              .sort((a, b) => {
                const rank = (d: MBDub) => {
                  const c = (d.lanCode || "").toLowerCase();
                  if (d.subjectId === activeSubjectId) return -1;
                  if (c === "en") return 0;
                  if (c === "hi") return 1;
                  if (c === "es" || c === "esla") return 2;
                  if (c === "ta" || c === "te") return 3;
                  if (c === "fr" || c === "pt" || c === "ptbr") return 4;
                  if (d.original) return 5;
                  return 6;
                };
                return rank(a) - rank(b) || a.lanName.localeCompare(b.lanName);
              })
              .map((d) => {
                const active = !activeAltDubId && d.subjectId === activeSubjectId;
                return (
                  <button
                    key={d.subjectId}
                    type="button"
                    onClick={() => onSelect(d)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-all ${
                      active
                        ? "border-primary bg-primary text-primary-foreground shadow-sm"
                        : "border-border bg-secondary/60 text-foreground hover:border-primary hover:bg-primary/10 hover:text-primary"
                    }`}
                  >
                    {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                    <span>{formatDubLabel(d)}</span>
                  </button>
                );
              })}
          </div>
        </div>
      )}

      {altDubs.length > 0 && (
        <div
          className={`space-y-2 ${
            audioDubs.length > 0 ? "border-t border-border/60 pt-3" : ""
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-foreground">
              <Languages className="h-4 w-4 text-primary" />
              {audioDubs.length > 0
                ? `More Dubs & HD Mirrors (${altDubs.length})`
                : `Available Dubs & HD Mirrors (${altDubs.length + 1})`}
            </h2>
            <span className="text-[11px] text-muted-foreground">
              Via Archive.org • plays directly in player
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {audioDubs.length === 0 && (
              <button
                type="button"
                onClick={onSelectPrimary}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-all ${
                  !activeAltDubId
                    ? "border-primary bg-primary text-primary-foreground shadow-sm"
                    : "border-border bg-secondary/60 text-foreground hover:border-primary hover:bg-primary/10 hover:text-primary"
                }`}
              >
                {!activeAltDubId && <Check className="h-3.5 w-3.5 shrink-0" />}
                <span>Original (MovieBox)</span>
              </button>
            )}
            {altDubs.map((alt) => {
              const active = activeAltDubId === alt.id;
              return (
                <button
                  key={alt.id}
                  type="button"
                  onClick={() => onSelectAlt(alt)}
                  title={`${alt.title} (${alt.qualityLabel})`}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-all ${
                    active
                      ? "border-primary bg-primary text-primary-foreground shadow-sm"
                      : "border-border bg-secondary/60 text-foreground hover:border-primary hover:bg-primary/10 hover:text-primary"
                  }`}
                >
                  {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                  <span>
                    {alt.lanName}
                    {alt.qualityLabel ? ` (${alt.qualityLabel})` : ""}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {subEditions.length > 0 && (
        <div className="space-y-2 border-t border-border/60 pt-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Subbed Editions ({subEditions.length})
          </p>
          <div className="flex flex-wrap gap-1.5">
            {subEditions.map((d) => {
              const active = !activeAltDubId && d.subjectId === activeSubjectId;
              return (
                <button
                  key={d.subjectId}
                  type="button"
                  onClick={() => onSelect(d)}
                  className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    active
                      ? "border-primary bg-primary/20 text-primary"
                      : "border-border bg-background/60 text-muted-foreground hover:border-primary hover:text-foreground"
                  }`}
                >
                  {active && <Check className="h-3 w-3 shrink-0" />}
                  <span>{formatDubLabel(d)} Sub</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
