import { NextRequest, NextResponse } from "next/server";
import { getArchivePlayData } from "@/lib/sources";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export interface AltDubItem {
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

interface ArchiveDoc {
  identifier: string;
  title?: string;
  language?: string | string[];
  description?: string | string[];
  subject?: string | string[];
}

const cache = new Map<string, { at: number; data: AltDubItem[] }>();
const TTL_MS = 10 * 60 * 1000;

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "that",
  "this",
  "movie",
  "film",
  "part",
  "vol",
  "eiga",
  "gekijouban",
  "no",
  "wa",
  "ga",
  "wo",
  "ni",
  "de",
  "to",
  "of",
  "in",
  "on",
  "at",
  "by",
  "an",
  "a",
]);

const SKIP_PATTERN =
  /\b(ost|soundtrack|music video|song|trailer|teaser|preview|opening|ending|credit|interview|amv|gameplay|roblox|minecraft|react|review|clip|shorts?)\b/i;

const NSFW_PATTERN =
  /\b(xxx|porn|hentai|erotic|nsfw|adult|sex|nude|nudity)\b/i;

function normalizeText(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/kureyon/g, "crayon")
    .replace(/shin\s*chan/g, "shinchan")
    .replace(/hendarando/g, "henderland")
    .replace(/daib[ou]ken/g, "adventure")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(raw: string): string[] {
  return normalizeText(raw)
    .split(" ")
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

function detectLanguage(doc: ArchiveDoc, streamName: string): { lanCode: string; lanName: string } {
  const rawLang = Array.isArray(doc.language)
    ? doc.language.join(" ")
    : doc.language || "";
  const rawDesc = Array.isArray(doc.description)
    ? doc.description.join(" ")
    : doc.description || "";
  const langLower = rawLang.toLowerCase();
  const hay = `${doc.title || ""} ${streamName} ${rawDesc}`.toLowerCase();

  const rules: Array<{ code: string; name: string; langRe: RegExp; textRe: RegExp }> = [
    { code: "hi", name: "Hindi", langRe: /\b(hin|hindi)\b/, textRe: /\b(hindi|hin|raretoonsindia|sony\s*yay)\b/ },
    { code: "ta", name: "Tamil", langRe: /\b(tam|tamil)\b/, textRe: /\b(tamil)\b/ },
    { code: "te", name: "Telugu", langRe: /\b(tel|telugu)\b/, textRe: /\b(telugu)\b/ },
    { code: "ml", name: "Malayalam", langRe: /\b(mal|malayalam)\b/, textRe: /\b(malayalam)\b/ },
    { code: "kn", name: "Kannada", langRe: /\b(kan|kannada)\b/, textRe: /\b(kannada)\b/ },
    { code: "bn", name: "Bengali", langRe: /\b(ben|bengali|bangla)\b/, textRe: /\b(bengali|bangla)\b/ },
    { code: "es", name: "Spanish", langRe: /\b(spa|es|spanish|castellano|latino|cat)\b/, textRe: /\b(spanish|castellano|latino|espanol|aventuras)\b/ },
    { code: "ja", name: "Japanese", langRe: /\b(jpn|ja|japanese)\b/, textRe: /\b(japanese|jpn|eng\s*sub)\b/ },
    { code: "en", name: "English", langRe: /\b(eng|en|english)\b/, textRe: /\b(english\s*dub|eng\s*dub|funimation)\b/ },
    { code: "id", name: "Indonesian", langRe: /\b(ind|id|indonesian)\b/, textRe: /\b(indonesia|indonesian|dub\s*indo)\b/ },
    { code: "ko", name: "Korean", langRe: /\b(kor|ko|korean)\b/, textRe: /\b(korean|mbc\s*dub)\b/ },
    { code: "zh", name: "Chinese", langRe: /\b(chi|zho|zh|chinese|mandarin|cantonese)\b/, textRe: /\b(chinese|mandarin|cantonese)\b/ },
    { code: "fr", name: "French", langRe: /\b(fre|fra|fr|french)\b/, textRe: /\b(french|vf|francais)\b/ },
    { code: "pt", name: "Portuguese", langRe: /\b(por|pt|portuguese)\b/, textRe: /\b(portuguese|dublado|pt-?br)\b/ },
    { code: "ru", name: "Russian", langRe: /\b(rus|ru|russian)\b/, textRe: /\b(russian)\b/ },
    { code: "ar", name: "Arabic", langRe: /\b(ara|ar|arabic)\b/, textRe: /\b(arabic)\b/ },
  ];

  // Prioritize explicit Archive.org language metadata first.
  if (langLower) {
    for (const r of rules) {
      if (r.langRe.test(langLower)) return { lanCode: r.code, lanName: r.name };
    }
  }
  // Then inspect title / filename / description.
  for (const r of rules) {
    if (r.textRe.test(hay)) return { lanCode: r.code, lanName: r.name };
  }
  return { lanCode: "und", lanName: rawLang ? rawLang.toUpperCase().slice(0, 12) : "Alt Audio" };
}

async function fetchAnilistAliases(title: string): Promise<string[]> {
  try {
    const clean = title.replace(/\s*\[[^\]]*\]\s*/g, "").trim();
    const res = await fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        query: `query ($search: String) {
          Page(page: 1, perPage: 3) {
            media(search: $search, type: ANIME, format: MOVIE) {
              title { romaji english }
              synonyms
            }
          }
        }`,
        variables: { search: clean },
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      data?: {
        Page?: {
          media?: Array<{
            title?: { romaji?: string; english?: string };
            synonyms?: string[];
          }>;
        };
      };
    };
    const aliases: string[] = [];
    for (const m of json.data?.Page?.media || []) {
      if (m.title?.english) aliases.push(m.title.english);
      if (m.title?.romaji) aliases.push(m.title.romaji);
      for (const s of m.synonyms || []) {
        if (s && /^[a-z0-9\s:'.,!?()-]+$/i.test(s)) aliases.push(s);
      }
    }
    return aliases.slice(0, 8);
  } catch {
    return [];
  }
}

async function searchArchiveCandidates(
  allTitles: string[],
  year: string
): Promise<ArchiveDoc[]> {
  const tokenSet = new Set<string>();
  for (const t of allTitles) {
    for (const tok of tokenize(t)) tokenSet.add(tok);
  }

  // Pick the most distinctive (longest) tokens to avoid noisy matches.
  const distinct = Array.from(tokenSet).sort((a, b) => b.length - a.length);
  const queries: string[] = [];

  if (distinct.length > 0 && distinct[0].length >= 6) {
    queries.push(`(${distinct[0]}) AND mediatype:movies`);
  }
  const primaryNorm = normalizeText(allTitles[0] || "");
  if (primaryNorm) {
    const words = primaryNorm.split(" ").filter((w) => w.length >= 3 && !STOP_WORDS.has(w)).slice(0, 4);
    if (words.length >= 2) {
      const q = words.map((w) => `title:${w}`).join(" AND ");
      queries.push(`(${q})${year ? ` AND year:${year}` : ""} AND mediatype:movies`);
      if (year) {
        queries.push(`(${q}) AND mediatype:movies`);
      }
    }
  }
  for (const alt of allTitles.slice(1, 3)) {
    const words = tokenize(alt).slice(0, 4);
    if (words.length >= 2) {
      queries.push(`(${words.map((w) => `title:${w}`).join(" AND ")}) AND mediatype:movies`);
    }
  }

  const uniqueQueries = Array.from(new Set(queries)).slice(0, 4);
  if (uniqueQueries.length === 0) return [];

  const results = await Promise.allSettled(
    uniqueQueries.map(async (q) => {
      const url =
        `https://archive.org/advancedsearch.php?q=${encodeURIComponent(q)}` +
        `&fl[]=identifier&fl[]=title&fl[]=language&fl[]=description&fl[]=subject` +
        `&rows=12&output=json`;
      const res = await fetch(url, {
        headers: { "User-Agent": "CineStream/2.0" },
        cache: "no-store",
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) return [] as ArchiveDoc[];
      const json = (await res.json()) as { response?: { docs?: ArchiveDoc[] } };
      return json.response?.docs || [];
    })
  );

  const byId = new Map<string, ArchiveDoc>();
  for (const r of results) {
    if (r.status !== "fulfilled") continue;
    for (const doc of r.value) {
      if (!doc.identifier || byId.has(doc.identifier)) continue;
      const metaStr = `${doc.title || ""} ${doc.identifier} ${
        Array.isArray(doc.subject) ? doc.subject.join(" ") : doc.subject || ""
      }`;
      if (SKIP_PATTERN.test(metaStr) || NSFW_PATTERN.test(metaStr)) continue;
      byId.set(doc.identifier, doc);
    }
  }

  // Score docs by token overlap against our title + alias tokens.
  const scored = Array.from(byId.values())
    .map((doc) => {
      const hay = normalizeText(`${doc.title || ""} ${doc.identifier} ${
        Array.isArray(doc.description) ? doc.description.join(" ") : doc.description || ""
      }`);
      let hits = 0;
      for (const tok of distinct.slice(0, 8)) {
        if (hay.includes(tok)) hits += tok.length >= 7 ? 3 : 1;
      }
      return { doc, hits };
    })
    .filter((x) => x.hits >= 2)
    .sort((a, b) => b.hits - a.hits);

  return scored.slice(0, 8).map((x) => x.doc);
}

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const rawTitle = (sp.get("title") || "").replace(/\s*\[[^\]]*\]\s*/g, "").trim();
    const year = (sp.get("year") || "").trim().slice(0, 4);
    const durationSec = Number(sp.get("duration") || "0") || 0;
    const subjectType = Number(sp.get("subjectType") || "1") || 1;

    if (!rawTitle) {
      return NextResponse.json(
        { code: 400, message: "title is required" },
        { status: 400 }
      );
    }
    // Only auto-match full-length movies (series episodes need episode-level matching).
    if (subjectType === 2) {
      return NextResponse.json({ code: 0, source: "archive.org", data: { dubs: [] } });
    }

    const cacheKey = `alt-dubs:v1:${normalizeText(rawTitle)}:${year}:${Math.round(durationSec / 60)}`;
    const hit = cache.get(cacheKey);
    if (hit && Date.now() - hit.at < TTL_MS) {
      return NextResponse.json({ code: 0, source: "archive.org", data: { dubs: hit.data } });
    }

    const aliases = await fetchAnilistAliases(rawTitle);
    const allTitles = Array.from(new Set([rawTitle, ...aliases]));
    const candidates = await searchArchiveCandidates(allTitles, year);

    const resolved = await Promise.allSettled(
      candidates.map(async (doc) => {
        const play = await getArchivePlayData(doc.identifier);
        if (!play || play.streams.length === 0) return null;
        const bestStream = play.streams[0];
        const dur = bestStream.durationSec || 0;

        // Verify duration matches a real full-length movie (reject clips/OSTs).
        if (durationSec >= 1800) {
          if (dur <= 0 || dur < durationSec * 0.85 || dur > durationSec * 1.25) {
            return null;
          }
        } else if (dur > 0 && dur < 1800) {
          return null;
        }

        const { lanCode, lanName } = detectLanguage(doc, bestStream.name);
        return {
          id: `arch-${doc.identifier}`,
          identifier: doc.identifier,
          title: doc.title || play.title,
          lanCode,
          lanName,
          url: bestStream.url,
          qualityLabel: bestStream.qualityLabel || "480p",
          durationSec: dur,
          sizeBytes: bestStream.sizeBytes || 0,
          pageUrl: play.pageUrl,
          source: "archive.org" as const,
        } satisfies AltDubItem;
      })
    );

    const rawDubs: AltDubItem[] = [];
    for (const r of resolved) {
      if (r.status === "fulfilled" && r.value) rawDubs.push(r.value);
    }

    // Deduplicate by language (preferring higher resolution / larger file),
    // while keeping known languages ahead of "und".
    const byLang = new Map<string, AltDubItem>();
    const resScore = (q: string) => {
      const m = q.match(/(\d{3,4})/);
      return m ? Number(m[1]) : 0;
    };
    for (const item of rawDubs) {
      const key = item.lanCode === "und" ? `und:${item.identifier}` : item.lanCode;
      const existing = byLang.get(key);
      if (
        !existing ||
        resScore(item.qualityLabel) > resScore(existing.qualityLabel) ||
        (resScore(item.qualityLabel) === resScore(existing.qualityLabel) &&
          item.sizeBytes > existing.sizeBytes)
      ) {
        byLang.set(key, item);
      }
    }

    const dubs = Array.from(byLang.values()).sort((a, b) => {
      const pri = (c: string) => {
        if (c === "hi") return 0;
        if (c === "en") return 1;
        if (c === "ta" || c === "te" || c === "ml" || c === "kn" || c === "bn") return 2;
        if (c === "es") return 3;
        if (c === "ja") return 4;
        if (c === "und") return 9;
        return 5;
      };
      return pri(a.lanCode) - pri(b.lanCode) || resScore(b.qualityLabel) - resScore(a.qualityLabel);
    });

    cache.set(cacheKey, { at: Date.now(), data: dubs });
    return NextResponse.json({
      code: 0,
      source: "archive.org",
      data: { dubs },
    });
  } catch (e) {
    return NextResponse.json(
      { code: 500, source: "archive.org", message: (e as Error).message },
      { status: 500 }
    );
  }
}
