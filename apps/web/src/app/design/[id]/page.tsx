"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  Bookmark,
  BriefcaseBusiness,
  Check,
  ChevronRight,
  Heart,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  Wand2,
  Zap
} from "lucide-react";
import { FeedCard } from "@/components/feed-card";
import AuthModal from "@/components/auth-modal";
import { creditsFor, fetchCategories, fetchDesign, fetchDesigns, toTile, type Tile } from "@/lib/catalog";
import { useAuth } from "@/lib/auth";


export default function DesignPage() {
  return (
    <Suspense fallback={null}>
      <DesignPageInner />
    </Suspense>
  );
}

function DesignPageInner() {
  const params = useParams();
  const id = String(params?.id || "");
  const { user, token } = useAuth();

  const [tiles, setTiles] = useState<Tile[]>([]);
  const [tile, setTile] = useState<Tile | undefined>();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [imageError, setImageError] = useState(false);
  const [activeImage, setActiveImage] = useState(0);
  const [liked, setLiked] = useState(false);
  const [saved, setSaved] = useState(false);
  const [interactionPending, setInteractionPending] = useState(false);
  const [interactionError, setInteractionError] = useState<string | null>(null);
  const [buyState, setBuyState] = useState<"idle" | "buying" | "owned" | "error">("idle");
  const [buyError, setBuyError] = useState<string | null>(null);
  const [authOpen, setAuthOpen] = useState(false);

  async function buyDesign() {
    if (!token) {
      setAuthOpen(true);
      return;
    }
    setBuyState("buying");
    setBuyError(null);
    try {
      const coreApiUrl = process.env.NEXT_PUBLIC_CORE_API_URL || "/core-api";
      const res = await fetch(`${coreApiUrl}/designs/${encodeURIComponent(id)}/purchase`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Purchase failed");
      setBuyState("owned");
    } catch (err: any) {
      setBuyState("error");
      setBuyError(err?.message || "Purchase failed");
    }
  }

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    setTile(undefined);
    setImageError(false);
    setActiveImage(0);
    const coreApiUrl = process.env.NEXT_PUBLIC_CORE_API_URL || "/core-api";
    Promise.all([fetchCategories(coreApiUrl), fetchDesign(coreApiUrl, id), fetchDesigns(coreApiUrl, { limit: 100 })])
      .then(([apiCategories, design, apiDesigns]) => {
        if (!active) return;
        const apiTiles = apiDesigns.map((design) => toTile(design, apiCategories));
        setTiles(apiTiles);
        setTile(design ? toTile(design, apiCategories) : undefined);
      })
      .catch(() => { if (active) setLoadError("Could not load this design."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, retry]);

  useEffect(() => {
    let active = true;
    setLiked(false);
    setSaved(false);
    setBuyState("idle");
    setInteractionError(null);
    setInteractionPending(false);
    if (!token) return;
    setInteractionPending(true);
    const coreApiUrl = process.env.NEXT_PUBLIC_CORE_API_URL || "/core-api";
    fetch(`${coreApiUrl}/designs/${encodeURIComponent(id)}/interactions`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load saved state");
        return response.json();
      })
      .then((data) => {
        if (!active) return;
        setLiked(Boolean(data.liked));
        setSaved(Boolean(data.saved));
        setBuyState(data.owned ? "owned" : "idle");
      })
      .catch((error) => { if (active) setInteractionError(error.message); })
      .finally(() => { if (active) setInteractionPending(false); });
    return () => { active = false; };
  }, [id, token, retry]);

  async function toggleInteraction(kind: "like" | "save") {
    if (!token) { setAuthOpen(true); return; }
    setInteractionPending(true);
    setInteractionError(null);
    try {
      const coreApiUrl = process.env.NEXT_PUBLIC_CORE_API_URL || "/core-api";
      const response = await fetch(`${coreApiUrl}/designs/${encodeURIComponent(id)}/${kind}`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error || "Could not update this design");
      if (kind === "like") setLiked(Boolean(data.active)); else setSaved(Boolean(data.active));
      toggleLocal(kind === "like" ? "liked" : "saved", Boolean(data.active));
      window.dispatchEvent(new Event("dooniq:taste"));
    } catch (error: any) {
      setInteractionError(error?.message || "Could not update this design");
    } finally { setInteractionPending(false); }
  }

  const credits = tile ? creditsFor(tile.id) : 0;

  const gallery = useMemo(() => {
    if (!tile) return [];
    return [tile.image];
  }, [tile]);

  const similar = useMemo(() => {
    if (!tile) return [];
    const sameCategory = tiles.filter((t) => t.id !== tile.id && t.category === tile.category);
    const rest = tiles.filter((t) => t.id !== tile.id && t.category !== tile.category);
    return [...sameCategory, ...rest].slice(0, 10);
  }, [tile, tiles]);

  if (!tile) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-24 text-center text-[#1d1d1f]">
        <h1 className="text-2xl font-black">{loading ? "Loading design..." : loadError ? "Design unavailable" : "Design not found"}</h1>
        <p className="mt-2 text-sm text-black/50">{loadError || (loading ? "" : "It may have been removed, or the link is off.")}</p>
        {loadError ? <button onClick={() => setRetry((value) => value + 1)} className="mt-4 inline-flex items-center gap-2 font-semibold underline"><RotateCcw size={14} />Retry</button> : null}
        <Link href="/explore" className="mt-6 inline-flex items-center gap-2 rounded-full bg-[#1d1d1f] px-6 py-3 text-sm font-bold text-white">Back to Explore</Link>
      </main>
    );
  }

  const remixHref = user
    ? `/studio?source=${encodeURIComponent(tile.id)}&prompt=${encodeURIComponent(tile.remixPrompt || "")}`
    : "/studio";

  function toggleLocal(key: "liked" | "saved", value: boolean) {
    try {
      const set = new Set(JSON.parse(localStorage.getItem(key) || "[]"));
      if (value) set.add(id); else set.delete(id);
      localStorage.setItem(key, JSON.stringify(Array.from(set)));
    } catch {}
  }

  return (
    <main className="mx-auto max-w-7xl px-3 py-5 text-[#1d1d1f] sm:px-5 sm:py-8 lg:px-8">
      {/* Breadcrumb */}
      <nav className="mb-5 flex items-center gap-1.5 text-xs text-black/45 sm:text-sm">
        <Link href="/" className="hover:text-black">Home</Link>
        <ChevronRight size={13} />
        <Link href="/explore" className="hover:text-black">Explore</Link>
        <ChevronRight size={13} />
        <Link href={`/explore?category=${encodeURIComponent(tile.category)}`} className="hover:text-black">{tile.category}</Link>
        <ChevronRight size={13} />
        <span className="truncate font-semibold text-black/70">{tile.title}</span>
      </nav>

      <div className="grid gap-8 lg:grid-cols-[1.15fr_1fr] lg:gap-12">
        {/* Gallery — sticky on desktop */}
        <div className="lg:sticky lg:top-24 lg:self-start">
          <div className="overflow-hidden rounded-[28px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.05),0_16px_44px_rgba(0,0,0,0.08)]">
            <div className="relative">
              {imageError ? <div role="alert" className="grid aspect-[4/5] place-content-center gap-3 text-center text-sm text-black/60"><p>Image unavailable.</p><button onClick={() => setRetry((value) => value + 1)} className="font-semibold underline">Retry</button></div> : <img
                src={gallery[activeImage]}
                alt={tile.title}
                className="aspect-[4/5] w-full object-cover"
                onError={() => setImageError(true)}
              />}
              <span className="absolute left-4 top-4 inline-flex items-center gap-1.5 rounded-full bg-[#1d1d1f]/85 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-white backdrop-blur">
                <Sparkles size={11} className="text-cyan" /> Remixable
              </span>
            </div>
          </div>
          <div className="mt-3 flex gap-3">
            {gallery.map((src, index) => (
              <button
                key={index}
                onClick={() => setActiveImage(index)}
                aria-label={`View image ${index + 1}`}
                className={`h-16 w-16 overflow-hidden rounded-2xl border-2 bg-white transition sm:h-20 sm:w-20 ${activeImage === index ? "border-[#1d1d1f]" : "border-transparent opacity-60 hover:opacity-100"}`}
              >
                <img
                  src={src}
                  alt=""
                  className="h-full w-full object-cover"
                  onError={(event) => { event.currentTarget.style.visibility = "hidden"; }}
                />
              </button>
            ))}
          </div>
        </div>

        {/* Buy / remix panel */}
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-black/40">{tile.category}</p>
          <h1 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">{tile.title}</h1>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {tile.tags.map((tag) => (
              <span key={tag} className="rounded-full bg-black/[0.05] px-3 py-1 text-xs font-semibold text-black/55">#{tag}</span>
            ))}
          </div>

          <div className="mt-5 flex items-end gap-3">
            <p className="text-3xl font-black tracking-tight">{credits} <span className="text-base font-bold text-black/50">credits</span></p>
          </div>

          <p className="mt-5 text-sm leading-6 text-black/60 sm:text-[15px] sm:leading-7">
            {tile.remixPrompt || "A direction ready to make your own."}
          </p>

          {/* Primary actions */}
          <div className="mt-7 flex flex-col gap-3">
            <Link href={remixHref} className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#1d1d1f] px-6 py-4 text-sm font-bold text-white transition hover:bg-cyan hover:text-charcoal">
              <Wand2 size={17} /> Remix with AI
            </Link>
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={buyDesign}
                disabled={buyState === "buying" || buyState === "owned"}
                className={`inline-flex items-center justify-center gap-2 rounded-full border px-5 py-3.5 text-sm font-bold transition disabled:opacity-70 ${buyState === "owned" ? "border-lime bg-lime text-charcoal" : "border-black/[0.15] bg-white text-[#1d1d1f] hover:border-black"}`}
              >
                {buyState === "owned" ? <><Check size={16} /> Owned</> : buyState === "buying" ? "Buying…" : <><ShoppingBag size={16} /> Buy · {credits} credits</>}
              </button>
              <Link href="/studio" className="inline-flex items-center justify-center gap-2 rounded-full border border-black/[0.15] bg-white px-5 py-3.5 text-sm font-bold text-[#1d1d1f] transition hover:border-cyan hover:text-cyan">
                <Zap size={16} /> Generate variations
              </Link>
            </div>
            {buyError ? <p className="text-center text-sm font-semibold text-magenta">{buyError}</p> : null}
            <div className="grid grid-cols-3 gap-3">
              <button
                onClick={() => void toggleInteraction("like")}
                disabled={interactionPending}
                className={`inline-flex items-center justify-center gap-2 rounded-full border px-4 py-3 text-xs font-bold transition ${liked ? "border-magenta bg-magenta text-white" : "border-black/[0.12] bg-white text-black/70 hover:border-black/30"}`}
              >
                <Heart size={15} /> {liked ? "Loved" : "Love"}
              </button>
              <button
                onClick={() => void toggleInteraction("save")}
                disabled={interactionPending}
                className={`inline-flex items-center justify-center gap-2 rounded-full border px-4 py-3 text-xs font-bold transition ${saved ? "border-cyan bg-cyan text-charcoal" : "border-black/[0.12] bg-white text-black/70 hover:border-black/30"}`}
              >
                <Bookmark size={15} /> {saved ? "Saved" : "Save"}
              </button>
              <Link href="/marketplace" className="inline-flex items-center justify-center gap-2 rounded-full border border-black/[0.12] bg-white px-4 py-3 text-xs font-bold text-black/70 transition hover:border-black/30">
                <BriefcaseBusiness size={15} /> Hire creator
              </Link>
            </div>
            {interactionError ? <p role="alert" className="text-center text-sm font-semibold text-magenta">{interactionError}</p> : null}
          </div>

        </div>
      </div>

      {/* Similar designs */}
      <section className="mt-14 sm:mt-20">
        <div className="mb-5 flex items-end justify-between sm:mb-7">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-black/40">Keep browsing</p>
            <h2 className="mt-1.5 text-2xl font-black tracking-tight sm:text-3xl">Similar designs</h2>
          </div>
          <Link href={`/explore?category=${encodeURIComponent(tile.category)}`} className="hidden shrink-0 items-center gap-1.5 rounded-full border border-black/[0.12] bg-white px-4 py-2 text-sm font-semibold transition hover:bg-[#1d1d1f] hover:text-white sm:inline-flex">
            More {tile.category}
            <ChevronRight size={15} />
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {similar.map((item) => <FeedCard key={item.id} tile={item} />)}
        </div>
      </section>

      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} />
    </main>
  );
}
