import Downloader from "@/components/Downloader";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col px-5 pb-10 pt-16 sm:pt-28">
      <p className="text-sm font-medium text-muted">Ferry</p>
      <h1 className="mt-6 text-5xl font-semibold tracking-tight sm:text-6xl">Paste a link.</h1>
      <p className="mt-4 max-w-md text-lg text-muted">We’ll work out where it’s from and show what you can save.</p>
      <div className="mt-10"><Downloader /></div>
      <footer className="mt-auto pt-16 text-xs text-muted">
        Only save content you own or have permission to use. Ferry doesn’t bypass private or protected media.
      </footer>
    </main>
  );
}
