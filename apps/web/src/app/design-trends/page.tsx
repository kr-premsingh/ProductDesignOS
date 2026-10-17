import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { trends } from "@/lib/mock-data";

export default function DesignTrendsPage() {
  return (
    <main className="text-[#1d1d1f]">
      <section className="border-b border-black/[0.07] bg-white px-4 py-12 sm:px-6 sm:py-16 lg:px-10 2xl:px-16">
        <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-black/40">Design trends</p>
        <h1 className="mt-2 max-w-3xl text-4xl font-black tracking-tight sm:text-6xl">Systems worth studying, remixing, and making personal.</h1>
        <p className="mt-4 max-w-xl text-sm leading-6 text-black/55 sm:text-base sm:leading-7">
          The movements shaping what gets made right now. Every one is a starting point — open Studio and remix it into yours.
        </p>
      </section>

      <section className="px-4 py-12 sm:px-6 lg:px-10 2xl:px-16">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {trends.map((trend) => (
            <article key={trend.id} className="group overflow-hidden rounded-3xl border border-black/[0.06] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_12px_32px_rgba(0,0,0,0.05)] transition hover:-translate-y-0.5 hover:shadow-[0_8px_20px_rgba(0,0,0,0.08),0_22px_50px_rgba(0,0,0,0.1)]">
              <div className="overflow-hidden">
                <img src={trend.image} alt={trend.title} className="h-48 w-full object-cover transition duration-500 group-hover:scale-[1.03]" />
              </div>
              <div className="p-5">
                <h2 className="text-lg font-black tracking-tight">{trend.title}</h2>
                <p className="mt-2 text-sm leading-6 text-black/55">{trend.summary}</p>
                <div className="mt-4 flex items-center justify-between">
                  <div className="flex flex-wrap gap-1.5">
                    {trend.keywords.map((keyword) => (
                      <span key={keyword} className="rounded-full bg-black/[0.05] px-2.5 py-1 text-[11px] font-semibold text-black/50">{keyword}</span>
                    ))}
                  </div>
                  <Link href="/studio" className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-[#1d1d1f] transition hover:text-cyan">
                    Remix <ArrowRight size={12} />
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
