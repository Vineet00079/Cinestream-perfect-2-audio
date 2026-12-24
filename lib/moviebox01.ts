/**
 * CineStream — Parallel client for https://moviebox01.com/
 *
 * Runs alongside lib/moviebox.ts to pull:
 *   - ALL audio dubs & subbed editions (extracted from moviebox01.com's Nuxt
 *     SSR payload, which preserves the complete `dubs` list even when
 *     h5.aoneroom.com/wefeed-h5-bff/web/subject/detail returns `dubs: []`)
 *   - Parallel MP4 streams & download mirrors
 *   - Embedded & caption-endpoint multi-language subtitles
 *   - Parallel home, trending, search & filter feeds
 */

import type {
  MBCaption,
  MBCaptionData,
  MBDownloadData,
  MBDub,
  MBFilterData,
  MBHomeData,
  MBSeason,
  MBTrendingData,
  FilterParams,
} from "@/lib/moviebox";

const MB01_BASE = "https://moviebox01.com";

const MB01_HEADERS: HeadersInit = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  Origin: MB01_BASE,
  Referer: `${MB01_BASE}/`,
  Accept: "application/json",
  "X-Request-Lang": "en",
  "X-Client-Info": JSON.stringify({ timezone: "Asia/Hong_Kong" }),
  "X-Source": "",
};

let mb01Token: string | null = null;
let mb01TokenExpiry = 0;

function captureMB01Token(res: Response) {
  const xUser = res.headers.get("x-user");
  if (!xUser) return;
  try {
    const parsed = JSON.parse(xUser) as { token?: string };
    if (parsed.token) {
      mb01Token = parsed.token;
      mb01TokenExpiry = Date.now() + 60 * 60 * 1000;
    }
  } catch {
    // ignore malformed header
  }
}

function mb01AuthHeaders(): HeadersInit {
  if (mb01Token && Date.now() < mb01TokenExpiry) {
    return {
      Authorization: `Bearer ${mb01Token}`,
      Cookie: `token=${mb01Token}`,
    };
  }
  return {};
}

async function mb01Fetch<T>(path: string, init?: RequestInit): Promise<T> {
  const url = path.startsWith("http") ? path : `${MB01_BASE}${path}`;
  const res = await fetch(url, {
    ...init,
    headers: {
      ...MB01_HEADERS,
      ...mb01AuthHeaders(),
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    throw new Error(`MovieBox01 HTTP ${res.status} for ${path}`);
  }
  captureMB01Token(res);
  return (await res.json()) as T;
}

export async function primeMB01Token(): Promise<void> {
  if (mb01Token && Date.now() < mb01TokenExpiry) return;
  try {
    await mb01Fetch(`/wefeed-h5api-bff/home?host=moviebox01.com`);
  } catch {
    // ignore
  }
}

const mb01Cache = new Map<string, { at: number; data: unknown }>();
const MB01_TTL_MS = 10 * 60 * 1000;

async function mb01Cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const hit = mb01Cache.get(key);
  if (hit && Date.now() - hit.at < MB01_TTL_MS) {
    return hit.data as T;
  }
  const data = await fn();
  mb01Cache.set(key, { at: Date.now(), data });
  return data;
}

function unflattenNuxt(
  arr: unknown[],
  idx: unknown,
  depth = 0,
  seen = new Set<number>()
): unknown {
  if (depth > 8) return null;
  if (typeof idx !== "number" || idx < 0 || idx >= arr.length) return idx;
  if (seen.has(idx)) return null;
  const val = arr[idx];
  if (val === null || typeof val !== "object") return val;

  const nextSeen = new Set(seen);
  nextSeen.add(idx);

  if (Array.isArray(val)) {
    if (
      val.length >= 2 &&
      (val[0] === "ShallowReactive" ||
        val[0] === "Reactive" ||
        val[0] === "Set" ||
        val[0] === "Ref")
    ) {
      return unflattenNuxt(arr, val[1], depth + 1, nextSeen);
    }
    return val.map((v) =>
      typeof v === "number" ? unflattenNuxt(arr, v, depth + 1, nextSeen) : v
    );
  }

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    out[k] =
      typeof v === "number" ? unflattenNuxt(arr, v, depth + 1, nextSeen) : v;
  }
  return out;
}

export interface MB01DubsAndMeta {
  dubs: MBDub[];
  seasons: MBSeason[];
  sourceUrl: string;
}

export async function getMB01DubsAndMeta(
  subjectId: string,
  detailPath: string
): Promise<MB01DubsAndMeta> {
  const cleanDp = detailPath.trim().replace(/^\/+|\/+$/g, "");
  const cleanId = subjectId.trim();
  if (!cleanDp || !cleanId) {
    return { dubs: [], seasons: [], sourceUrl: "" };
  }

  const cacheKey = `mb01:dubs:${cleanId}:${cleanDp}`;
  return mb01Cached(cacheKey, async () => {
    const sourceUrl = `${MB01_BASE}/movies/${encodeURIComponent(cleanDp)}?id=${encodeURIComponent(cleanId)}`;
    const res = await fetch(sourceUrl, {
      headers: {
        "User-Agent": MB01_HEADERS["User-Agent" as keyof HeadersInit] as string,
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      throw new Error(`MovieBox01 SSR HTTP ${res.status}`);
    }
    const html = await res.text();
    const match = html.match(
      /<script type="application\/json"[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/
    );
    if (!match) {
      return { dubs: [], seasons: [], sourceUrl };
    }

    const arr = JSON.parse(match[1]) as unknown[];
    if (!Array.isArray(arr)) {
      return { dubs: [], seasons: [], sourceUrl };
    }

    const dubsMap = new Map<string, MBDub>();
    for (let i = 0; i < arr.length; i++) {
      const entry = arr[i];
      if (
        entry &&
        typeof entry === "object" &&
        !Array.isArray(entry) &&
        "lanCode" in entry &&
        "subjectId" in entry &&
        "detailPath" in entry
      ) {
        const raw = unflattenNuxt(arr, i) as Partial<MBDub> | null;
        if (
          raw &&
          typeof raw.subjectId === "string" &&
          raw.subjectId &&
          typeof raw.detailPath === "string" &&
          raw.detailPath
        ) {
          const dub: MBDub = {
            subjectId: raw.subjectId,
            lanName:
              typeof raw.lanName === "string" && raw.lanName
                ? raw.lanName
                : String(raw.lanCode || "Unknown"),
            lanCode:
              typeof raw.lanCode === "string" && raw.lanCode
                ? raw.lanCode
                : "und",
            original: Boolean(raw.original),
            type: typeof raw.type === "number" ? raw.type : 0,
            detailPath: raw.detailPath,
          };
          if (!dubsMap.has(dub.subjectId)) {
            dubsMap.set(dub.subjectId, dub);
          }
        }
      }
    }

    let seasons: MBSeason[] = [];
    const resIdx = arr.findIndex(
      (e) => e && typeof e === "object" && !Array.isArray(e) && "seasons" in e
    );
    if (resIdx >= 0) {
      const resObj = unflattenNuxt(arr, resIdx) as { seasons?: MBSeason[] } | null;
      if (Array.isArray(resObj?.seasons)) {
        seasons = resObj.seasons.filter(
          (s) => s && typeof s.se === "number" && typeof s.maxEp === "number"
        );
      }
    }

    return {
      dubs: Array.from(dubsMap.values()),
      seasons,
      sourceUrl,
    };
  });
}

export function getMB01Home(): Promise<{ code: number; data: MBHomeData }> {
  return mb01Cached("mb01:home", () =>
    mb01Fetch(`/wefeed-h5api-bff/home?host=moviebox01.com`)
  );
}

export function getMB01Trending(): Promise<{
  code: number;
  data: MBTrendingData;
}> {
  return mb01Cached("mb01:trending", () =>
    mb01Fetch(`/wefeed-h5api-bff/subject/trending`)
  );
}

export async function searchMB01Subjects(
  keyword: string,
  page = 1,
  perPage = 18,
  subjectType = 0
): Promise<{ code: number; data: MBFilterData }> {
  await primeMB01Token();
  return mb01Fetch(`/wefeed-h5api-bff/subject/search`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ keyword, page, perPage, subjectType }),
  });
}

export function filterMB01Subjects(
  params: FilterParams
): Promise<{ code: number; data: MBFilterData }> {
  return mb01Fetch(`/wefeed-h5api-bff/subject/filter`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ page: 1, perPage: 18, subjectType: 0, ...params }),
  });
}

export interface MB01DownloadResponse {
  code: number;
  data: MBDownloadData & { captions?: MBCaption[] };
}

export function getMB01Downloads(
  subjectId: string,
  detailPath: string,
  se = 0,
  ep = 0
): Promise<MB01DownloadResponse> {
  const path = `/wefeed-h5api-bff/subject/download?subjectId=${encodeURIComponent(
    subjectId
  )}&se=${se}&ep=${ep}&detailPath=${encodeURIComponent(detailPath)}`;
  return mb01Fetch(path, {
    headers: {
      Referer: `${MB01_BASE}/movies/${detailPath}`,
      "Cache-Control": "no-cache, no-store",
      Pragma: "no-cache",
    },
  });
}

export function getMB01Captions(
  streamId: string,
  subjectId: string,
  detailPath: string
): Promise<{ code: number; data: MBCaptionData }> {
  const path = `/wefeed-h5api-bff/subject/caption?id=${encodeURIComponent(
    streamId
  )}&subjectId=${encodeURIComponent(subjectId)}`;
  return mb01Fetch(path, {
    headers: {
      Referer: `${MB01_BASE}/movies/${detailPath}`,
      "Cache-Control": "no-cache, no-store",
      Pragma: "no-cache",
    },
  });
}

export function mergeDubs(primary: MBDub[] = [], secondary: MBDub[] = []): MBDub[] {
  const map = new Map<string, MBDub>();
  for (const d of [...primary, ...secondary]) {
    if (!d?.subjectId) continue;
    const existing = map.get(d.subjectId);
    if (!existing) {
      map.set(d.subjectId, d);
    } else if (!existing.detailPath && d.detailPath) {
      map.set(d.subjectId, { ...existing, ...d });
    }
  }
  return Array.from(map.values());
}

export function normalizeLanCode(lan?: string): string {
  const raw = (lan || "").toLowerCase().trim();
  if (raw === "in_id" || raw === "in") return "id";
  if (raw === "tl") return "fil";
  if (raw === "zh-cn" || raw === "zh-hans" || raw === "zhs") return "zh";
  if (raw === "zh-tw" || raw === "zh-hant" || raw === "zht") return "zht";
  return raw;
}
