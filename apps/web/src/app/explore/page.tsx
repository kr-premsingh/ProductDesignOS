"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Globe2, Search, Users } from "lucide-react";
import { FeedCard } from "@/components/feed-card";
import { SwipeDeck, readTaste, hydrateTaste } from "@/components/swipe-deck";
import { SuggestedPeople } from "@/components/suggested-people";
import AuthModal from "@/components/auth-modal";
import { useAuth } from "@/lib/auth";
import { fetchCategories, fetchDesigns, toTile, type Tile } from "@/lib/catalog";

export default function ExplorePage() {
  return (
    <Suspense fallback={null}>
      <ExplorePageInner />
    </Suspense>
  );
}

function ExplorePageInner() {
  const initialCategory = useSearchParams().get("category") || "All";
  const { user, token } = useAuth();
  const [categories, setCategories] = useState<string[]>([]);
  const [tiles, setTiles] = useState<Tile[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [catalogRetry, setCatalogRetry] = useState(0);
  const [followingError, setFollowingError] = useState<string | null>(null);
  const [followingTiles, setFollowingTiles] = useState<Tile[]>([]);
  const [followingLoading, setFollowingLoading] = useState(false);
  const [feedMode, setFeedMode] = useState<"public" | "following">("public");
  const [authOpen, setAuthOpen] = useState(false);
  const [filter, setFilter] = useState(initialCategory);
  const [search, setSearch] = useState("");
  const [tasteVersion, setTasteVersion] = useState(0);

  useEffect(() => {
    let active = true;
    setCatalogLoading(true);
    setCatalogError(null);
    const coreApiUrl = process.env.NEXT_PUBLIC_CORE_API_URL || "/core-api";
    Promise.all([fetchCategories(coreApiUrl), fetchDesigns(coreApiUrl, { limit: 100 })])
      .then(([apiCategories, apiDesigns]) => {
        if (active) {
          setCategories(apiCategories.map((category) => category.name));
          setTiles(apiDesigns.map((design) => toTile(design, apiCategories)));
        }
      })
      .catch(() => { if (active) { setTiles([]); setCatalogError("Could not load designs."); } })
      .finally(() => { if (active) setCatalogLoading(false); });
    return () => { active = false; };
  }, [catalogRetry]);

  useEffect(() => {
    if (feedMode !== "following" || !token) return;
    let active = true;
    setFollowingLoading(true);
    setFollowingError(null);
    const coreApiUrl = process.env.NEXT_PUBLIC_CORE_API_URL || "/core-api";
    Promise.all([
      fetchCategories(coreApiUrl),
      fetch(`${coreApiUrl}/feed/following?limit=100`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" })
        .then((response) => {
          if (!response.ok) throw new Error(`following feed failed: ${response.status}`);
          return response.json();
        })
    ])
      .then(([apiCategories, designs]) => {
        if (active) setFollowingTiles(designs.map((design: Parameters<typeof toTile>[0]) => toTile(design, apiCategories)));
      })
      .catch(() => {
        if (active) { setFollowingTiles([]); setFollowingError("Could not load your following feed."); }
      })
      .finally(() => {
        if (active) setFollowingLoading(false);
      });
    return () => {
      active = false;
    };
  }, [feedMode, token, catalogRetry]);

  // Re-rank Discover whenever a swipe verdict is recorded.
  useEffect(() => {
    hydrateTaste();
    const bump = () => setTasteVersion((v) => v + 1);
    window.addEventListener("dooniq:taste", bump);
    return () => window.removeEventListener("dooniq:taste", bump);
  }, []);

  const visibleTiles = useMemo(() => {
    const sourceTiles = feedMode === "following" ? followingTiles : tiles;
    const filtered = sourceTiles.filter((tile) => {
      const categoryMatches = filter === "All" || tile.category === filter;
      const searchMatches = `${tile.title} ${tile.tags.join(" ")} ${tile.category}`.toLowerCase().includes(search.toLowerCase());
      return categoryMatches && searchMatches;
    });
    // Taste-based re-rank: liked categories and liked tiles bubble up.
    const taste = readTaste();
    if (!taste.likes.length) return filtered;
    return [...filtered].sort((a, b) => {
      const score = (t: Tile) => (taste.categories[t.category] || 0) + (taste.likes.includes(t.id) ? 5 : 0);
      return score(b) - score(a);
    });
  }, [feedMode, filter, followingTiles, search, tiles, tasteVersion]);

  return (
    <main className="w-full px-4 py-5 text-[#1d1d1f] sm:px-6 lg:px-10 2xl:px-16">
      <div className="flex flex-col gap-4 border-b border-black/[0.08] pb-5 md:flex-row md:items-center md:justify-between">
        <div><h1 className="text-2xl font-black tracking-normal sm:text-3xl">For your next thing.</h1><p className="mt-1 text-sm text-black/50">Save what moves you. Make it yours.</p></div>
        <div className="flex w-full items-center gap-2 rounded-full border border-black/[0.1] bg-white px-4 py-2.5 shadow-sm md:w-[360px]">
          <Search size={17} className="shrink-0 text-black/45" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search ideas, styles, formats" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-black/40" />
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto py-5 [scrollbar-width:none]">
        {["All", ...categories].map((category) => <button key={category} onClick={() => setFilter(category)} className={`shrink-0 rounded-full border px-4 py-2 text-sm font-semibold transition ${filter === category ? "border-cyan bg-cyan text-charcoal" : "border-black/[0.1] bg-white text-black/70 hover:border-black/25"}`}>{category}</button>)}
      </div>

      <SwipeDeck tiles={tiles} />

      {catalogLoading && feedMode === "public" ? <p role="status" className="py-6 text-center text-sm text-black/50">Loading designs...</p> : null}
      {(feedMode === "public" ? catalogError : followingError) ? <div role="alert" className="flex items-center justify-center gap-3 py-6 text-sm"><p>{feedMode === "public" ? catalogError : followingError}</p><button onClick={() => setCatalogRetry((value) => value + 1)} className="font-semibold underline">Retry</button></div> : null}

      <SuggestedPeople />

      <div className="mb-4 mt-8 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">{feedMode === "following" ? "From people you follow" : "Public designs"}</h2>
          <p className="mt-0.5 text-xs text-black/45">{feedMode === "following" ? "New work from creators in your circle." : "Explore work shared by the Dooniq community."}</p>
        </div>
        <div className="inline-flex rounded-full border border-black/[0.1] bg-white p-1 shadow-sm" role="group" aria-label="Choose feed">
          <button type="button" aria-pressed={feedMode === "public"} onClick={() => setFeedMode("public")} className={`inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-bold transition ${feedMode === "public" ? "bg-[#1d1d1f] text-white" : "text-black/55 hover:text-[#1d1d1f]"}`}><Globe2 size={14} /> Public</button>
          <button type="button" aria-pressed={feedMode === "following"} onClick={() => user ? setFeedMode("following") : setAuthOpen(true)} className={`inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-bold transition ${feedMode === "following" ? "bg-[#1d1d1f] text-white" : "text-black/55 hover:text-[#1d1d1f]"}`}><Users size={14} /> Following</button>
        </div>
      </div>
      {followingLoading && feedMode === "following" ? <p className="py-16 text-center text-sm text-black/45">Loading your feed…</p> : null}
      {!followingLoading ? <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">{visibleTiles.map((tile) => <FeedCard key={tile.id} tile={tile} />)}</div> : null}
      {!followingLoading && !catalogLoading && !(feedMode === "public" ? catalogError : followingError) && !visibleTiles.length ? <p className="py-16 text-center text-sm text-black/50">{feedMode === "following" ? "Follow creators to see their public and follower-only designs here." : "Nothing matched that. Try a different search or category."}</p> : null}
      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} />
    </main>
  );
}
