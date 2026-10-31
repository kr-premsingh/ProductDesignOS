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
  return {
    title: "Dooniq",
    description: "Make inspiration uniquely yours.",
    manifest: isCompanyRequest() ? undefined : "/manifest.webmanifest",
    appleWebApp: isCompanyRequest() ? undefined : { capable: true, title: "Dooniq", statusBarStyle: "default" },
    other: isCompanyRequest() ? undefined : { "mobile-web-app-capable": "yes" },
    icons: {
      icon: [{
        url: isCompanyRequest() ? "/brand/productdesignos-icon.svg" : "/brand/app/qubi-32.png",
        type: isCompanyRequest() ? "image/svg+xml" : "image/png"
      }],
      apple: [{ url: "/brand/app/qubi-180.png", sizes: "180x180", type: "image/png" }]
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
