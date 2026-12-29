"use client";
import { useEffect, useRef, createElement } from "react";
export default function DwsaAssistWidget(){
 const agentId = process.env.NEXT_PUBLIC_ELEVENLABS_AGENT_ID;
 const enabled = process.env.NEXT_PUBLIC_ELEVENLABS_SUPPORT_ENABLED === "true";
 useEffect(()=>{ if(!enabled||!agentId) return; if(document.querySelector('script[data-dwsa-assist]')) return;
  const s=document.createElement("script"); s.src="https://unpkg.com/@elevenlabs/convai-widget-embed"; s.async=true; s.dataset.dwsaAssist="1"; document.body.appendChild(s); },[enabled,agentId]);

 const hostRef = useRef<HTMLElement|null>(null);
 useEffect(()=>{
  const el = hostRef.current; if(!el) return;
  const KEY = "dwsa-assist-position";
  // Anchor by right/bottom so the expanded panel grows inward from the icon.
  const place = (right:number,bottom:number)=>{
   const r = el.getBoundingClientRect();
   const w = r.width || 56, h = r.height || 56;
   const cr = Math.min(Math.max(6,right), Math.max(6, window.innerWidth - w - 6));
   const cb = Math.min(Math.max(6,bottom), Math.max(6, window.innerHeight - h - 6));
   el.style.right = cr + "px"; el.style.bottom = cb + "px";
   el.style.left = "auto"; el.style.top = "auto";
   return {right:cr,bottom:cb};
  };
  try {
   const saved = JSON.parse(localStorage.getItem(KEY) || "null");
   if(saved && typeof saved.right === "number" && typeof saved.bottom === "number") place(saved.right, saved.bottom);
  } catch {}
  let drag: {id:number,startX:number,startY:number,origRight:number,origBottom:number,moved:boolean}|null = null;
  let suppressClick = false;
  const onDown = (e:PointerEvent)=>{
   const r = el.getBoundingClientRect();
   // Only drag the collapsed icon, never the expanded chat/call panel.
   if(r.width > 110 || r.height > 110) return;
   drag = { id:e.pointerId, startX:e.clientX, startY:e.clientY, origRight:window.innerWidth-r.right, origBottom:window.innerHeight-r.bottom, moved:false };
  };
  const onMove = (e:PointerEvent)=>{
   if(!drag || e.pointerId !== drag.id) return;
   const dx = e.clientX - drag.startX, dy = e.clientY - drag.startY;
   if(!drag.moved && Math.hypot(dx,dy) < 7) return;
   if(!drag.moved){ drag.moved = true; try{ el.setPointerCapture(e.pointerId); }catch{} }
   e.preventDefault();
   place(drag.origRight - dx, drag.origBottom - dy);
  };
  const onUp = (e:PointerEvent)=>{
   if(!drag || e.pointerId !== drag.id) return;
   if(drag.moved){
    suppressClick = true;
    const r = el.getBoundingClientRect();
    try{ localStorage.setItem(KEY, JSON.stringify({right:window.innerWidth-r.right,bottom:window.innerHeight-r.bottom})); }catch{}
    setTimeout(()=>{ suppressClick = false; }, 350);
   }
   drag = null;
  };
  const onClick = (e:MouseEvent)=>{
   if(suppressClick){ e.preventDefault(); e.stopPropagation(); suppressClick = false; }
  };
  const onDbl = ()=>{
   try{ localStorage.removeItem(KEY); }catch{}
   el.style.left = ""; el.style.top = ""; el.style.right = ""; el.style.bottom = "";
  };
  const onResize = ()=>{
   if(el.style.right && el.style.right !== "auto"){ const r = el.getBoundingClientRect(); place(window.innerWidth-r.right, window.innerHeight-r.bottom); }
  };
  el.addEventListener("pointerdown", onDown, true);
  el.addEventListener("pointermove", onMove, true);
  el.addEventListener("pointerup", onUp, true);
  el.addEventListener("pointercancel", onUp, true);
  el.addEventListener("click", onClick, true);
  el.addEventListener("dblclick", onDbl, true);
  window.addEventListener("resize", onResize);
  return ()=>{
   el.removeEventListener("pointerdown", onDown, true);
   el.removeEventListener("pointermove", onMove, true);
   el.removeEventListener("pointerup", onUp, true);
   el.removeEventListener("pointercancel", onUp, true);
   el.removeEventListener("click", onClick, true);
   el.removeEventListener("dblclick", onDbl, true);
   window.removeEventListener("resize", onResize);
  };
 },[enabled,agentId]);
 if(!enabled||!agentId) return null;
 return <>
  <style>{`
   elevenlabs-convai{position:fixed;right:12px;bottom:12px;z-index:40;cursor:grab;touch-action:none;--elevenlabs-convai-widget-width:min(380px,calc(100vw - 24px));--elevenlabs-convai-widget-height:min(560px,calc(100dvh - 96px));}
   elevenlabs-convai:active{cursor:grabbing;}
   @media (max-width:767px){elevenlabs-convai{right:6px;bottom:calc(4.25rem + env(safe-area-inset-bottom,0px));transform:scale(.78);transform-origin:bottom right;--elevenlabs-convai-widget-width:min(320px,calc(100vw - 16px));--elevenlabs-convai-widget-height:min(460px,calc(100dvh - 160px));}}
   @media print{elevenlabs-convai{display:none!important;}}
  `}</style>
  {createElement("elevenlabs-convai", {
   ref: (el:HTMLElement|null)=>{hostRef.current=el;},
   "agent-id": agentId,
   variant: "tiny",
   "start-collapsed": "always",
   dismissible: "true",
   "mobile-fullscreen": "false",
   "show-resize-button": "true",
  })}
 </>;
}
