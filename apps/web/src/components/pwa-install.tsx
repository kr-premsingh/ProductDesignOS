"use client";
import { useEffect,useState } from "react";
import { Download,Check } from "lucide-react";
type InstallEvent=Event&{prompt:()=>Promise<void>;userChoice:Promise<{outcome:string}>};
export function PwaInstall(){
  const [prompt,setPrompt]=useState<InstallEvent|null>(null);
  const [installed,setInstalled]=useState(false);
  const [guidance,setGuidance]=useState(false);
  const [ios,setIos]=useState(false);
  useEffect(()=>{
    const standalone=window.matchMedia('(display-mode: standalone)');
    setInstalled(standalone.matches||Boolean((navigator as Navigator&{standalone?:boolean}).standalone));
    setIos(/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1));
    if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js',{scope:'/'}).catch(()=>undefined);
    const available=(event:Event)=>{event.preventDefault();setPrompt(event as InstallEvent);};
    const done=()=>{setInstalled(true);setPrompt(null);};
    window.addEventListener('beforeinstallprompt',available);window.addEventListener('appinstalled',done);
    return()=>{window.removeEventListener('beforeinstallprompt',available);window.removeEventListener('appinstalled',done);};
  },[]);
  async function install(){if(!prompt){setGuidance(true);return;}await prompt.prompt();await prompt.userChoice;setPrompt(null);}
  if(installed)return null;
  return <section aria-label="Install Dooniq" className="mt-10 rounded-lg border border-black/10 bg-[#f5f5f7] px-5 py-4">
    <div className="flex flex-wrap items-center gap-4"><img src="/brand/app/qubi-192.png" alt="Qubi" className="h-12 w-12 shrink-0 rounded-lg"/><div className="min-w-0 flex-1 basis-36"><h2 className="text-sm font-bold">Dooniq, on your home screen.</h2><p className="mt-1 text-xs text-black/50">Install the app.</p></div><button onClick={()=>void install()} className="inline-flex min-h-11 items-center gap-2 rounded-md bg-[#1d1d1f] px-4 py-2 text-sm font-semibold text-white"><Download size={16}/>Install Dooniq</button></div>
    {guidance?<p role="status" className="mt-3 flex items-start gap-2 text-xs leading-5 text-black/60"><Check size={14} className="mt-0.5 shrink-0"/>{ios?'In Safari, open Share and choose Add to Home Screen.':'Open your browser menu and choose Install app or Add to Home Screen.'}</p>:null}
  </section>;
}