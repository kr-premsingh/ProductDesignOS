"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BadgeCheck, ChevronLeft, ChevronRight, RotateCcw, Search, UserRound } from "lucide-react";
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
    <section aria-labelledby="recommendation-controls-heading" className="mt-10 border-t border-black/[0.08] pt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="recommendation-controls-heading" className="text-lg font-bold text-[#1d1d1f]">Recommendation exclusions</h2>
          <p className="mt-1 text-sm text-black/50">Choose which accounts appear in creator recommendations.</p>
        </div>
        <div className="flex items-center gap-3">
          <p className="text-xs font-medium text-black/50" aria-live="polite">{data ? `${data.excluded_count} excluded · ${data.total} accounts` : "Loading accounts..."}</p>
          <button type="button" aria-label="Refresh exclusions" title="Refresh exclusions" onClick={() => setRevision((value) => value + 1)} className="grid h-11 w-11 shrink-0 place-items-center rounded-md border border-black/10 bg-white text-black/65 transition hover:border-cyan hover:text-[#1d1d1f] disabled:opacity-40" disabled={loading}><RotateCcw size={16} /></button>
        </div>
      </div>
      <label className="mt-5 flex h-11 max-w-lg items-center gap-2 rounded-md border border-black/10 bg-white px-3 text-black/45 transition focus-within:border-cyan focus-within:ring-2 focus-within:ring-cyan/20">
        <Search size={17} className="shrink-0" />
        <input aria-label="Search recommendation accounts" placeholder="Search accounts" maxLength={100} value={search} onChange={(event) => { setSearch(event.target.value); setOffset(0); }} className="min-w-0 flex-1 bg-transparent text-sm text-[#1d1d1f] outline-none placeholder:text-black/40" />
      </label>
      {error ? <p role="alert" className="mt-4 text-sm text-magenta">{error}</p> : null}
      {loading ? <p role="status" className="mt-4 text-sm text-black/50">Loading accounts...</p> : null}
      <div aria-hidden="true" className="mt-5 hidden grid-cols-[minmax(0,1fr)_minmax(11rem,13rem)_6rem] gap-x-5 border-b border-black/[0.07] px-3 py-2 text-[11px] font-semibold text-black/45 sm:grid">
        <span>Account</span>
        <span>Exclusion reason</span>
        <span>Exclude</span>
      </div>
      <ul className="mt-4 divide-y divide-black/[0.07] border-y border-black/[0.07]">
        {data?.users.map((account) => (
          <li key={account.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 py-3.5 sm:grid-cols-[minmax(0,1fr)_minmax(11rem,13rem)_6rem] sm:gap-x-5 sm:py-3">
            <div className="col-span-2 flex min-w-0 items-center gap-3 sm:col-span-1">
              <span className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full bg-[#eef7f7] text-[#14666b]">
                {account.avatar_url ? <img src={account.avatar_url} alt="" className="h-full w-full object-cover" /> : <UserRound size={19} aria-hidden="true" />}
              </span>
              <div className="min-w-0">
                <div className="flex min-w-0 items-center gap-1.5">
                  <Link href={`/profile/${encodeURIComponent(account.username)}`} className="truncate text-sm font-semibold text-[#1d1d1f] hover:underline">{account.display_name || account.username}</Link>
                  {account.verified ? <BadgeCheck size={15} className="shrink-0 text-cyan" aria-label="Verified account" /> : null}
                </div>
                <p className="mt-0.5 truncate text-xs text-black/45">@{account.username}</p>
              </div>
            </div>
            <div className="col-span-2 grid grid-cols-[minmax(0,1fr)_6rem] items-center gap-3 pl-14 sm:col-span-1 sm:contents">
              <select aria-label={`Exclusion reason for @${account.username}`} value={account.reason || "admin_decision"} disabled={!account.excluded || loading || pending !== null} onChange={(event) => void update(account, account.excluded, event.target.value)} className="h-11 w-full min-w-0 rounded-md border border-black/10 bg-white px-3 text-sm text-[#1d1d1f] disabled:bg-[#f5f5f7] disabled:text-black/40 sm:col-start-2 sm:row-start-1">
                <option value="admin_decision">Admin decision</option>
                <option value="test_account">Test account</option>
              </select>
              <label className="col-start-2 flex min-h-11 w-24 cursor-pointer items-center gap-2 text-sm font-medium text-[#1d1d1f] sm:col-start-3 sm:row-start-1">
                <input type="checkbox" aria-label={`Exclude @${account.username}`} checked={account.excluded} disabled={loading || pending !== null} onChange={(event) => void update(account, event.target.checked, account.reason || "admin_decision")} className="h-4 w-4 accent-[#14666b]" />
                Exclude
              </label>
            </div>
          </li>
        ))}
      </ul>
      {!loading && data?.users.length === 0 ? <p className="py-8 text-center text-sm text-black/50">No matching accounts.</p> : null}
      <div className="mt-4 flex flex-wrap items-center justify-end gap-2 text-sm text-black/50">
        <span>{data?.total ? `${offset + 1}–${Math.min(offset + PAGE_SIZE, data.total)} of ${data.total}` : "0 accounts"}</span>
        <button aria-label="Previous accounts" title="Previous accounts" disabled={offset === 0 || loading} onClick={() => setOffset((value) => Math.max(0, value - PAGE_SIZE))} className="grid h-11 w-11 place-items-center rounded-md border border-black/10 bg-white text-black/65 transition hover:border-cyan hover:text-[#1d1d1f] disabled:cursor-not-allowed disabled:opacity-35"><ChevronLeft size={17} /></button>
        <button aria-label="Next accounts" title="Next accounts" disabled={!data || offset + PAGE_SIZE >= data.total || loading} onClick={() => setOffset((value) => value + PAGE_SIZE)} className="grid h-11 w-11 place-items-center rounded-md border border-black/10 bg-white text-black/65 transition hover:border-cyan hover:text-[#1d1d1f] disabled:cursor-not-allowed disabled:opacity-35"><ChevronRight size={17} /></button>
      </div>
    </section>
  );
}