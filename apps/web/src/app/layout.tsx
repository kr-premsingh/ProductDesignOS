import type { Metadata } from "next";
import { headers } from "next/headers";
import Script from "next/script";
import "./globals.css";
import { SiteNav } from "@/components/site-nav";
import { SiteFooter } from "@/components/site-footer";
import { CompanyNav } from "@/components/company-nav";
import { AuthProvider } from "@/lib/auth";
import { AppToasts } from "@/components/app-toasts";

function isCompanyRequest() {
  const hostname = headers().get("host")?.split(":")[0].toLowerCase();
  return hostname === "productdesignos.com" || hostname === "www.productdesignos.com";
}

export function generateMetadata(): Metadata {
  if (isCompanyRequest()) {
    return {
      title: "ProductDesignOS",
      icons: { icon: [{ url: "/brand/productdesignos-icon.svg", type: "image/svg+xml" }] }
    };
  }

  const card = {
    url: "https://dooniq.com/brand/social/dooniq-tailored.png",
    width: 1200,
    height: 630,
    alt: "Dooniq. Inspire. Customize. Own."
  };
  return {
    title: "Dooniq",
    description: "Make inspiration uniquely yours.",
    openGraph: { type: "website", siteName: "Dooniq", images: [card] },
    twitter: { card: "summary_large_image", images: [card] },
    manifest: "/manifest.webmanifest",
    appleWebApp: { capable: true, title: "Dooniq", statusBarStyle: "default" },
    other: { "mobile-web-app-capable": "yes" },
    icons: {
      icon: [
        { url: "/brand/app/favicon.ico", sizes: "any" },
        { url: "/brand/app/favicon-16.png", sizes: "16x16", type: "image/png" },
        { url: "/brand/app/favicon-32.png", sizes: "32x32", type: "image/png" },
        { url: "/brand/app/favicon.svg", type: "image/svg+xml" }
      ],
      apple: [{ url: "/brand/app/apple-touch-icon.png", sizes: "180x180", type: "image/png" }]
    }
  };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const isCompanySite = isCompanyRequest();
  return (
    <html lang="en">
      <head>
        <Script
          id="google-adsense"
          async
          strategy="beforeInteractive"
          src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-2740152924211240"
          crossOrigin="anonymous"
        />
      </head>
      <body className={`min-h-screen ${isCompanySite ? "company-shell bg-[var(--surface)] text-white" : "dooniq-shell bg-[#f5f5f7] text-[#1d1d1f]"}`}>
        {isCompanySite ? <><CompanyNav />{children}</> : <AuthProvider><AppToasts /><SiteNav /><main className="min-h-screen pb-28">{children}</main><SiteFooter /></AuthProvider>}
      </body>
    </html>
  );
}
