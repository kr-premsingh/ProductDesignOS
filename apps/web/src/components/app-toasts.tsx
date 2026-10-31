"use client";
import { useEffect,useState } from "react";
import { CheckCircle2,X } from "lucide-react";
export function AppToasts(){
  const [toast,setToast]=useState<{message:string;kind:string;id:number}|null>(null);
  useEffect(()=>{
    const receive=(event:Event)=>{const detail=(event as CustomEvent).detail;if(typeof detail?.message==='string')setToast({message:detail.message,kind:detail.kind||'success',id:Date.now()});};
    window.addEventListener('dooniq:toast',receive);return()=>window.removeEventListener('dooniq:toast',receive);
  },[]);
  useEffect(()=>{if(!toast)return;const timer=window.setTimeout(()=>setToast(null),9000);return()=>window.clearTimeout(timer);},[toast]);
  if(!toast)return null;
  return <div className="fixed inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[90] flex items-start gap-3 rounded-lg border border-black/10 bg-white px-4 py-3 text-[#1d1d1f] shadow-xl md:bottom-5 md:left-auto md:right-5 md:w-[min(26rem,calc(100vw-2rem))]">
    <CheckCircle2 size={19} className={`mt-0.5 shrink-0 ${toast.kind==='error'?'text-magenta':'text-[#14666b]'}`}/>
    <p role={toast.kind==='error'?'alert':'status'} aria-live="polite" className="min-w-0 flex-1 break-words text-sm leading-5">{toast.message}</p>
    <button aria-label="Dismiss notification" title="Dismiss notification" onClick={()=>setToast(null)} className="grid h-11 w-11 shrink-0 place-items-center rounded-md hover:bg-black/5"><X size={16}/></button>
  </div>;
}