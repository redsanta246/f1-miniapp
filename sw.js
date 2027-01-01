/* Race Control 4.7 offline application shell. No external API or authenticated requests cached. */
"use strict";
const CACHE="racecontrol-shell-4.7",base=new URL(self.registration.scope);
const manifest=[
 "index.html","design.css?v=4.7","tracks.js","archive-tracks.js","archive-data.js","paddock-data.js?v=3.5",
 "archive-core.js?v=3.8","analytics-data.js?v=3.5","analytics-core.js?v=3.5","locales.js?v=4.7",
 "locale-core.js","profile-sync.js?v=3.6","replay-core.js?v=4.7","replay-ui.js?v=4.7",
 "intelligence-data.js?v=3.8","intelligence-core.js?v=3.8","intelligence-ui.js?v=3.8","offline.js?v=4.7"
];
const urls=new Set(manifest.map(p=>new URL(p,base).href)),index=new URL("index.html",base).href;
self.addEventListener("install",event=>event.waitUntil((async()=>{
 const cache=await caches.open(CACHE);
 await cache.addAll([...urls].map(url=>new Request(url,{cache:"reload",credentials:"same-origin"})));
 await self.skipWaiting();
})()));
self.addEventListener("activate",event=>event.waitUntil((async()=>{
 const keys=await caches.keys();await Promise.all(keys.filter(k=>k.startsWith("racecontrol-shell-")&&k!==CACHE).map(k=>caches.delete(k)));
 await self.clients.claim();
})()));
self.addEventListener("fetch",event=>{
 const req=event.request;if(req.method!=="GET")return;
 const url=new URL(req.url);if(url.origin!==base.origin||!url.pathname.startsWith(base.pathname))return;
 const navigation=req.mode==="navigate"&&(url.pathname===base.pathname||url.pathname===base.pathname+"index.html");
 if(!navigation&&!urls.has(url.href))return;
 // Network first serves an updated release online, but the atomic precached
 // 4.7 shell is kept intact as a fallback until a new worker installs.
 event.respondWith((async()=>{
   try{const response=await fetch(req);if(response.ok)return response;}catch(_){}
   const fallback=await (await caches.open(CACHE)).match(navigation?index:url.href);
   return fallback||Response.error();
 })());
});
