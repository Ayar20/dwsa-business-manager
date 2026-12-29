"use client";
import { useEffect, createElement } from "react";
export default function DwsaAssistWidget(){
 const agentId = process.env.NEXT_PUBLIC_ELEVENLABS_AGENT_ID;
 const enabled = process.env.NEXT_PUBLIC_ELEVENLABS_SUPPORT_ENABLED === "true";
 useEffect(()=>{ if(!enabled||!agentId) return; if(document.querySelector('script[data-dwsa-assist]')) return;
  const s=document.createElement("script"); s.src="https://unpkg.com/@elevenlabs/convai-widget-embed"; s.async=true; s.dataset.dwsaAssist="1"; document.body.appendChild(s); },[enabled,agentId]);
 if(!enabled||!agentId) return null;
 return <>
  <style>{`
   elevenlabs-convai{position:fixed;right:12px;bottom:12px;z-index:40;--elevenlabs-convai-widget-width:min(380px,calc(100vw - 24px));--elevenlabs-convai-widget-height:min(560px,calc(100dvh - 96px));}
   @media (max-width:767px){elevenlabs-convai{right:6px;bottom:calc(4.25rem + env(safe-area-inset-bottom,0px));transform:scale(.78);transform-origin:bottom right;--elevenlabs-convai-widget-width:min(320px,calc(100vw - 16px));--elevenlabs-convai-widget-height:min(460px,calc(100dvh - 160px));}}
   @media print{elevenlabs-convai{display:none!important;}}
  `}</style>
  {createElement("elevenlabs-convai", {
   "agent-id": agentId,
   variant: "compact",
   "start-collapsed": "mobile",
   dismissible: "true",
   "mobile-fullscreen": "false",
   "show-resize-button": "true",
  })}
 </>;
}
