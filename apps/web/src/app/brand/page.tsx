import type { Metadata } from "next";
import Image from "next/image";
import { ArrowDownToLine, ArrowRight } from "lucide-react";
import Link from "next/link";
import { DooniqLogo } from "@/components/dooniq-logo";
import { Shapemaker } from "@/components/shapemaker";

export const metadata: Metadata = {
  title: "Dooniq Brand | Logos, colors and Qubi",
  description: "Download the Dooniq Tailored wordmark, Lean emblem and brand guide. Meet Qubi, our creative companion."
};

const materials = [
  { name: "Solid", finish: "Brushed metal", surface: "bg-[#1d1d1f] text-white" },
  { name: "Liquid", finish: "Indigo glass", surface: "bg-[#17152b] text-white" },
  { name: "Air", finish: "Pearlescent film", surface: "bg-[#f6f3ec] text-[#17152b]" }
];

const palette = [
  { name: "Electric indigo", hex: "#5B4BFF", dark: true },
  { name: "Midnight ink", hex: "#17152B", dark: true },
  { name: "Canvas", hex: "#F6F3EC", dark: false },
  { name: "Apricot", hex: "#FFA778", dark: false },
  { name: "Charcoal", hex: "#1D1D1F", dark: true },
  { name: "White", hex: "#FFFFFF", dark: false }
];

const downloads = [
  { label: "Tailored wordmark", file: "dooniq-logo.svg", detail: "Electric indigo · SVG" },
  { label: "Charcoal wordmark", file: "dooniq-wordmark.svg", detail: "Product navigation · SVG" },
  { label: "Midnight wordmark", file: "dooniq-logo-ink.svg", detail: "For light backgrounds · SVG" },
  { label: "White wordmark", file: "dooniq-logo-white.svg", detail: "For dark backgrounds · SVG" },
  { label: "Lean emblem", file: "dooniq-mark.svg", detail: "32 px and up · SVG" },
  { label: "Micro emblem", file: "dooniq-micro.svg", detail: "16 to 31 px · SVG" },
  { label: "App icon", file: "dooniq-icon.svg", detail: "Square master · SVG" },
  { label: "App icon for stores", file: "app/icon-1024.png", detail: "Square · 1024 px PNG" },
  { label: "Link preview", file: "social/dooniq-tailored.png", detail: "1200 × 630 px PNG" },
  { label: "Profile icon", file: "social/dooniq-profile.png", detail: "Circle-safe crop · 1080 px PNG" },
  { label: "Qubi portrait", file: "shapemaker.png", detail: "Transparent · 768 px PNG" },
  { label: "Qubi: create and celebrate", file: "shapemaker-create.webm", detail: "8 seconds · Transparent WebM" },
  { label: "Editable Qubi Blender scene", file: "shapemaker.blend", detail: "Model, materials, lighting and animation" },
  { label: "Flat Qubi mascot", file: "shapemaker.svg", detail: "Print and vector artwork · SVG" },
  { label: "Qubi Instagram post pack", file: "qubi-instagram-posts.zip", detail: "Three posts with captions · ZIP" },
  { label: "Brand guide", file: "dooniq-brand-guide.pdf", detail: "12 pages · PDF" }
];

export default function BrandPage() {
  return (
    <div className="bg-white text-[#17152b]">
      <h1 className="sr-only">Dooniq brand assets</h1>
      <div className="mx-auto max-w-[1600px]">
        <div className="grid sm:grid-cols-[1.65fr_1fr]">
          <div className="flex flex-col justify-between gap-10 bg-[#f6f3ec] p-6 sm:p-10 lg:gap-16 lg:p-16">
            <p className="text-xs font-semibold uppercase tracking-[0.17em]">Dooniq / Brand identity</p>
            <DooniqLogo className="h-auto w-full max-w-2xl self-center text-[#1d1d1f]" />
            <div className="flex flex-wrap items-center justify-between gap-4">
              <p className="text-base font-medium tracking-tight lg:text-xl">Inspire. Customize. Own.</p>
              <a href="#downloads" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#17152b] px-5 text-sm font-semibold text-white transition hover:bg-[#5b4bff]">
                Get the assets <ArrowDownToLine size={16} aria-hidden="true" />
              </a>
            </div>
          </div>
          <div className="grid min-h-56 place-items-center bg-[#5b4bff] py-12 text-white">
            <DooniqLogo variant="mark" decorative className="h-auto w-3/5 max-w-sm text-white" />
          </div>
        </div>

        <section aria-label="Material editions" className="grid sm:grid-cols-3">
          {materials.map(({ name, finish, surface }) => {
            const file = `/brand/materials/${name.toLowerCase()}.webp`;
            return (
              <a key={name} href={file} download={`dooniq-${name.toLowerCase()}.webp`}
                className={`group flex flex-col p-6 focus-visible:outline-offset-[-4px] lg:p-10 ${surface}`}>
                <Image unoptimized src={file} width={1080} height={519} alt="" className="mx-auto my-8 h-auto w-4/5 lg:my-14" />
                <div className="flex items-center justify-between gap-3">
                  <div><h2 className="text-xl font-semibold tracking-tight">{name}</h2><p className="text-xs opacity-80">{finish}</p></div>
                  <ArrowDownToLine size={19} aria-hidden="true" className="motion-safe:transition-transform group-hover:translate-y-1" />
                  <span className="sr-only">Download WebP</span>
                </div>
              </a>
            );
          })}
        </section>
      </div>

      <div className="mx-auto max-w-6xl space-y-16 px-6 py-16 sm:space-y-24 sm:px-10 sm:py-24">
        <section aria-labelledby="logo-system" className="grid gap-8 md:grid-cols-2 md:gap-16">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#5b4bff]">01 / Tailored and Lean</p>
            <h2 id="logo-system" className="mt-4 text-4xl font-semibold tracking-[-0.055em] sm:text-5xl">Precision meets taste.</h2>
            <p className="mt-5 max-w-md leading-7 text-[#524e61]">
              Look at the two o’s in Dooniq. The first is a perfect circle, drawn with the precision of AI.
              The second leans like clay pressed by a thumb. That’s your taste shaping the result.
            </p>
          </div>
          <div className="flex flex-col justify-center gap-5">
            <div className="flex items-center justify-between border-b border-black/10 pb-5">
              <DooniqLogo className="h-auto w-[114px] text-[#17152b]" />
              <span className="text-xs">114 px minimum</span>
            </div>
            <div className="flex flex-wrap items-center gap-6">
              {[16, 24, 32, 48].map((size) => (
                <div key={size} className="flex items-center gap-2">
                  <div style={{ width: size }}>
                    <DooniqLogo variant={size < 32 ? "micro" : "mark"} decorative className="h-auto w-full text-[#17152b]" />
                  </div>
                  <span className="text-xs">{size} px</span>
                </div>
              ))}
            </div>
            <p className="text-sm leading-6 text-[#524e61]">Use the pair on its own in compact spaces. Below 32 px, the micro emblem opens the gap between the two shapes. Save material finishes for large artwork.</p>
          </div>
        </section>

        <section aria-labelledby="brand-palette">
          <h2 id="brand-palette" className="text-xs font-semibold uppercase tracking-[0.16em] text-[#5b4bff]">02 / Core palette</h2>
          <div className="mt-6 grid grid-cols-2 overflow-hidden rounded-2xl border border-black/10 sm:grid-cols-3 lg:grid-cols-6">
            {palette.map(({ name, hex, dark }) => (
              <div key={name} style={{ backgroundColor: hex }} className={`flex min-h-36 flex-col justify-between p-4 sm:p-5 ${dark ? "text-white" : "text-[#17152b]"}`}>
                <p className="text-sm font-semibold">{name}</p>
                <p className="font-mono text-sm">{hex}</p>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="qubi" className="grid items-center gap-6 rounded-3xl bg-[#f6f3ec] px-6 py-10 sm:grid-cols-2 sm:px-12">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#5b4bff]">03 / Creative companion</p>
            <h2 id="qubi" className="mt-4 text-4xl font-semibold tracking-[-0.055em] sm:text-5xl">Meet Qubi.</h2>
            <p className="mt-5 max-w-sm leading-7 text-[#524e61]">
              Qubi (KYOO-bee) is the soft, indigo companion you’ll meet in Dooniq Studio. Watch Qubi turn a blank tile into a little sunrise.
            </p>
            <Link href="/studio" className="mt-5 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#5b4bff]">
              Open Studio <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
          <Shapemaker className="mx-auto max-w-[340px]" />
        </section>

        <section id="downloads" aria-labelledby="asset-downloads" className="scroll-mt-28">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#5b4bff]">04 / Downloads</p>
          <h2 id="asset-downloads" className="mt-4 text-4xl font-semibold tracking-[-0.055em] sm:text-5xl">Brand assets</h2>
          <p className="mt-4 max-w-2xl leading-7 text-[#524e61]">Import the SVG files into Figma to edit the paths. The lettering is outlined, so the logos need no installed fonts. Use Inter for supporting text.</p>
          <div className="mt-7 grid gap-x-12 sm:grid-cols-2">
            {downloads.map(({ label, file, detail }) => (
              <a key={file} href={`/brand/${file}`} download={file.replace(/^shapemaker/, "qubi").replace(/^(social|app)\//, "")} className="flex min-h-20 items-center justify-between gap-4 border-t border-[#17152b]/15 py-4 transition hover:text-[#5b4bff]">
                <span><span className="block text-sm font-semibold">{label}</span><span className="mt-1 block text-xs text-[#655f77]">{detail}</span></span>
                <ArrowDownToLine size={17} className="shrink-0 text-[#5b4bff]" aria-hidden="true" />
              </a>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
