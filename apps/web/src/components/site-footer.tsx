import Link from "next/link";
import { Instagram, Linkedin, Twitter } from "lucide-react";
import { DooniqLogo } from "@/components/dooniq-logo";
import { PwaInstall } from "@/components/pwa-install";

const exploreLinks = [
  { label: "Explore", href: "/explore" },
  { label: "Studio", href: "/studio" },
  { label: "Marketplace", href: "/marketplace" },
  { label: "Design trends", href: "/design-trends" }
];

const companyLinks = [
  { label: "About", href: "/about" },
  { label: "Brand assets", href: "/brand" },
  { label: "Become a provider", href: "/provider/onboard" },
  { label: "ProductDesignOS", href: "https://productdesignos.com" }
];

const legalLinks = [
  { label: "Privacy Policy", href: "/privacy" },
  { label: "Terms of Service", href: "/terms" }
];

const socials = [
  { label: "LinkedIn", href: "https://www.linkedin.com/company/productdesignos/", icon: Linkedin },
  { label: "Instagram", href: "https://www.instagram.com/productdesignos/", icon: Instagram },
  { label: "X", href: "https://x.com/premstwt", icon: Twitter }
];

export function SiteFooter() {
  return (
    <footer className="border-t border-black/[0.07] bg-white text-[#1d1d1f]">
      <div className="w-full px-4 py-12 sm:px-6 sm:py-16 lg:px-10 2xl:px-16">
        <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <Link href="/" aria-label="Dooniq home" className="inline-flex items-center py-1">
              <DooniqLogo decorative className="h-auto w-36 text-[#1d1d1f]" />
            </Link>
            <p className="mt-4 max-w-xs text-sm leading-6 text-black/50">
              Inspire. Customize. Own. Make inspiration uniquely yours.
            </p>
            <div className="mt-5 flex gap-2">
              {socials.map(({ label, href, icon: Icon }) => (
                <a
                  key={label}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={label}
                  title={label}
                  className="grid h-10 w-10 place-items-center rounded-full border border-black/[0.1] bg-white text-black/60 shadow-sm transition hover:border-black hover:text-black"
                >
                  <Icon size={16} strokeWidth={1.8} />
                </a>
              ))}
            </div>
          </div>

          <nav aria-label="Explore">
            <h3 className="text-xs font-bold uppercase tracking-[0.18em] text-black/40">Explore</h3>
            <ul className="mt-4 space-y-2.5">
              {exploreLinks.map(({ label, href }) => (
                <li key={href}><Link href={href} className="text-sm text-black/60 transition hover:text-black">{label}</Link></li>
              ))}
            </ul>
          </nav>

          <nav aria-label="Company">
            <h3 className="text-xs font-bold uppercase tracking-[0.18em] text-black/40">Company</h3>
            <ul className="mt-4 space-y-2.5">
              {companyLinks.map(({ label, href }) => (
                <li key={href}><Link href={href} className="text-sm text-black/60 transition hover:text-black">{label}</Link></li>
              ))}
            </ul>
          </nav>

          <nav aria-label="Legal">
            <h3 className="text-xs font-bold uppercase tracking-[0.18em] text-black/40">Legal</h3>
            <ul className="mt-4 space-y-2.5">
              {legalLinks.map(({ label, href }) => (
                <li key={href}><Link href={href} className="text-sm text-black/60 transition hover:text-black">{label}</Link></li>
              ))}
            </ul>
          </nav>
        </div>

        <PwaInstall />
        <div className="mt-12 flex flex-col gap-3 border-t border-black/[0.07] pt-6 text-xs text-black/40 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} Dooniq. All rights reserved.</p>
          <p>Made for people with taste.</p>
        </div>
      </div>
    </footer>
  );
}
