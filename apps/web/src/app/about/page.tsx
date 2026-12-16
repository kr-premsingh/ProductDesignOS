import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

export const metadata: Metadata = {
  title: "About Dooniq",
  description: "Find inspiration, shape a design with AI in Dooniq Studio, and work with a provider to make it real."
};

const paths = [
  {
    role: "Students",
    description: "Design a poster for your next campus event. Try a few layouts in Studio, then publish your favorite to your portfolio.",
    action: "Open Studio",
    href: "/studio"
  },
  {
    role: "Creators",
    description: "Turn a visual style your audience knows into a print or a T-shirt. Explore designs, pick a direction and remix it in your own colors.",
    action: "Explore designs",
    href: "/explore"
  },
  {
    role: "Providers",
    description: "Show people what you can make. List your services, respond to requests with a quote and work through the details with the customer.",
    action: "Become a provider",
    href: "/provider/onboard"
  }
];

export default function AboutPage() {
  return (
    <div className="bg-white text-[#17152b]">
      <section className="bg-[#f6f3ec]">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-6 py-14 sm:px-10 sm:py-20 md:grid-cols-[1.3fr_1fr] lg:gap-20 lg:py-28">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em]">About Dooniq</p>
            <h1 className="mt-6 text-5xl font-semibold leading-[1.02] tracking-[-0.055em] sm:text-6xl lg:text-7xl">
              It starts with<br />your taste.
            </h1>
            <p className="mt-7 max-w-xl text-lg leading-8 text-[#524e61]">
              A color you keep saving. A sketch in the margin. Bring it into Dooniq Studio and use AI to explore variations.
              You decide what to keep, what to change and when it feels like yours.
            </p>
            <p className="mt-4 max-w-xl text-lg leading-8 text-[#524e61]">
              Share the design on your profile or find someone in the marketplace who can make it for you.
            </p>
          </div>
          <Image unoptimized src="/brand/materials/liquid.webp" width={1080} height={519}
            alt="Dooniq’s two o’s in indigo glass, one precisely round and the other shaped by hand."
            className="mx-auto h-auto w-4/5 max-w-md md:w-full" />
        </div>
      </section>
      <section aria-label="Ways to use Dooniq" className="mx-auto grid max-w-7xl gap-10 px-6 py-14 sm:px-10 md:grid-cols-3 lg:py-20">
        {paths.map(({ role, description, action, href }) => (
          <div key={role} className="flex flex-col items-start border-t border-[#17152b]/20 pt-6">
            <h2 className="text-3xl font-semibold tracking-[-0.04em]">{role}</h2>
            <p className="mb-6 mt-4 leading-7 text-[#524e61]">{description}</p>
            <Link href={href} className="mt-auto inline-flex items-center gap-2 text-sm font-semibold text-[#5b4bff] hover:underline">
              {action} <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        ))}
      </section>
    </div>
  );
}
