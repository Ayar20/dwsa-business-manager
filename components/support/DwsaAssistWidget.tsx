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
  const KEY = "dwsa-assist-position-v2";
  // The launcher lives inside the widget's shadow DOM and the host box can be
  // as large as the expanded panel, so move the host with a transform
  // (translate) instead of right/bottom, and never gate dragging on the
  // host's size. A transform also anchors any fixed-position shadow content
  // to the host, so the visible icon always follows.
  let offset = {x:0,y:0};
  const scale = ()=> window.innerWidth < 768 ? 0.78 : 1;
  const apply = ()=>{
   el.style.transform = `translate3d(${offset.x}px,${offset.y}px,0) scale(${scale()})`;
   el.style.transformOrigin = "bottom right";
  };
  try {
   const saved = JSON.parse(localStorage.getItem(KEY) || "null");
   if(saved && typeof saved.x === "number" && typeof saved.y === "number") offset = {x:saved.x,y:saved.y};
  } catch {}
  apply();
  // Visible icon rect: smallest plausible launcher inside the shadow root,
  // falling back to the host's bottom-right corner where the icon sits.
  const iconRect = ()=>{
   const sr = (el as HTMLElement & {shadowRoot?: ShadowRoot|null}).shadowRoot;
   if(sr){
    let best: DOMRect|null = null;
    sr.querySelectorAll("*").forEach((n)=>{
     const r = (n as Element).getBoundingClientRect();
     if(r.width>=28 && r.width<=130 && r.height>=28 && r.height<=130){
      if(!best || r.width*r.height < best.width*best.height) best = r;
     }
    });
    if(best) return best as DOMRect;
   }
   const r = el.getBoundingClientRect();
   const s = Math.min(64, Math.max(40, r.width || 56));
   return {left:r.right-s, right:r.right, top:r.bottom-s, bottom:r.bottom, width:s, height:s} as DOMRect;
  };
  const clampToScreen = ()=>{
   const r = iconRect();
   let dx = 0, dy = 0;
   if(r.left < 4) dx = 4 - r.left;
   if(r.right > window.innerWidth - 4) dx = (window.innerWidth - 4) - r.right;
   if(r.top < 4) dy = 4 - r.top;
   if(r.bottom > window.innerHeight - 4) dy = (window.innerHeight - 4) - r.bottom;
   if(dx || dy){ offset = {x:offset.x+dx, y:offset.y+dy}; apply(); }
  };
  const raf = requestAnimationFrame(clampToScreen);
  let drag: {id:number,startX:number,startY:number,origX:number,origY:number,rect:DOMRect,moved:boolean}|null = null;
  let suppressClick = false;
  const onDown = (e:PointerEvent)=>{
   // Start only from the collapsed icon area: the bottom-right corner of
   // the host (where the launcher sits), whatever the host's full size.
   const r = el.getBoundingClientRect();
   const nearCorner = e.clientX >= r.right - 120 && e.clientY >= r.bottom - 120;
   if(!nearCorner) return;
   drag = { id:e.pointerId, startX:e.clientX, startY:e.clientY, origX:offset.x, origY:offset.y, rect:iconRect(), moved:false };
  };
  const onMove = (e:PointerEvent)=>{
   if(!drag || e.pointerId !== drag.id) return;
   const dx = e.clientX - drag.startX, dy = e.clientY - drag.startY;
   if(!drag.moved && Math.hypot(dx,dy) < 8) return;
   drag.moved = true;
   e.preventDefault(); e.stopPropagation();
   let nx = drag.origX + dx, ny = drag.origY + dy;
   // Clamp so the icon itself stays fully on screen.
   const shiftX = nx - drag.origX, shiftY = ny - drag.origY;
   if(drag.rect.left + shiftX < 4) nx += 4 - (drag.rect.left + shiftX);
   if(drag.rect.right + shiftX > window.innerWidth - 4) nx -= (drag.rect.right + shiftX) - (window.innerWidth - 4);
   if(drag.rect.top + shiftY < 4) ny += 4 - (drag.rect.top + shiftY);
   if(drag.rect.bottom + shiftY > window.innerHeight - 4) ny -= (drag.rect.bottom + shiftY) - (window.innerHeight - 4);
   offset = {x:nx,y:ny};
   apply();
  };
  const onUp = (e:PointerEvent)=>{
   if(!drag || e.pointerId !== drag.id) return;
   if(drag.moved){
    e.preventDefault(); e.stopPropagation();
    suppressClick = true;
    try{ localStorage.setItem(KEY, JSON.stringify(offset)); }catch{}
    setTimeout(()=>{ suppressClick = false; }, 400);
   }
   drag = null;
  };
  const onClick = (e:MouseEvent)=>{
   if(suppressClick){ e.preventDefault(); e.stopPropagation(); suppressClick = false; }
  };
  const onTouchMove = (e:TouchEvent)=>{
   if(drag && drag.moved) e.preventDefault();
  };
  const onDbl = ()=>{
   offset = {x:0,y:0};
   try{ localStorage.removeItem(KEY); }catch{}
   apply();
  };
  const onResize = ()=>{ apply(); clampToScreen(); };
  el.addEventListener("pointerdown", onDown, true);
  // Move/up on window (capture) so shadow-DOM pointer capture by the
  // launcher button cannot starve the drag of events.
  window.addEventListener("pointermove", onMove, true);
  window.addEventListener("pointerup", onUp, true);
  window.addEventListener("pointercancel", onUp, true);
  window.addEventListener("click", onClick, true);
  window.addEventListener("touchmove", onTouchMove, {passive:false});
  el.addEventListener("dblclick", onDbl, true);
  window.addEventListener("resize", onResize);
  return ()=>{
   cancelAnimationFrame(raf);
   el.removeEventListener("pointerdown", onDown, true);
   window.removeEventListener("pointermove", onMove, true);
   window.removeEventListener("pointerup", onUp, true);
   window.removeEventListener("pointercancel", onUp, true);
   window.removeEventListener("click", onClick, true);
   window.removeEventListener("touchmove", onTouchMove);
   el.removeEventListener("dblclick", onDbl, true);
   window.removeEventListener("resize", onResize);
  };
 },[enabled,agentId]);
 if(!enabled||!agentId) return null;
 return <>
  <style>{`
   elevenlabs-convai{position:fixed;right:12px;bottom:12px;z-index:40;cursor:grab;touch-action:none;transform:translate3d(0,0,0);transform-origin:bottom right;--elevenlabs-convai-widget-width:min(380px,calc(100vw - 24px));--elevenlabs-convai-widget-height:min(560px,calc(100dvh - 96px));}
   elevenlabs-convai:active{cursor:grabbing;}
   @media (max-width:767px){elevenlabs-convai{right:6px;bottom:calc(4.25rem + env(safe-area-inset-bottom,0px));--elevenlabs-convai-widget-width:min(320px,calc(100vw - 16px));--elevenlabs-convai-widget-height:min(460px,calc(100dvh - 160px));}}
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
