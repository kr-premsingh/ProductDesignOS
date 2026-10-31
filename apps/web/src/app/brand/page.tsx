import type { Metadata } from "next";
import { ArrowDownToLine, ArrowRight } from "lucide-react";
import Link from "next/link";
import { DooniqLogo } from "@/components/dooniq-logo";
import { Shapemaker } from "@/components/shapemaker";

export const metadata: Metadata = {
  title: "Dooniq Brand | Meet Qubi",
  description: "Inspire. Customize. Own. Meet Qubi, Dooniq's creative companion, and explore our logo, mascot, and social assets."
};

const palette = [
  { name: "Electric indigo", hex: "#5B4BFF", use: "Our signature", light: false },
  { name: "Midnight ink", hex: "#17152B", use: "Clarity and contrast", light: false },
  { name: "Canvas", hex: "#F6F3EC", use: "Room to imagine", light: true },
  { name: "Apricot", hex: "#FFA778", use: "A little warmth", light: true }
];

const downloads = [
  { label: "Primary logo", file: "dooniq-logo.svg", detail: "Indigo / editable paths" },
  { label: "Ink logo", file: "dooniq-logo-ink.svg", detail: "One color / light backgrounds" },
  { label: "White logo", file: "dooniq-logo-white.svg", detail: "One color / dark backgrounds" },
  { label: "Q mark", file: "dooniq-mark.svg", detail: "Avatar / compact layouts" },
  { label: "Wordmark", file: "dooniq-wordmark.svg", detail: "Custom lettering / no font needed" },
  { label: "App icon", file: "dooniq-icon.svg", detail: "Indigo tile / white Q" },
  { label: "Qubi portrait", file: "shapemaker.png", detail: "Velvet 3D companion / transparent 768px PNG" },
  { label: "Qubi: create and celebrate", file: "shapemaker-create.webm", detail: "8-second performance / transparent VP9 WebM" },
  { label: "Editable Qubi Blender scene", file: "shapemaker.blend", detail: "Geometry, materials, lighting, and animated activity" },
  { label: "Flat Qubi mascot", file: "shapemaker.svg", detail: "Simplified SVG / print and vector uses" },
  { label: "Qubi Instagram post pack", file: "qubi-instagram-posts.zip", detail: "3 coordinated posts / ready-to-use captions included" }
];

export default function BrandPage() {
  return (
    <main className="bg-[#f6f3ec] px-4 py-12 text-[#17152b] sm:px-8 sm:py-20 lg:px-14">
      <div className="mx-auto max-w-6xl">
        <section className="grid items-center gap-12 lg:grid-cols-[1fr_1fr]">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-[#5b4bff]">Dooniq / Our identity</p>
            <h1 className="mt-5 text-5xl font-black leading-[1.04] tracking-[-0.05em] sm:text-7xl">
              Inspire.<br />Customize.<br /><span className="text-[#5b4bff]">Own.</span>
            </h1>
            <p className="mt-6 max-w-md text-base leading-7 text-[#655f77]">
              Meet Qubi. Soft velvet, a warm smile, and the confidence to make
              something your own. A little curiosity. A happy spark of creativity.
            </p>
            <p className="mt-3 max-w-md text-sm leading-6 text-[#655f77]">
              Qubi (KYOO-bee) is your creative companion. Its form connects our simplest
              mark to a character with a little curiosity and a lot of possibility.
            </p>
            <a href="#downloads" className="mt-7 inline-flex min-h-11 items-center gap-2 rounded-full bg-[#5b4bff] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#4534db] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#5b4bff]">
              Get the brand assets <ArrowDownToLine size={16} aria-hidden="true" />
            </a>
          </div>
          <div className="p-6 sm:p-9">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#655f77]">01 / Qubi</span>
              <DooniqLogo variant="mark" decorative className="h-7 w-7" />
            </div>
            <Shapemaker className="mx-auto max-w-[380px]" />
            <p className="mt-4 text-center text-xs leading-5 text-[#655f77]">
              Imagine. Create. Celebrate.<br />Real 3D, soft velvet, and no background.
            </p>
          </div>
        </section>

        <section aria-labelledby="logo-system" className="mt-20 sm:mt-28">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#655f77]">02 / The logo</p>
          <h2 id="logo-system" className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">Distinct. Even without the color.</h2>
          <div className="mt-7 grid gap-4 md:grid-cols-3">
            {[
              { label: "Signature", background: "bg-white", color: "text-[#5b4bff]" },
              { label: "One color", background: "bg-[#e9e5de]", color: "text-[#17152b]" },
              { label: "Reversed", background: "bg-[#17152b]", color: "text-white" }
            ].map(({ label, background, color }) => (
              <div key={label} className={`flex min-h-52 flex-col justify-between rounded-3xl p-6 ${background} ${color}`}>
                <span className="text-[10px] font-semibold uppercase tracking-[0.2em]">{label}</span>
                <DooniqLogo className={`my-7 h-auto w-full max-w-[250px] ${color}`} />
                <span className="text-[10px] tracking-wide">Custom lettering. No font dependency.</span>
              </div>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-8 rounded-3xl border border-[#17152b]/10 px-6 py-5">
            <span className="text-xs font-semibold text-[#655f77]">Small-size proof</span>
            {[16, 24, 32, 48].map((size) => (
              <div key={size} className="flex items-center gap-3">
                <div style={{ width: size, height: size }}>
                  <DooniqLogo variant="mark" decorative className="h-full w-full text-[#17152b]" />
                </div>
                <span className="text-[11px] text-[#655f77]">{size}px</span>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="brand-palette" className="mt-16 sm:mt-20">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#655f77]">03 / The palette</p>
          <h2 id="brand-palette" className="mt-3 text-3xl font-bold tracking-tight">Confident color. Human warmth.</h2>
          <div className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {palette.map(({ name, hex, use, light }) => (
              <div key={name} style={{ backgroundColor: hex }} className={`flex min-h-44 flex-col justify-between rounded-3xl border border-[#17152b]/10 p-6 ${light ? "text-[#17152b]" : "text-white"}`}>
                <div><p className="text-sm font-bold">{name}</p><p className="mt-1 text-xs">{use}</p></div>
                <p className="font-mono text-sm">{hex}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="downloads" aria-labelledby="asset-downloads" className="mt-16 scroll-mt-28 sm:mt-20">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#655f77]">04 / Make it real</p>
          <h2 id="asset-downloads" className="mt-3 text-3xl font-bold tracking-tight">Your working files.</h2>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-[#655f77]">
            Import the logos and flat mascot SVG into Figma. The portrait and video are rendered
            from the included Blender scene, with real alpha transparency and no backdrop. Open the Blender file
            to edit the geometry, materials, lights, and activity. The activity autoplays and loops silently; pause it at any time.
            Transparent WebM playback depends on browser support; a clean portrait remains visible when alpha is unavailable.
          </p>
          <div className="mt-7 grid gap-3 sm:grid-cols-2">
            {downloads.map(({ label, file, detail }) => (
              <a key={file} href={`/brand/${file}`} download={file.replace(/^shapemaker/, "qubi")} className="flex min-h-20 items-center justify-between gap-4 rounded-2xl border border-[#17152b]/10 bg-white px-5 py-4 transition hover:border-[#5b4bff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5b4bff]">
                <span><span className="block text-sm font-semibold">{label}</span><span className="mt-1 block text-xs text-[#655f77]">{detail}</span></span>
                <ArrowDownToLine size={17} className="shrink-0 text-[#5b4bff]" aria-hidden="true" />
              </a>
            ))}
          </div>
          <Link href="/studio" className="mt-8 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#5b4bff]">
            Make something yours in Studio <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </section>
      </div>
    </main>
  );
}
