"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { BadgeCheck, Compass, LogOut, User, ShoppingBag, House, Upload, WandSparkles } from "lucide-react";
import { useAuth } from "@/lib/auth";
import AuthModal from "@/components/auth-modal";
import { Logomark } from "@/components/logo";
import { NotificationBell } from "@/components/notification-bell";

const links = [
  { label: "Home", href: "/", icon: House },
  { label: "Explore", href: "/explore", icon: Compass },
  { label: "Publish", href: "/publish", icon: Upload },
  { label: "Studio", href: "/studio", icon: WandSparkles },
  { label: "Marketplace", href: "/marketplace", icon: ShoppingBag },
  { label: "Become a provider", href: "/provider/onboard", icon: User }
];

const mobileLinks = [
  { label: "Home", href: "/", icon: House },
  { label: "Explore", href: "/explore", icon: Compass },
  { label: "Publish", href: "/publish", icon: Upload },
  { label: "Studio", href: "/studio", icon: WandSparkles },
  { label: "Market", href: "/marketplace", icon: ShoppingBag }
];

export function SiteNav() {
  return <SiteNavInner />;
}

function SiteNavInner() {
  const { user, logout } = useAuth();
  const [openAuth, setOpenAuth] = useState(false);
  const [mobileAccountOpen, setMobileAccountOpen] = useState(false);
  const [mobileNavCompact, setMobileNavCompact] = useState(false);
  const navIdleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const handleScroll = () => {
      setMobileNavCompact(true);
      if (navIdleTimer.current) clearTimeout(navIdleTimer.current);
      navIdleTimer.current = setTimeout(() => {
        setMobileNavCompact(false);
        navIdleTimer.current = null;
      }, 650);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll);
      if (navIdleTimer.current) clearTimeout(navIdleTimer.current);
    };
  }, []);

  // Close the account popover when tapping outside it or navigating away.
  useEffect(() => {
    if (!mobileAccountOpen) return;
    const close = () => setMobileAccountOpen(false);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [mobileAccountOpen]);
  return (
    <>
      <header className="sticky top-0 z-40 border-b border-black/[0.07] bg-[rgba(250,250,252,0.86)] shadow-[0_1px_0_rgba(0,0,0,0.03)] backdrop-blur-xl">
        <nav className="flex w-full flex-wrap items-center gap-3 px-4 py-3 sm:px-6 md:flex-nowrap md:justify-between lg:px-10 2xl:px-16">
          <Link href="/" className="flex min-w-0 flex-1 items-center gap-2 text-sm font-semibold text-[#1d1d1f] md:flex-none">
            <span className="grid h-10 w-10 place-items-center rounded-2xl border border-black/[0.08] bg-white shadow-sm">
              <Logomark size={18} />
            </span>
            <span className="truncate text-[#1d1d1f]">Dooniq</span>
          </Link>

          <div className="hidden items-center gap-2 text-sm text-black/60 md:flex">
            {links.map(({ label, href }) => (
              <Link key={href} href={href} className="rounded-full px-3 py-2 transition hover:bg-black/[0.05] hover:text-black">
                {label}
              </Link>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {user ? (
              <>
                <NotificationBell />
                <Link href={`/profile/${user.username}`} className="hidden shrink-0 items-center gap-2 rounded-full border border-black/[0.1] bg-white px-3 py-2 text-sm text-[#1d1d1f] shadow-sm transition hover:border-cyan hover:text-cyan md:flex">
                  <span className="relative grid h-6 w-6 shrink-0 place-items-center rounded-full bg-black/[0.05]">
                    {user.avatar_url ? <img src={user.avatar_url} alt="" className="h-full w-full rounded-full object-cover" /> : <User size={14} />}
                    {user.verified ? <BadgeCheck size={12} className="absolute -bottom-1 -right-1 rounded-full bg-white text-cyan" aria-label="Verified account" /> : null}
                  </span>
                  <span>Profile</span>
                </Link>
                <button onClick={() => logout()} className="hidden rounded-full px-3 py-2 text-sm text-black/60 hover:bg-black/[0.05] md:block">Sign out</button>
                <div className="relative md:hidden">
                  <button
                    onClick={(event) => {
                      event.stopPropagation();
                      setMobileAccountOpen((open) => !open);
                    }}
                    aria-label="Profile menu"
                    aria-expanded={mobileAccountOpen}
                    className="grid h-10 w-10 place-items-center rounded-full border border-black/[0.1] bg-white text-[#1d1d1f] shadow-sm transition hover:border-cyan"
                  >
                    <span className="relative grid h-7 w-7 place-items-center rounded-full bg-black/[0.05]">
                      {user.avatar_url ? <img src={user.avatar_url} alt="" className="h-full w-full rounded-full object-cover" /> : <User size={17} />}
                      {user.verified ? <BadgeCheck size={12} className="absolute -bottom-1 -right-1 rounded-full bg-white text-cyan" aria-label="Verified account" /> : null}
                    </span>
                  </button>
                  {mobileAccountOpen ? (
                    <div className="absolute right-0 top-[calc(100%+0.6rem)] z-50 w-44 overflow-hidden rounded-2xl border border-black/[0.08] bg-white p-1.5 shadow-[0_18px_50px_rgba(0,0,0,0.18)]">
                      <Link
                        href={`/profile/${user.username}`}
                        onClick={() => setMobileAccountOpen(false)}
                        className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold text-[#1d1d1f] transition hover:bg-black/[0.05]"
                      >
                        <span className="relative grid h-5 w-5 shrink-0 place-items-center rounded-full bg-black/[0.05]">
                          {user.avatar_url ? <img src={user.avatar_url} alt="" className="h-full w-full rounded-full object-cover" /> : <User size={13} />}
                          {user.verified ? <BadgeCheck size={10} className="absolute -bottom-1 -right-1 rounded-full bg-white text-cyan" aria-label="Verified account" /> : null}
                        </span>
                        Profile
                      </Link>
                      <button
                        onClick={() => { setMobileAccountOpen(false); logout(); }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold text-magenta transition hover:bg-magenta/10"
                      >
                        <LogOut size={15} /> Sign out
                      </button>
                    </div>
                  ) : null}
                </div>
              </>
            ) : (
              <>
                <button onClick={() => setOpenAuth(true)} className="rounded-full border border-black/[0.1] bg-white px-3 py-2 text-sm text-[#1d1d1f] shadow-sm hover:border-cyan">Sign in</button>
              </>
            )}
          </div>
        </nav>
      </header>

      <nav className={`fixed bottom-3 left-1/2 z-50 flex ${mobileNavCompact ? "h-12 w-[calc(100%-3rem)] max-w-[260px] rounded-[18px] px-1.5 py-1" : "h-16 w-[calc(100%-1.5rem)] max-w-sm rounded-[22px] px-2 py-1.5"} -translate-x-1/2 items-stretch justify-between gap-1 border border-black/[0.08] bg-[rgba(255,255,255,0.92)] text-black/60 shadow-[0_18px_55px_rgba(0,0,0,0.16)] backdrop-blur-2xl transition-[height,width,border-radius,padding] duration-300 md:hidden`}>
        {mobileLinks.map(({ label, href, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            aria-label={label}
            className="flex min-w-0 flex-1 flex-col items-center justify-center rounded-2xl px-1 py-1 text-[10px] font-medium leading-none transition hover:bg-black/[0.05] hover:text-black"
          >
            <Icon size={mobileNavCompact ? 20 : 18} strokeWidth={1.8} />
            <span className={mobileNavCompact ? "sr-only" : "mt-1"}>{label}</span>
          </Link>
        ))}
      </nav>

      <AuthModal open={openAuth} onClose={() => setOpenAuth(false)} />
    </>
  );
}
