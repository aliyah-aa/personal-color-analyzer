import { PhotoUpload } from "@/components/PhotoUpload";

export default function Home() {
  return (
    <main className="relative min-h-screen overflow-hidden">
      {/* Soft gradient orbs — Glossier-adjacent warmth */}
      <div
        className="pointer-events-none absolute -left-32 top-0 h-[420px] w-[420px] rounded-full bg-gradient-to-br from-gold-light/25 via-champagne/20 to-transparent blur-3xl"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute -right-24 bottom-0 h-[380px] w-[380px] rounded-full bg-gradient-to-tl from-gold/15 via-cream-dark/60 to-transparent blur-3xl"
        aria-hidden
      />

      <div className="relative mx-auto flex min-h-screen max-w-6xl flex-col px-4 pb-20 pt-10 sm:px-8 sm:pt-16 lg:pt-24">
        <header className="flex flex-col items-center text-center">
          <p className="mb-4 text-[11px] font-medium uppercase tracking-[0.35em] text-gold sm:text-xs">
            Personal color studio
          </p>
          <h1 className="font-display max-w-3xl text-[clamp(2.25rem,6vw,3.75rem)] font-medium leading-[1.1] tracking-tight text-ink">
            Discover Your Perfect Colors
          </h1>
          <p className="mt-6 max-w-xl text-base leading-relaxed text-ink-soft sm:text-lg">
            We detect your face in-browser, sample skin / hair / eye pixels, and map
            hex → HSL with fixed rules — no generative AI, no per-photo model fees.
            Your palette comes from curated seasonal templates.
          </p>

          <div className="mt-10 flex w-full max-w-md flex-col gap-3 sm:flex-row sm:justify-center sm:gap-4">
            <a
              href="#upload"
              className="inline-flex items-center justify-center rounded-full bg-ink px-8 py-3.5 text-sm font-medium tracking-wide text-cream transition hover:bg-ink/90"
            >
              Start analysis
            </a>
            <a
              href="#how-it-works"
              className="inline-flex items-center justify-center rounded-full border border-gold/35 bg-white/70 px-8 py-3.5 text-sm font-medium tracking-wide text-ink transition hover:border-gold/55 hover:bg-champagne/40"
            >
              How it works
            </a>
          </div>
        </header>

        <div id="upload" className="mt-16 scroll-mt-24 sm:mt-24">
          <PhotoUpload />
        </div>

        <section
          id="how-it-works"
          className="mx-auto mt-20 max-w-3xl scroll-mt-24 px-2 sm:mt-28"
          aria-labelledby="how-heading"
        >
          <h2
            id="how-heading"
            className="font-display text-center text-xl font-medium text-ink sm:text-2xl"
          >
            How it works
          </h2>
          <ol className="mt-10 grid gap-8 sm:grid-cols-3 sm:gap-6">
            {[
              {
                step: "01",
                title: "Upload",
                text: "One clear selfie in soft daylight is all we need.",
              },
              {
                step: "02",
                title: "Analyze",
                text: "Math scores undertone, depth, contrast, and clarity — then picks 1 of 12 seasons.",
              },
              {
                step: "03",
                title: "Wear it",
                text: "Get your seasonal palette and styling cues you can shop from.",
              },
            ].map((item) => (
              <li
                key={item.step}
                className="rounded-2xl border border-champagne/70 bg-white/50 p-6 text-center backdrop-blur-sm"
              >
                <span className="text-xs font-medium uppercase tracking-widest text-gold">
                  {item.step}
                </span>
                <h3 className="mt-2 font-display text-lg text-ink">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-soft">
                  {item.text}
                </p>
              </li>
            ))}
          </ol>
        </section>

        <footer className="mt-auto pt-20 text-center text-xs text-ink-soft/80">
          Personal Color Analyzer · A refined approach to color
        </footer>
      </div>
    </main>
  );
}
