"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, ImagePlus, Upload, X } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { fetchCategories, type ApiCategory } from "@/lib/catalog";
import AuthModal from "@/components/auth-modal";
import { showToast } from "@/lib/toast";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const inputClass = "w-full rounded-2xl border border-black/[0.12] bg-[#f5f5f7] px-4 py-3 text-sm outline-none transition placeholder:text-black/35 focus:border-cyan";

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read that image."));
    reader.readAsDataURL(file);
  });
}

export default function PublishDesignPage() {
  const router = useRouter();
  const { user, token } = useAuth();
  const [categories, setCategories] = useState<ApiCategory[]>([]);
  const [categorySlug, setCategorySlug] = useState("");
  const [imageData, setImageData] = useState("");
  const [imageName, setImageName] = useState("");
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishedId, setPublishedId] = useState<string | null>(null);
  const [pendingApproval, setPendingApproval] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const api = process.env.NEXT_PUBLIC_CORE_API_URL || "/core-api";
    fetchCategories(api)
      .then((result) => {
        setCategories(result);
        if (result.length) setCategorySlug(result[0].slug);
      })
      .catch(() => setError("Could not load design categories. Try refreshing the page."));
  }, []);

  async function acceptFile(file?: File) {
    if (!file) return;
    setError(null);
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setError("Choose a PNG, JPEG, or WebP image.");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setError("Images can be up to 5 MB. Resize or compress the image and try again.");
      return;
    }
    try {
      setImageData(await fileToDataUrl(file));
      setImageName(file.name);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not read that image.");
    }
  }

  async function publish(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!token) {
      setAuthOpen(true);
      return;
    }
    if (!imageData) {
      setError("Add an image before publishing.");
      return;
    }
    if (!categorySlug) {
      setError("Choose a category before publishing.");
      return;
    }

    setPublishing(true);
    const form = new FormData(event.currentTarget);
    const payload = {
      category_slug: categorySlug,
      title: String(form.get("title") || "").trim(),
      prompt: String(form.get("description") || "").trim() || null,
      asset_url: imageData,
      visibility: "public",
      tags: String(form.get("tags") || "").split(",").map((tag) => tag.trim()).filter(Boolean)
    };

    try {
      const api = process.env.NEXT_PUBLIC_CORE_API_URL || "/core-api";
      const response = await fetch(`${api}/designs`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error || "Could not publish this design.");
      setPublishedId(data.id);
      setPendingApproval(data.publication_status === "pending");
      showToast(data.publication_status==='pending'?'Submitted for admin approval. Your image stays private.':'Your design is now published.');
      window.dispatchEvent(new Event('dooniq:notifications'));
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not publish this design.");
    } finally {
      setPublishing(false);
    }
  }

  if (publishedId) {
    return (
      <main className="mx-auto grid min-h-[65vh] max-w-2xl place-items-center px-4 py-12 text-center text-[#1d1d1f]">
        <div>
          <span className="mx-auto grid h-16 w-16 place-items-center rounded-3xl bg-lime/20 text-charcoal"><CheckCircle2 size={30} /></span>
          <p className="mt-5 text-[11px] font-bold uppercase tracking-[0.22em] text-black/40">{pendingApproval ? "Pending approval" : "Live on Dooniq"}</p>
          <h1 className="mt-2 text-3xl font-black tracking-tight">{pendingApproval ? "Your image is awaiting review." : "Your design is published."}</h1>
          <p className="mt-2 text-sm text-black/55">{pendingApproval ? "It stays private until an admin approves publication." : "It’s public in Explore and on your portfolio."}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link href={`/design/${encodeURIComponent(publishedId)}`} className="inline-flex items-center gap-2 rounded-full bg-[#1d1d1f] px-5 py-3 text-sm font-bold text-white transition hover:bg-cyan hover:text-charcoal">
              View design <ArrowRight size={15} />
            </Link>
            {user ? <Link href={`/profile/${encodeURIComponent(user.username)}`} className="rounded-full border border-black/[0.12] bg-white px-5 py-3 text-sm font-semibold">View portfolio</Link> : null}
            <button onClick={() => { setPublishedId(null); setImageData(""); setImageName(""); }} className="rounded-full px-4 py-3 text-sm font-semibold text-black/55 hover:text-black">Publish another</button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 text-[#1d1d1f] sm:px-6 sm:py-12">
      <div className="mb-8 max-w-2xl">
        <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-black/40">Creator studio</p>
        <h1 className="mt-2 text-3xl font-black tracking-tight sm:text-5xl">Put your work out there.</h1>
        <p className="mt-3 text-sm leading-6 text-black/55 sm:text-base sm:leading-7">Upload a finished design, add its story, and publish it to Explore and your portfolio.</p>
      </div>

      <form onSubmit={publish} className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr] lg:gap-10">
        <div>
          <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(event) => acceptFile(event.target.files?.[0])} />
          <div
            onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => { event.preventDefault(); setDragging(false); acceptFile(event.dataTransfer.files[0]); }}
            className={`relative grid min-h-[420px] place-items-center overflow-hidden rounded-[28px] border-2 border-dashed transition sm:min-h-[560px] ${dragging ? "border-cyan bg-cyan/5" : "border-black/[0.16] bg-white"}`}
          >
            {imageData ? (
              <>
                <img src={imageData} alt="Design preview" className="absolute inset-0 h-full w-full object-contain p-4" />
                <button type="button" onClick={() => { setImageData(""); setImageName(""); }} aria-label="Remove uploaded image" className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full bg-white/90 text-black shadow-md backdrop-blur hover:text-magenta"><X size={17} /></button>
                <span className="absolute bottom-4 left-4 max-w-[80%] truncate rounded-full bg-black/75 px-3 py-1.5 text-xs font-semibold text-white">{imageName}</span>
              </>
            ) : (
              <button type="button" onClick={() => inputRef.current?.click()} className="relative z-10 flex flex-col items-center px-6 py-12 text-center">
                <span className="grid h-16 w-16 place-items-center rounded-3xl bg-[#1d1d1f] text-cyan"><ImagePlus size={27} /></span>
                <span className="mt-5 text-lg font-black">Drop your design here</span>
                <span className="mt-1 text-sm text-black/50">or browse files</span>
                <span className="mt-4 inline-flex items-center gap-2 rounded-full border border-black/[0.12] bg-white px-4 py-2 text-xs font-bold text-black/65"><Upload size={13} /> Choose image</span>
                <span className="mt-4 text-[11px] text-black/40">PNG, JPEG, or WebP · up to 5 MB</span>
              </button>
            )}
          </div>
        </div>

        <div className="h-fit rounded-3xl border border-black/[0.08] bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_12px_32px_rgba(0,0,0,0.05)] sm:p-7">
          <label className="block text-xs font-bold uppercase tracking-[0.16em] text-black/40">Title</label>
          <input name="title" required maxLength={160} placeholder="Give this design a name" className={`mt-2 ${inputClass}`} />

          <label className="mt-5 block text-xs font-bold uppercase tracking-[0.16em] text-black/40">Category</label>
          <select value={categorySlug} onChange={(event) => setCategorySlug(event.target.value)} required className={`mt-2 ${inputClass}`}>
            <option value="" disabled>{categories.length ? "Choose a category" : "Loading categories…"}</option>
            {categories.map((category) => <option key={category.id} value={category.slug}>{category.name}</option>)}
          </select>

          <label className="mt-5 block text-xs font-bold uppercase tracking-[0.16em] text-black/40">About this design <span className="font-medium normal-case tracking-normal text-black/35">(optional)</span></label>
          <textarea name="description" maxLength={2000} rows={4} placeholder="The idea, process, materials, or what inspired it…" className={`mt-2 resize-y ${inputClass}`} />

          <label className="mt-5 block text-xs font-bold uppercase tracking-[0.16em] text-black/40">Tags <span className="font-medium normal-case tracking-normal text-black/35">(comma-separated)</span></label>
          <input name="tags" maxLength={300} placeholder="minimal, editorial, summer" className={`mt-2 ${inputClass}`} />

          <div className="mt-5 flex items-start gap-2 rounded-2xl bg-[#f5f5f7] p-3 text-xs leading-5 text-black/55">
            <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-cyan" /> Publishing makes this design public in Explore and your portfolio. Only upload work you own or have permission to share.
          </div>

          {!user ? <p className="mt-4 text-center text-xs font-semibold text-black/50">Sign in is required to publish.</p> : null}
          {error ? <p className="mt-4 text-sm font-semibold text-magenta">{error}</p> : null}
          <button disabled={publishing || categories.length === 0} className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#1d1d1f] px-6 py-4 text-sm font-bold text-white transition hover:bg-cyan hover:text-charcoal disabled:opacity-50">
            {publishing ? "Publishing…" : "Publish design"} <ArrowRight size={15} />
          </button>
        </div>
      </form>

      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} />
    </main>
  );
}
