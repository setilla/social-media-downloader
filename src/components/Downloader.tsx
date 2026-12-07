"use client";

import { useRef, useState } from "react";
import { detectPlatform, PLATFORMS } from "@/lib/detect";
import { ENABLED_PLATFORMS } from "@/config/platforms";
import type { MediaInfo } from "@/lib/types";

type State =
  | { s: "idle" }
  | { s: "loading" }
  | { s: "done"; data: MediaInfo }
  | { s: "error"; msg: string };

const enc = encodeURIComponent;

export default function Downloader() {
  const [value, setValue] = useState("");
  const [state, setState] = useState<State>({ s: "idle" });
  const abort = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const det = detectPlatform(value);

  async function resolve(raw: string) {
    const d = detectPlatform(raw);
    if (!d)
      return setState({
        s: "error",
        msg: "That doesn’t look like a link. Paste a full URL, like https://…",
      });
    if (!d.platform)
      return setState({
        s: "error",
        msg: "This site isn’t supported yet. The list below shows what works.",
      });
    abort.current?.abort();
    const ac = (abort.current = new AbortController());
    setState({ s: "loading" });
    try {
      const res = await fetch("/api/resolve", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: d.url }),
        signal: ac.signal,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Something went wrong.");
      setState({ s: "done", data: json });
    } catch (e) {
      if ((e as Error).name !== "AbortError")
        setState({ s: "error", msg: (e as Error).message });
    }
  }

  function clear() {
    abort.current?.abort();
    setValue("");
    setState({ s: "idle" });
    input.current?.focus();
  }

  async function pasteFromClipboard() {
    try {
      const t = (await navigator.clipboard.readText()).trim();
      if (t) {
        setValue(t);
        void resolve(t);
      }
    } catch {
      input.current?.focus();
    }
  }

  const chip = det?.platform
    ? PLATFORMS[det.platform].name
    : det
      ? "Not supported"
      : "Link";

  return (
    <div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void resolve(value);
        }}
      >
        <label htmlFor="url" className="sr-only">
          Link to download from
        </label>
        <div className="flex items-center gap-2 rounded-2xl border border-line bg-surface p-2 pl-4 shadow-sm transition focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/15">
          <span className="flex shrink-0 items-center gap-2 text-sm text-muted">
            <span
              className={`size-2 rounded-full transition-colors ${det?.platform ? "bg-accent" : "bg-line"}`}
            />
            {chip}
          </span>
          <input
            id="url"
            ref={input}
            value={value}
            autoFocus
            autoComplete="off"
            spellCheck={false}
            inputMode="url"
            placeholder="https://"
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && clear()}
            onPaste={(e) => {
              const t = e.clipboardData.getData("text").trim();
              if (t) {
                e.preventDefault();
                setValue(t);
                void resolve(t);
              }
            }}
            className="min-w-0 flex-1 bg-transparent px-1 py-3 text-base outline-none placeholder:text-muted/60"
          />
          {value ? (
            <button
              type="button"
              onClick={clear}
              aria-label="Clear link"
              className="rounded-lg px-2 py-2 text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
            >
              ✕
            </button>
          ) : (
            <button
              type="button"
              onClick={pasteFromClipboard}
              className="rounded-lg px-3 py-2 text-sm text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
            >
              Paste
            </button>
          )}
          <button
            type="submit"
            disabled={!value || state.s === "loading"}
            className="rounded-xl bg-accent px-5 py-3 text-sm font-medium text-accent-ink transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-40"
          >
            Find
          </button>
        </div>
      </form>

      <div aria-live="polite" className="mt-6">
        {state.s === "loading" && <Skeleton />}
        {state.s === "error" && (
          <p
            role="alert"
            className="rise rounded-xl border border-line bg-surface px-4 py-3 text-sm"
          >
            {state.msg}
          </p>
        )}
        {state.s === "done" && <Result data={state.data} />}
      </div>

      {(state.s === "idle" || state.s === "error") && (
        <section className="mt-12" aria-labelledby="supported">
          <h2 id="supported" className="text-sm font-medium text-muted">
            Works with
          </h2>
          <ul className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
            {ENABLED_PLATFORMS.map((id) => (
              <li key={id}>
                <p className="text-sm font-medium">{PLATFORMS[id].name}</p>
                <p className="text-xs text-muted">{PLATFORMS[id].offers}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Result({ data }: { data: MediaInfo }) {
  return (
    <article className="rise overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="flex gap-4 p-4">
        {data.thumbnail && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={data.thumbnail}
            alt=""
            referrerPolicy="no-referrer"
            className="h-24 w-24 shrink-0 rounded-xl bg-line object-cover sm:w-40"
          />
        )}
        <div className="min-w-0">
          <p className="truncate text-sm text-muted">
            {PLATFORMS[data.platform].name}
            {data.author ? `, ${data.author}` : ""}
          </p>
          <h2 className="mt-1 line-clamp-3 text-lg font-semibold leading-snug">
            {data.title}
          </h2>
        </div>
      </div>
      <ul className="divide-y divide-line border-t border-line">
        {data.options.map((o) => {
          const isFile = o.kind === "file";
          const href = isFile
            ? `/api/download?url=${enc(o.url)}&name=${enc(o.filename ?? "")}`
            : o.url;
          return (
            <li
              key={o.id}
              className="flex items-center justify-between gap-3 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{o.label}</p>
                {o.detail && (
                  <p className="truncate text-xs text-muted">{o.detail}</p>
                )}
              </div>
              <a
                href={href}
                {...(isFile
                  ? { download: o.filename ?? "" }
                  : { target: "_blank", rel: "noopener noreferrer" })}
                className={`shrink-0 rounded-lg px-4 py-2 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${isFile ? "bg-accent text-accent-ink hover:opacity-90" : "border border-line hover:border-accent"}`}
              >
                {isFile ? "Download" : "Open"}
              </a>
            </li>
          );
        })}
      </ul>
      {data.notes && (
        <p className="border-t border-line bg-bg px-4 py-3 text-xs text-muted">
          {data.notes.join(" ")}
        </p>
      )}
    </article>
  );
}

function Skeleton() {
  return (
    <div
      className="animate-pulse rounded-2xl border border-line bg-surface p-4"
      aria-label="Looking up your link"
    >
      <div className="flex gap-4">
        <div className="h-24 w-24 rounded-xl bg-line sm:w-40" />
        <div className="flex-1 space-y-3 pt-1">
          <div className="h-3 w-1/3 rounded bg-line" />
          <div className="h-5 w-4/5 rounded bg-line" />
        </div>
      </div>
      <div className="mt-4 h-10 rounded-lg bg-line" />
    </div>
  );
}
