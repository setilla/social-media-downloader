// Client-safe: runs in the browser for instant feedback and on the server for validation.
import { ENABLED_PLATFORMS } from "@/config/platforms";

export type PlatformId =
  | "youtube"
  | "vimeo"
  | "soundcloud"
  | "spotify"
  | "tiktok"
  | "reddit"
  | "bluesky"
  | "archive"
  | "wikimedia"
  | "direct";

export const PLATFORMS: Record<PlatformId, { name: string; offers: string }> = {
  youtube: { name: "YouTube", offers: "Cover image" },
  vimeo: { name: "Vimeo", offers: "Cover image" },
  soundcloud: { name: "SoundCloud", offers: "Cover image" },
  spotify: { name: "Spotify", offers: "Cover image" },
  tiktok: { name: "TikTok", offers: "Cover image" },
  reddit: { name: "Reddit", offers: "Images, videos, GIFs" },
  bluesky: { name: "Bluesky", offers: "Images, video stream" },
  archive: { name: "Internet Archive", offers: "Original files" },
  wikimedia: {
    name: "Wikimedia Commons",
    offers: "Original and resized files",
  },
  direct: { name: "Direct file link", offers: "MP4, MP3, JPG, PDF and more" },
};

const enabledPlatforms = new Set<PlatformId>(ENABLED_PLATFORMS);

const HOSTS: [PlatformId, string[]][] = [
  ["youtube", ["youtube.com", "youtu.be"]],
  ["vimeo", ["vimeo.com"]],
  ["soundcloud", ["soundcloud.com"]],
  ["spotify", ["open.spotify.com"]],
  ["tiktok", ["tiktok.com"]],
  ["reddit", ["reddit.com"]],
  ["bluesky", ["bsky.app"]],
  ["archive", ["archive.org"]],
  ["wikimedia", ["commons.wikimedia.org"]],
];
const MEDIA_EXT =
  /\.(mp4|webm|mov|mkv|mp3|m4a|wav|ogg|flac|jpe?g|png|gif|webp|avif|pdf|zip)$/i;

/** Returns null when the text isn't a URL; platform is null when it's a URL we don't support. */
export function detectPlatform(
  raw: string,
): { platform: PlatformId | null; url: string } | null {
  const s = raw.trim();
  if (!s || /\s/.test(s)) return null;
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  if (!u.hostname.includes(".")) return null;
  const host = u.hostname.toLowerCase();
  for (const [id, hosts] of HOSTS)
    if (hosts.some((h) => host === h || host.endsWith(`.${h}`)))
      return {
        platform: enabledPlatforms.has(id) ? id : null,
        url: u.toString(),
      };
  if (MEDIA_EXT.test(u.pathname))
    return {
      platform: enabledPlatforms.has("direct") ? "direct" : null,
      url: u.toString(),
    };
  return { platform: null, url: u.toString() };
}
