import type { PlatformId } from "./detect";

export interface DownloadOption {
  id: string;
  label: string;
  detail?: string;
  /** "file" is saved through /api/download; "link" opens in a new tab. */
  kind: "file" | "link";
  url: string;
  filename?: string;
}

export interface MediaInfo {
  platform: PlatformId;
  title: string;
  author?: string;
  thumbnail?: string;
  options: DownloadOption[];
  notes?: string[];
}

/** Errors safe to show to the user. */
export class UserError extends Error {}
