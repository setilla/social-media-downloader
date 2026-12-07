# Ferry

Paste a link → the app detects the site → shows what you can save. Next.js 15 (App Router) + React 19 + TypeScript + Tailwind 4.

```bash
npm install
npm run dev     # http://localhost:3000
```

Env (optional): `MAX_DOWNLOAD_MB` (default 300).

Enable or disable supported platforms in `src/config/platforms.ts` by editing
the `ENABLED_PLATFORMS` array. For example, use `["youtube", "spotify"]` to
allow only YouTube and Spotify.

## How it works
- `src/lib/detect.ts`: URL → platform. Runs in the browser (instant chip) and on the server; the shared allowlist is `src/config/platforms.ts`.
- `src/lib/providers.ts`: one function per platform, all returning the same `MediaInfo`. To add a site: add its hosts in `detect.ts`, write a provider, add a `case` in `resolveMedia`.
- `POST /api/resolve`: detect, resolve metadata, rate-limit (30/min/IP, in-memory).
- `GET /api/download`: streams public files as attachments. Size cap, content-type allow-list, SSRF guard (DNS + every redirect hop).

## Production notes
- The in-memory rate limiter resets per instance; use Redis/Upstash when running several instances.
- `/api/download` proxies bytes through your server. On Vercel that costs bandwidth and hits function limits; on a VPS/Docker it’s fine.
- The DNS check can’t fully prevent DNS-rebinding; run the container with egress rules that block private ranges.
- Platforms without a free download API (YouTube, Spotify, TikTok…) only give metadata and cover art here, on purpose.
