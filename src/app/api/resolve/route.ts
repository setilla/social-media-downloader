import { NextRequest, NextResponse } from "next/server";
import { detectPlatform } from "@/lib/detect";
import { resolveMedia } from "@/lib/providers";
import { UserError } from "@/lib/types";

export const runtime = "nodejs";

const hits = new Map<string, number[]>();
function limited(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > 30;
}

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (limited(ip)) return NextResponse.json({ error: "Too many requests. Try again in a minute." }, { status: 429 });
  const body = (await req.json().catch(() => null)) as { url?: string } | null;
  const d = detectPlatform(body?.url ?? "");
  if (!d) return NextResponse.json({ error: "That doesn’t look like a link." }, { status: 400 });
  if (!d.platform) return NextResponse.json({ error: "This site isn’t supported yet." }, { status: 422 });
  try {
    return NextResponse.json(await resolveMedia(d.platform, d.url));
  } catch (e) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: 422 });
    console.error(e);
    return NextResponse.json({ error: "Something went wrong while reading that link." }, { status: 500 });
  }
}
