/* eslint-disable @typescript-eslint/no-explicit-any */
import { PLATFORMS, type PlatformId } from "./detect";
import { getJson, safeFetch } from "./security";
import { UserError, type DownloadOption, type MediaInfo } from "./types";

const slug = (s = "file") =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60) || "file";
const base = (u: string) =>
  decodeURIComponent(new URL(u).pathname.split("/").pop() || "file");
const fmtSize = (n: number) =>
  n >= 1e9
    ? `${(n / 1e9).toFixed(1)} GB`
    : n >= 1e6
      ? `${(n / 1e6).toFixed(1)} MB`
      : `${Math.max(1, Math.round(n / 1e3))} KB`;
const openLink = (p: PlatformId, url: string): DownloadOption => ({
  id: "open",
  label: `Open on ${PLATFORMS[p].name}`,
  kind: "link",
  url,
});

/* ---------- oEmbed: YouTube, Vimeo, SoundCloud, Spotify, TikTok (official, free, no key) ---------- */
const OEMBED: Partial<Record<PlatformId, string>> = {
  youtube: "https://www.youtube.com/oembed?format=json&url=",
  vimeo: "https://vimeo.com/api/oembed.json?url=",
  soundcloud: "https://soundcloud.com/oembed?format=json&url=",
  spotify: "https://open.spotify.com/oembed?url=",
  tiktok: "https://www.tiktok.com/oembed?url=",
};

async function oembed(platform: PlatformId, url: string): Promise<MediaInfo> {
  const d = await getJson<{
    title?: string;
    author_name?: string;
    thumbnail_url?: string;
  }>(OEMBED[platform] + encodeURIComponent(url)).catch(() => {
    throw new UserError(
      "Couldn’t find that item. It may be private, removed, or the link is incomplete.",
    );
  });
  let thumb = d.thumbnail_url;
  if (platform === "youtube" && thumb?.includes("hqdefault")) {
    const hi = thumb.replace("hqdefault", "maxresdefault");
    if ((await safeFetch(hi, { method: "HEAD" }).catch(() => null))?.ok)
      thumb = hi;
  }
  const options: DownloadOption[] = [];
  if (thumb)
    options.push({
      id: "thumb",
      label: "Cover image",
      detail: "JPG",
      kind: "file",
      url: thumb,
      filename: `${slug(d.title)}.jpg`,
    });
  options.push(openLink(platform, url));
  return {
    platform,
    title: d.title ?? "Untitled",
    author: d.author_name,
    thumbnail: thumb,
    options,
    notes: [
      `${PLATFORMS[platform].name} only shares details and artwork through its free API, not the media file itself.`,
    ],
  };
}

/* ---------- Reddit (public JSON; may be blocked from some server IPs) ---------- */
async function reddit(url: string): Promise<MediaInfo> {
  const u = new URL(url);
  if (!u.pathname.includes("/comments/"))
    throw new UserError("Use the full link to a specific Reddit post.");
  const api = `https://www.reddit.com${u.pathname.replace(/\/$/, "")}.json?raw_json=1`;
  const data = await getJson<any>(api).catch(() => {
    throw new UserError(
      "Reddit didn’t return this post. It may be private, or Reddit is blocking this server.",
    );
  });
  const p = data?.[0]?.data?.children?.[0]?.data;
  if (!p) throw new UserError("Couldn’t read that post.");
  const options: DownloadOption[] = [];
  const notes: string[] = [];
  const vid =
    p.media?.reddit_video?.fallback_url ??
    p.preview?.reddit_video_preview?.fallback_url;
  if (vid) {
    options.push({
      id: "video",
      label: "Video",
      detail: "MP4, no sound",
      kind: "file",
      url: String(vid).split("?")[0],
      filename: `${slug(p.title)}.mp4`,
    });
    notes.push("Reddit stores audio separately, so this video has no sound.");
  }
  if (p.is_gallery && p.media_metadata) {
    (p.gallery_data?.items ?? []).forEach((it: any, i: number) => {
      const s = p.media_metadata[it.media_id]?.s;
      if (s?.u)
        options.push({
          id: `g${i}`,
          label: `Image ${i + 1}`,
          detail: `${s.x}×${s.y}`,
          kind: "file",
          url: s.u,
          filename: base(s.u),
        });
    });
  } else if (p.post_hint === "image" && p.url) {
    options.push({
      id: "image",
      label: "Image",
      kind: "file",
      url: p.url,
      filename: base(p.url),
    });
  }
  const thumbnail =
    p.preview?.images?.[0]?.source?.url ??
    (String(p.thumbnail).startsWith("http") ? p.thumbnail : undefined);
  options.push(openLink("reddit", url));
  return {
    platform: "reddit",
    title: p.title,
    author: `u/${p.author}`,
    thumbnail,
    options,
    notes: notes.length ? notes : undefined,
  };
}

/* ---------- Bluesky (public AT Protocol API) ---------- */
async function bluesky(url: string): Promise<MediaInfo> {
  const m = new URL(url).pathname.match(/^\/profile\/([^/]+)\/post\/([^/?#]+)/);
  if (!m) throw new UserError("Use the link to a specific Bluesky post.");
  const API = "https://public.api.bsky.app/xrpc/";
  let did = m[1];
  if (!did.startsWith("did:"))
    did = (
      await getJson<{ did: string }>(
        `${API}com.atproto.identity.resolveHandle?handle=${encodeURIComponent(did)}`,
      )
    ).did;
  const uri = encodeURIComponent(`at://${did}/app.bsky.feed.post/${m[2]}`);
  const t = await getJson<any>(
    `${API}app.bsky.feed.getPostThread?depth=0&uri=${uri}`,
  ).catch(() => {
    throw new UserError(
      "Couldn’t load that post. It may be deleted or private.",
    );
  });
  const post = t.thread?.post;
  if (!post) throw new UserError("Couldn’t load that post.");
  const embed = post.embed?.media ?? post.embed;
  const options: DownloadOption[] = [];
  let thumbnail: string | undefined;
  (embed?.images ?? []).forEach((im: any, i: number) => {
    options.push({
      id: `img${i}`,
      label: `Image ${i + 1}`,
      detail: im.alt ? String(im.alt).slice(0, 60) : "JPG",
      kind: "file",
      url: im.fullsize,
      filename: `bluesky-${m[2]}-${i + 1}.jpg`,
    });
    thumbnail ??= im.thumb;
  });
  if (embed?.playlist) {
    options.push({
      id: "hls",
      label: "Video stream",
      detail: "HLS (.m3u8)",
      kind: "link",
      url: embed.playlist,
    });
    thumbnail ??= embed.thumbnail;
  }
  options.push(openLink("bluesky", url));
  return {
    platform: "bluesky",
    title: String(post.record?.text || "Bluesky post").slice(0, 120),
    author: post.author?.displayName || post.author?.handle,
    thumbnail,
    options,
    notes: embed?.playlist
      ? [
          "Bluesky serves video as an HLS stream. Open it in VLC, or convert it with ffmpeg.",
        ]
      : undefined,
  };
}

/* ---------- Internet Archive (metadata API + direct file URLs) ---------- */
async function archive(url: string): Promise<MediaInfo> {
  const m = new URL(url).pathname.match(
    /^\/(?:details|download|embed)\/([^/]+)/,
  );
  if (!m)
    throw new UserError(
      "Use a link to an Internet Archive item, like archive.org/details/…",
    );
  const id = m[1];
  const d = await getJson<any>(
    `https://archive.org/metadata/${encodeURIComponent(id)}`,
  );
  if (!d.metadata) throw new UserError("Couldn’t find that item.");
  const files: any[] = (d.files ?? []).filter(
    (f: any) =>
      f.source === "original" &&
      !/\.(xml|sqlite|torrent|json)$/i.test(f.name) &&
      !f.name.startsWith("__"),
  );
  files.sort((a, b) => Number(b.size ?? 0) - Number(a.size ?? 0));
  const options: DownloadOption[] = files.slice(0, 10).map((f, i) => ({
    id: `f${i}`,
    label: f.name.split("/").pop(),
    kind: "file",
    detail: [f.format, f.size && fmtSize(Number(f.size))]
      .filter(Boolean)
      .join(", "),
    url: `https://archive.org/download/${id}/${f.name.split("/").map(encodeURIComponent).join("/")}`,
    filename: f.name.split("/").pop(),
  }));
  options.push(openLink("archive", url));
  const pick = (v: any) => (Array.isArray(v) ? v[0] : v);
  return {
    platform: "archive",
    title: pick(d.metadata.title) ?? id,
    author: pick(d.metadata.creator),
    thumbnail: `https://archive.org/services/img/${id}`,
    options,
  };
}

/* ---------- Wikimedia Commons ---------- */
async function wikimedia(url: string): Promise<MediaInfo> {
  const m = new URL(url).pathname.match(/^\/wiki\/(File:.+)$/);
  if (!m)
    throw new UserError(
      "Use a link to a Commons file page, like …/wiki/File:Example.jpg",
    );
  const title = decodeURIComponent(m[1]);
  const d = await getJson<any>(
    `https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=1280&titles=${encodeURIComponent(title)}`,
  );
  const ii: any = (Object.values(d.query?.pages ?? {})[0] as any)
    ?.imageinfo?.[0];
  if (!ii) throw new UserError("Couldn’t find that file on Commons.");
  const isImg = String(ii.mime).startsWith("image/");
  const options: DownloadOption[] = [
    {
      id: "orig",
      label: "Original",
      detail: `${ii.width}×${ii.height}, ${fmtSize(ii.size)}`,
      kind: "file",
      url: ii.url,
      filename: base(ii.url),
    },
  ];
  if (isImg && ii.thumburl && ii.thumburl !== ii.url)
    options.push({
      id: "m",
      label: "Medium",
      detail: "1280 px wide",
      kind: "file",
      url: ii.thumburl,
      filename: base(ii.thumburl),
    });
  return {
    platform: "wikimedia",
    title: title.replace(/^File:/, "").replace(/_/g, " "),
    author:
      String(ii.extmetadata?.Artist?.value ?? "")
        .replace(/<[^>]+>/g, "")
        .trim() || undefined,
    thumbnail: isImg ? (ii.thumburl ?? ii.url) : undefined,
    options,
    notes: ["Check the license on the file page before reusing this file."],
  };
}

/* ---------- Direct media URLs ---------- */
async function direct(url: string): Promise<MediaInfo> {
  let res = await safeFetch(url, { method: "HEAD" }).catch(() => null);
  if (!res?.ok)
    res = await safeFetch(url, { headers: { range: "bytes=0-0" } }).catch(
      () => null,
    );
  if (!res || !(res.ok || res.status === 206))
    throw new UserError("Couldn’t reach that file.");
  res.body?.cancel().catch(() => {});
  const type = (res.headers.get("content-type") ?? "").split(";")[0];
  const size = Number(
    res.headers.get("content-range")?.split("/")[1] ??
      res.headers.get("content-length") ??
      0,
  );
  const name = base(url);
  return {
    platform: "direct",
    title: name,
    author: new URL(url).hostname,
    thumbnail: type.startsWith("image/") ? url : undefined,
    options: [
      {
        id: "file",
        label: "Original file",
        detail: [type, size && fmtSize(size)].filter(Boolean).join(", "),
        kind: "file",
        url,
        filename: name,
      },
    ],
  };
}

export function resolveMedia(
  platform: PlatformId,
  url: string,
): Promise<MediaInfo> {
  switch (platform) {
    case "reddit":
      return reddit(url);
    case "bluesky":
      return bluesky(url);
    case "archive":
      return archive(url);
    case "wikimedia":
      return wikimedia(url);
    case "direct":
      return direct(url);
    default:
      return oembed(platform, url);
  }
}
