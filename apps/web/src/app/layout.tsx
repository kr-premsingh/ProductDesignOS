import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";
import { SiteNav } from "@/components/site-nav";
import { SiteFooter } from "@/components/site-footer";
import { CompanyNav } from "@/components/company-nav";
import { AuthProvider } from "@/lib/auth";

function isCompanyRequest() {
  const hostname = headers().get("host")?.split(":")[0].toLowerCase();
  return hostname === "productdesignos.com" || hostname === "www.productdesignos.com";
}

export function generateMetadata(): Metadata {
  return {
    title: "Dooniq",
    description: "Make inspiration uniquely yours.",
    icons: {
      icon: [{
        url: isCompanyRequest() ? "/brand/productdesignos-icon.svg" : "/brand/dooniq-icon.svg",
        type: "image/svg+xml"
      }]
    }
  };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const isCompanySite = isCompanyRequest();
  return (
    <html lang="en">
      <body className={`min-h-screen ${isCompanySite ? "company-shell bg-[var(--surface)] text-white" : "dooniq-shell bg-[#f5f5f7] text-[#1d1d1f]"}`}>
        {isCompanySite ? <><CompanyNav />{children}</> : <AuthProvider><SiteNav /><main className="min-h-screen pb-28">{children}</main><SiteFooter /></AuthProvider>}
      </body>
    </html>
  );
}
