"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BadgeCheck, UserPlus, Users } from "lucide-react";
import { useAuth } from "@/lib/auth";

type SuggestedPerson = {
  id: string;
  username: string;
  display_name?: string;
  avatar_url?: string;
  verified?: boolean;
  bio?: string;
  follower_count: number;
  design_count: number;
};

export function SuggestedPeople({ title = "Creators to follow" }: { title?: string }) {
  const { user, token } = useAuth();
  const [people, setPeople] = useState<SuggestedPerson[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busyUser, setBusyUser] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setPeople([]);
      setFailed(false);
      setLoaded(true);
      return;
    }
    let active = true;
    setLoaded(false);
    setFailed(false);
    const apiUrl = process.env.NEXT_PUBLIC_CORE_API_URL || "/core-api";
    let latestRequest = 0;
    const load = () => {
    const request = ++latestRequest;
    fetch(`${apiUrl}/users/recommended?limit=8`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store"
    })
      .then((response) => {
        if (!response.ok) throw new Error(`recommendations failed: ${response.status}`);
        return response.json();
      })
      .then((result) => {
        if (active && request === latestRequest) { setPeople(Array.isArray(result) ? result : []); setFailed(false); }
      })
      .catch(() => {
        if (active && request === latestRequest) {
          setPeople([]);
          setFailed(true);
        }
      })
      .finally(() => {
        if (active && request === latestRequest) setLoaded(true);
      });
    };
    load();
    const interval = window.setInterval(load, 60_000);
    window.addEventListener("dooniq:recommendations", load);
    window.addEventListener("focus", load);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("dooniq:recommendations", load);
      window.removeEventListener("focus", load);
    };
  }, [token]);

  async function follow(username: string) {
    if (!token || busyUser) return;
    setBusyUser(username);
    try {
      const apiUrl = process.env.NEXT_PUBLIC_CORE_API_URL || "/core-api";
      const response = await fetch(`${apiUrl}/users/${encodeURIComponent(username)}/follow`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` }
      });
      if (response.ok) setPeople((current) => current.filter((person) => person.username !== username));
    } finally {
      setBusyUser(null);
    }
  }

  if (!user || !token || !loaded || failed) return null;

  return (
    <section className="border-y border-black/[0.08] py-6" aria-labelledby="suggested-people-heading">
      <div className="mb-4 flex items-center justify-between gap-4">
        <div>
          <h2 id="suggested-people-heading" className="flex items-center gap-2 text-base font-black text-[#1d1d1f]">
            <Users size={17} className="text-cyan" /> {title}
          </h2>
          <p className="mt-1 text-xs text-black/45">People making work on Dooniq.</p>
        </div>
        <Link href="/explore" className="shrink-0 text-xs font-bold text-black/55 transition hover:text-[#1d1d1f]">Explore people</Link>
      </div>
      {people.length ? (
        <div className="flex gap-3 overflow-x-auto pb-1 [scrollbar-width:none]">
          {people.map((person) => (
            <article key={person.id} className="flex w-[250px] shrink-0 items-center gap-3 rounded-lg border border-black/[0.08] bg-white p-3">
              <Link href={`/profile/${encodeURIComponent(person.username)}`} className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full bg-[#eef7f7] text-sm font-black text-[#1d1d1f]">
                {person.avatar_url ? <img src={person.avatar_url} alt="" className="h-full w-full object-cover" /> : person.username.slice(0, 1).toUpperCase()}
              </Link>
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center gap-1">
                  <Link href={`/profile/${encodeURIComponent(person.username)}`} className="min-w-0 truncate text-sm font-bold text-[#1d1d1f] hover:underline">
                    {person.display_name || person.username}
                  </Link>
                  {person.verified ? <BadgeCheck size={13} className="shrink-0 text-cyan" aria-label="Verified account" /> : null}
                </div>
                <p className="truncate text-xs text-black/45">@{person.username} · {person.design_count} designs</p>
              </div>
              <button
                type="button"
                onClick={() => void follow(person.username)}
                disabled={busyUser !== null}
                aria-label={`Follow ${person.username}`}
                title={`Follow ${person.username}`}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#1d1d1f] text-white transition hover:bg-cyan hover:text-charcoal disabled:opacity-50"
              >
                <UserPlus size={15} />
              </button>
            </article>
          ))}
        </div>
      ) : (
        <p className="py-3 text-sm text-black/50">You’re following everyone suggested right now. Check back as more creators join.</p>
      )}
    </section>
  );
}