import { NextResponse } from "next/server";
import { getMB01Trending } from "@/lib/moviebox01";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const data = await getMB01Trending();
    return NextResponse.json({ ...data, source: "moviebox01.com" });
  } catch (e) {
    return NextResponse.json(
      { code: 500, source: "moviebox01.com", message: (e as Error).message },
      { status: 500 }
    );
  }
}
