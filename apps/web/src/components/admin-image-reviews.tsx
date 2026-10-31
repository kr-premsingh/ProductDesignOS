"use client";
import { useEffect,useState } from "react";
import { Check,ChevronLeft,ChevronRight,RotateCcw,X } from "lucide-react";
import { useAuth } from "@/lib/auth";

type Submission={id:string;title:string|null;asset_url:string;owner_username:string;reason:string;requested_visibility:string};
export function AdminImageReviews({profileId}:{profileId:string}) {
  const {user,token}=useAuth();
  const allowed=Boolean(token && user?.id===profileId && user?.roles?.includes("admin"));
  const [items,setItems]=useState<Submission[]>([]);
  const [total,setTotal]=useState(0);
  const [offset,setOffset]=useState(0);
  const [revision,setRevision]=useState(0);
  const [pending,setPending]=useState<string|null>(null);
  const [error,setError]=useState<string|null>(null);
  const [locked,setLocked]=useState(false);
  const [loading,setLoading]=useState(false);
  const api=process.env.NEXT_PUBLIC_CORE_API_URL||"/core-api";
  useEffect(()=>{
    if(!allowed){setItems([]);return;}
    const controller=new AbortController();
    setLoading(true);setError(null);setLocked(false);
    fetch(`${api}/admin/image-reviews?limit=25&offset=${offset}`,{headers:{Authorization:`Bearer ${token}`},cache:"no-store",signal:controller.signal})
      .then(async(response)=>{
        if(response.status===401||response.status===403){setLocked(true);setItems([]);return;}
        if(!response.ok)throw new Error("Could not load image approvals.");
        const data=await response.json();
        if(!controller.signal.aborted){setItems(Array.isArray(data.designs)?data.designs:[]);setTotal(data.total||0);}
      }).catch((failure)=>{if(failure.name!=="AbortError")setError(failure.message);})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[allowed,token,api,offset,revision]);
  async function review(id:string,decision:"approve"|"reject"){
    if(!allowed||pending)return;
    setPending(id);setError(null);
    try{
      const response=await fetch(`${api}/admin/image-reviews/${encodeURIComponent(id)}`,{method:"PATCH",headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},body:JSON.stringify({decision})});
      if(response.status===401||response.status===403){setLocked(true);setItems([]);return;}
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||"Review could not be saved.");
      setRevision(value=>value+1);
    }catch(failure:any){setError(failure.message||"Review could not be saved.");}
    finally{setPending(null);}
  }
  if(!allowed||locked)return null;
  return <section aria-labelledby="image-review-heading" className="mt-10 border-t border-black/10 pt-8">
    <div className="flex items-center justify-between gap-3"><div><h2 id="image-review-heading" className="text-lg font-bold">Image approvals</h2><p className="mt-1 text-xs text-black/50">{total} pending submissions</p></div><button aria-label="Refresh image approvals" title="Refresh image approvals" onClick={()=>setRevision(value=>value+1)} className="grid h-10 w-10 place-items-center rounded-md border border-black/10"><RotateCcw size={16}/></button></div>
    {error?<p role="alert" className="mt-4 text-sm text-magenta">{error}</p>:null}
    {loading?<p role="status" className="mt-4 text-xs text-black/50">Loading approvals...</p>:null}
    <ul className="mt-4 divide-y divide-black/10">{items.map(item=><li key={item.id} className="flex flex-wrap items-start gap-4 py-5">
      <a href={item.asset_url} target="_blank" rel="noreferrer" aria-label={`Inspect ${item.title||"submitted image"}`}><img src={item.asset_url} alt={item.title||"Submitted image"} className="h-28 w-28 rounded-md border border-black/10 bg-white object-contain"/></a>
      <div className="min-w-0 flex-1 basis-48"><h3 className="break-words text-sm font-semibold">{item.title||"Untitled"}</h3><p className="mt-1 text-xs text-black/50">@{item.owner_username} · {item.requested_visibility}</p><p className="mt-2 text-xs leading-5 text-black/60">{item.reason}</p>
        <div className="mt-3 flex flex-wrap gap-2"><button disabled={pending!==null} onClick={()=>void review(item.id,"approve")} aria-label={`Approve ${item.title||item.id}`} className="inline-flex min-h-10 items-center gap-1 rounded-md border border-black/15 px-3 text-xs font-semibold disabled:opacity-40"><Check size={14}/>Approve</button><button disabled={pending!==null} onClick={()=>void review(item.id,"reject")} aria-label={`Reject ${item.title||item.id}`} className="inline-flex min-h-10 items-center gap-1 rounded-md border border-black/15 px-3 text-xs font-semibold text-magenta disabled:opacity-40"><X size={14}/>Reject</button></div>
      </div>
    </li>)}</ul>
    {!loading&&items.length===0?<p className="py-5 text-sm text-black/50">No images awaiting approval.</p>:null}
    <div className="mt-3 flex justify-end gap-2"><button aria-label="Previous image approvals" title="Previous image approvals" disabled={offset===0||loading} onClick={()=>setOffset(value=>Math.max(0,value-25))} className="grid h-10 w-10 place-items-center rounded-md border border-black/10 disabled:opacity-30"><ChevronLeft size={16}/></button><button aria-label="Next image approvals" title="Next image approvals" disabled={offset+25>=total||loading} onClick={()=>setOffset(value=>value+25)} className="grid h-10 w-10 place-items-center rounded-md border border-black/10 disabled:opacity-30"><ChevronRight size={16}/></button></div>
  </section>;
}