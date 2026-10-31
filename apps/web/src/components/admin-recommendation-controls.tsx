"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BadgeCheck, ChevronLeft, ChevronRight, RotateCcw, Search } from "lucide-react";
import { useAuth } from "@/lib/auth";

type Account = {
  id: string;
  username: string;
  display_name?: string | null;
  avatar_url?: string | null;
  verified: boolean;
  excluded: boolean;
  reason?: "test_account" | "admin_decision" | null;
};
type ControlList = { users: Account[]; total: number; excluded_count: number };
const PAGE_SIZE = 25;

export function AdminRecommendationControls({ profileId }: { profileId: string }) {
  const { user, token } = useAuth();
  const allowed = Boolean(token && user?.id === profileId && user?.roles?.includes("admin"));
  const [data, setData] = useState<ControlList | null>(null);
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const api = process.env.NEXT_PUBLIC_CORE_API_URL || "/core-api";

  useEffect(() => {
    if (!allowed) { setData(null); return; }
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setLocked(false);
    const timer = window.setTimeout(async () => {
      try {
        const query = new URLSearchParams({ q: search, limit: String(PAGE_SIZE), offset: String(offset) });
        const response = await fetch(`${api}/admin/recommendation-controls?${query}`, {
          headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: controller.signal
        });
        if (response.status === 401 || response.status === 403) { setData(null); setLocked(true); return; }
        if (!response.ok) throw new Error("Could not load recommendation exclusions.");
        const next = await response.json();
        if (!controller.signal.aborted) setData(next);
      } catch (failure: any) {
        if (failure?.name !== "AbortError") setError(failure?.message || "Could not load recommendation exclusions.");
      } finally { if (!controller.signal.aborted) setLoading(false); }
    }, 200);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [allowed, api, token, search, offset, revision]);

  async function update(account: Account, excluded: boolean, reason: string) {
    if (!allowed || pending) return;
    setPending(account.id);
    setError(null);
    try {
      const response = await fetch(`${api}/admin/recommendation-controls/${encodeURIComponent(account.id)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ excluded, reason })
      });
      if (response.status === 401 || response.status === 403) { setData(null); setLocked(true); return; }
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error || "Could not update this account.");
      setRevision((value) => value + 1);
      window.dispatchEvent(new Event("dooniq:recommendations"));
    } catch (failure: any) { setError(failure?.message || "Could not update this account."); }
    finally { setPending(null); }
  }

  if (!allowed || locked) return null;
  return (
    <section aria-labelledby="recommendation-controls-heading" className="mt-12 border-t border-black/10 pt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="recommendation-controls-heading" className="text-lg font-bold text-[#1d1d1f]">Recommendation exclusions</h2>
          <p className="mt-1 text-xs text-black/50">{data ? `${data.excluded_count} excluded · ${data.total} matching accounts` : "Loading accounts..."}</p>
        </div>
        <button type="button" aria-label="Refresh exclusions" title="Refresh exclusions" onClick={() => setRevision((value) => value + 1)} className="grid h-10 w-10 place-items-center rounded-md border border-black/10 hover:bg-black/5"><RotateCcw size={16} /></button>
      </div>
      <label className="mt-5 flex max-w-md items-center gap-2 border-b border-black/20 py-2">
        <Search size={16} className="shrink-0 text-black/45" />
        <input aria-label="Search recommendation accounts" placeholder="Search accounts" maxLength={100} value={search} onChange={(event) => { setSearch(event.target.value); setOffset(0); }} className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
      </label>
      {error ? <p role="alert" className="mt-4 text-sm text-magenta">{error}</p> : null}
      {loading ? <p role="status" className="mt-4 text-xs text-black/50">Loading exclusions...</p> : null}
      <ul className="mt-3 divide-y divide-black/10">
        {data?.users.map((account) => (
          <li key={account.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4 py-4">
            <div className="min-w-0">
              <div className="flex min-w-0 items-center gap-2">
                {account.avatar_url ? <img src={account.avatar_url} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" /> : null}
                <Link href={`/profile/${encodeURIComponent(account.username)}`} className="min-w-0 truncate text-sm font-semibold hover:underline">{account.display_name || account.username}</Link>
                {account.verified ? <BadgeCheck size={14} className="shrink-0 text-cyan" aria-label="Verified account" /> : null}
              </div>
              <p className="mt-1 truncate text-xs text-black/45">@{account.username}</p>
              <select aria-label={`Exclusion reason for @${account.username}`} value={account.reason || "admin_decision"} disabled={!account.excluded || loading || pending !== null} onChange={(event) => void update(account, account.excluded, event.target.value)} className="mt-2 w-full max-w-48 rounded-md border border-black/10 bg-white px-2 py-2 text-xs disabled:opacity-50">
                <option value="admin_decision">Admin decision</option>
                <option value="test_account">Test account</option>
              </select>
            </div>
            <label className="flex min-h-10 shrink-0 items-center gap-2 text-xs font-semibold">
              <input type="checkbox" aria-label={`Exclude @${account.username}`} checked={account.excluded} disabled={loading || pending !== null} onChange={(event) => void update(account, event.target.checked, account.reason || "admin_decision")} className="h-4 w-4 accent-[#14666b]" />Exclude
            </label>
          </li>
        ))}
      </ul>
      {!loading && data?.users.length === 0 ? <p className="py-6 text-sm text-black/50">No matching accounts.</p> : null}
      <div className="mt-4 flex items-center justify-end gap-3 text-xs text-black/50">
        <span>{data?.total ? `${offset + 1}–${Math.min(offset + PAGE_SIZE, data.total)} of ${data.total}` : "0 accounts"}</span>
        <button aria-label="Previous accounts" title="Previous accounts" disabled={offset === 0 || loading} onClick={() => setOffset((value) => Math.max(0, value - PAGE_SIZE))} className="grid h-10 w-10 place-items-center rounded-md border border-black/10 disabled:opacity-30"><ChevronLeft size={16} /></button>
        <button aria-label="Next accounts" title="Next accounts" disabled={!data || offset + PAGE_SIZE >= data.total || loading} onClick={() => setOffset((value) => value + PAGE_SIZE)} className="grid h-10 w-10 place-items-center rounded-md border border-black/10 disabled:opacity-30"><ChevronRight size={16} /></button>
      </div>
    </section>
  );
}