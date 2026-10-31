"use client";

import Link from "next/link";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BadgeCheck, Bell, CheckCheck, Sparkles, UserRoundPlus, X } from "lucide-react";
import { useAuth } from "@/lib/auth";

type NotificationItem = {
  id: number;
  kind: "new_follower" | "new_design" | "design_generated" | "design_published";
  actor_username: string;
  actor_display_name?: string;
  actor_avatar_url?: string;
  actor_verified?: boolean;
  target_id: string;
  created_at: string;
  read_at?: string | null;
};

type NotificationState = { notifications: NotificationItem[]; unread_count: number };

const emptyState: NotificationState = { notifications: [], unread_count: 0 };

export function NotificationBell() {
  const { user, token } = useAuth();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState(emptyState);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const [position, setPosition] = useState({ top: 72, right: 12 });

  useEffect(() => {
    if (!token || !user) {
      setState(emptyState);
      return;
    }
    let active = true;
    const load = async () => {
      const apiUrl = process.env.NEXT_PUBLIC_CORE_API_URL || "/core-api";
      try {
        const response = await fetch(`${apiUrl}/notifications`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store"
        });
        if (!response.ok) return;
        const result = await response.json();
        if (active) setState({ notifications: result.notifications || [], unread_count: result.unread_count || 0 });
      } catch {}
    };
    void load();
    const interval = window.setInterval(load, 60_000);
    window.addEventListener("dooniq:notifications", load);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("dooniq:notifications", load);
    };
  }, [token, user]);

  useEffect(() => {
    if (!open) return;
    const closeOnOutside = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node) && !panelRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        rootRef.current?.querySelector("button")?.focus();
      }
    };
    const reposition = () => {
      const bounds = rootRef.current?.getBoundingClientRect();
      if (bounds) setPosition({ top: bounds.bottom + 10, right: Math.max(12, window.innerWidth - bounds.right) });
    };
    reposition();
    window.addEventListener("mousedown", closeOnOutside);
    window.addEventListener("keydown", closeOnEscape);
    window.addEventListener("resize", reposition);
    return () => {
      window.removeEventListener("mousedown", closeOnOutside);
      window.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("resize", reposition);
    };
  }, [open]);

  async function markRead(id: number) {
    if (!token) return;
    const notification = state.notifications.find((item) => item.id === id);
    if (!notification || notification.read_at) return;
    setState((current) => ({
      unread_count: Math.max(0, current.unread_count - 1),
      notifications: current.notifications.map((item) => item.id === id ? { ...item, read_at: new Date().toISOString() } : item)
    }));
    const apiUrl = process.env.NEXT_PUBLIC_CORE_API_URL || "/core-api";
    await fetch(`${apiUrl}/notifications/${id}/read`, { method: "PATCH", headers: { Authorization: `Bearer ${token}` } });
  }

  async function markAllRead() {
    if (!token || state.unread_count === 0) return;
    const apiUrl = process.env.NEXT_PUBLIC_CORE_API_URL || "/core-api";
    const response = await fetch(`${apiUrl}/notifications/read-all`, { method: "PATCH", headers: { Authorization: `Bearer ${token}` } });
    if (response.ok) {
      const now = new Date().toISOString();
      setState((current) => ({ unread_count: 0, notifications: current.notifications.map((item) => ({ ...item, read_at: item.read_at || now })) }));
    }
  }

  if (!user) return null;

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={`Notifications${state.unread_count ? `, ${state.unread_count} unread` : ""}`}
        aria-expanded={open}
        className="relative grid h-10 w-10 place-items-center rounded-full border border-black/[0.1] bg-white text-[#1d1d1f] shadow-sm transition hover:border-cyan hover:text-[#1d1d1f]"
      >
        <Bell size={18} />
        {state.unread_count > 0 ? (
          <span className="absolute -right-1 -top-1 grid min-h-5 min-w-5 place-items-center rounded-full border-2 border-[#fafafc] bg-magenta px-1 text-[10px] font-black leading-none text-white">
            {state.unread_count > 99 ? "99+" : state.unread_count}
          </span>
        ) : null}
      </button>
      {open ? createPortal(<>
        <div className="fixed inset-0 z-[60] bg-black/30 backdrop-blur-sm md:hidden" aria-hidden="true" onClick={() => setOpen(false)} />
        <section ref={panelRef} style={{ "--notification-top": `${position.top}px`, "--notification-right": `${position.right}px` } as CSSProperties} className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[70] flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden rounded-lg border border-black/[0.1] bg-white shadow-[0_18px_55px_rgba(0,0,0,0.18)] md:bottom-auto md:left-auto md:right-[var(--notification-right)] md:top-[var(--notification-top)] md:max-h-[calc(100dvh-var(--notification-top)-0.75rem)] md:w-[min(22rem,calc(100vw-1.5rem))]" aria-label="Notifications">
          <div className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-black/15 md:hidden" />
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-black/[0.07] px-4 py-3">
            <div>
              <h2 className="text-sm font-black text-[#1d1d1f]">Notifications</h2>
              <p className="mt-0.5 text-[11px] text-black/45">{state.unread_count} unread</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button type="button" onClick={() => void markAllRead()} disabled={!state.unread_count} className="inline-flex min-h-11 items-center gap-1.5 text-xs font-bold text-black/50 transition hover:text-[#1d1d1f] disabled:opacity-35">
                <CheckCheck size={14} /> Read all
              </button>
              <button type="button" aria-label="Close notifications" title="Close notifications" onClick={() => { setOpen(false); rootRef.current?.querySelector("button")?.focus(); }} className="grid h-11 w-11 place-items-center rounded-md text-black/50 hover:bg-black/5 hover:text-black">
                <X size={18} />
              </button>
            </div>
          </div>
          <div className="min-h-0 max-h-[min(32rem,70dvh)] overflow-y-auto overscroll-contain md:max-h-[min(24rem,65dvh)]">
            {state.notifications.length ? state.notifications.map((notification) => {
              const isFollow = notification.kind === "new_follower";
              const isGenerated=notification.kind==='design_generated';
              const isPublished=notification.kind==='design_published';
              const href = isGenerated ? `/studio?job=${encodeURIComponent(notification.target_id)}` : isFollow ? `/profile/${encodeURIComponent(notification.actor_username)}` : `/design/${encodeURIComponent(notification.target_id)}`;
              return (
                <Link key={notification.id} href={href} onClick={() => { void markRead(notification.id); setOpen(false); }} className={`flex items-start gap-3 border-b border-black/[0.05] px-4 py-4 transition hover:bg-[#f7f9fa] md:py-3 ${notification.read_at ? "" : "bg-[#f4fbfb]"}`}>
                  <span className={`relative grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full ${isFollow ? "bg-magenta/10 text-magenta" : "bg-cyan/20 text-[#14666b]"}`}>
                    {notification.actor_avatar_url ? <img src={notification.actor_avatar_url} alt="" className="h-full w-full object-cover" /> : isFollow ? <UserRoundPlus size={16} /> : <Sparkles size={16} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-sm leading-5 text-[#1d1d1f]">
                      {isGenerated ? 'Your three design directions are ready.' : isPublished ? 'Your design is now published.' : <><b>{notification.actor_display_name || `@${notification.actor_username}`}</b>{notification.actor_verified ? <BadgeCheck size={13} className="ml-1 inline text-cyan" aria-label="Verified account" /> : null}{isFollow ? " followed you" : " published a new design"}</>}
                    </span>
                    <span className="mt-1 block text-[11px] text-black/40">{new Date(notification.created_at).toLocaleString()}</span>
                  </span>
                  {!notification.read_at ? <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${isFollow ? "bg-magenta" : "bg-cyan"}`} /> : null}
                </Link>
              );
            }) : (
              <div className="px-5 py-10 text-center">
                <Bell size={20} className="mx-auto text-black/25" />
                <p className="mt-3 text-sm font-semibold text-black/65">You’re all caught up.</p>
                <p className="mt-1 text-xs text-black/40">New follows and creator posts will appear here.</p>
              </div>
            )}
          </div>
        </section>
      </>, document.body) : null}
    </div>
  );
}