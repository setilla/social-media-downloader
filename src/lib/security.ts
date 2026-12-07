import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { UserError } from "./types";

export const UA = "Ferry/0.1 (+https://github.com/your-name/ferry)";

function isPrivate(ip: string): boolean {
  const v = isIP(ip);
  if (v === 0) return true;
  if (v === 6) {
    const l = ip.toLowerCase();
    if (l === "::1" || l === "::") return true;
    if (l.startsWith("::ffff:")) return isPrivate(l.slice(7));
    return /^f[cd]/.test(l) || /^fe[89ab]/.test(l);
  }
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

/** SSRF guard: only public http(s) hosts. */
export async function assertPublicUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UserError("That doesn’t look like a valid link.");
  }
  if (!/^https?:$/.test(url.protocol))
    throw new UserError("Only http and https links are supported.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addrs = isIP(host)
    ? [{ address: host }]
    : await lookup(host, { all: true }).catch(() => {
        throw new UserError("Couldn’t reach that host.");
      });
  if (!addrs.length || addrs.some((a) => isPrivate(a.address)))
    throw new UserError("That address isn’t allowed.");
  return url;
}

/** fetch() that validates the target and every redirect hop. */
export async function safeFetch(
  raw: string,
  init: RequestInit = {},
  hops = 3,
): Promise<Response> {
  let current = raw;
  for (let i = 0; i <= hops; i++) {
    const url = await assertPublicUrl(current);
    const res = await fetch(url, {
      ...init,
      redirect: "manual",
      signal: init.signal ?? AbortSignal.timeout(10_000),
    });
    const loc = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && loc) {
      current = new URL(loc, url).toString();
      continue;
    }
    return res;
  }
  throw new UserError("Too many redirects.");
}

export async function getJson<T>(url: string): Promise<T> {
  const res = await safeFetch(url, {
    headers: { accept: "application/json", "user-agent": UA },
  });
  if (!res.ok) throw new UserError(`The source responded with ${res.status}.`);
  return (await res.json()) as T;
}
