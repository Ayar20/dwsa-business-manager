"use client";
import { useEffect } from "react";
declare global { namespace JSX { interface IntrinsicElements { "elevenlabs-convai": React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & { "agent-id": string }; } } }
export default function DwsaAssistWidget(){
 const agentId = process.env.NEXT_PUBLIC_ELEVENLABS_AGENT_ID as string|undefined;
 const enabled = process.env.NEXT_PUBLIC_ELEVENLABS_SUPPORT_ENABLED === "true";
 useEffect(()=>{ if(!enabled||!agentId) return; if(document.querySelector('script[data-dwsa-assist]')) return;
  const s=document.createElement("script"); s.src="https://unpkg.com/@elevenlabs/convai-widget-embed"; s.async=true; s.dataset.dwsaAssist="1"; document.body.appendChild(s); },[enabled,agentId]);
 if(!enabled||!agentId) return null;
 return <elevenlabs-convai agent-id={agentId} />;
}
