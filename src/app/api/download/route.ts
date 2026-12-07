import { NextRequest } from "next/server";
import { safeFetch, UA } from "@/lib/security";
import { UserError } from "@/lib/types";

export const runtime = "nodejs";

const MAX = Number(process.env.MAX_DOWNLOAD_MB ?? 300) * 1024 * 1024;
const ALLOWED = /^(image|video|audio)\/|^application\/(pdf|octet-stream|zip|ogg)/i;

// Streams a public media file with Content-Disposition: attachment so the browser saves it
// instead of playing it. Size-capped, content-type allow-listed, SSRF-guarded.
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const target = sp.get("url");
  if (!target) return new Response("Missing url", { status: 400 });
  try {
    const up = await safeFetch(target, { headers: { "user-agent": UA }, signal: req.signal });
    if (!up.ok || !up.body) return new Response("The source didn’t return a file.", { status: 502 });
    const type = up.headers.get("content-type") ?? "application/octet-stream";
    if (!ALLOWED.test(type)) return new Response("Unsupported file type.", { status: 415 });
    const len = Number(up.headers.get("content-length") ?? 0);
    if (len > MAX) return new Response("File too large.", { status: 413 });
    const name = (sp.get("name") || new URL(target).pathname.split("/").pop() || "download").replace(/[^\w.\- ]+/g, "_").slice(0, 120);
    let n = 0;
    const cap = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, ctl) { n += chunk.length; n > MAX ? ctl.error(new Error("too large")) : ctl.enqueue(chunk); },
    });
    return new Response(up.body.pipeThrough(cap), {
      headers: {
        "content-type": type,
        ...(len ? { "content-length": String(len) } : {}),
        "content-disposition": `attachment; filename="${name}"; filename*=UTF-8''${encodeURIComponent(name)}`,
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    return new Response(e instanceof UserError ? e.message : "Download failed.", { status: 400 });
  }
}
