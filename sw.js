/* Race Control 6.0 offline application shell. No external API or authenticated requests cached. */
"use strict";
const CACHE="racecontrol-shell-6.0",base=new URL(self.registration.scope);
const manifest=[
 "manifest.webmanifest","icons/rc-192.png","icons/rc-512.png","icons/rc-180.png",
 "index.html","design.css?v=6.0","tracks.js?v=9781a616daff","archive-tracks.js?v=9c7687fd309f","archive-data.js?v=f77486e72e97","paddock-data.js?v=5eb8b48972e3",
 "archive-core.js?v=6.0","analytics-data.js?v=d6edeb92bda5","analytics-core.js?v=6.0","locales.js?v=6.0",
 "locale-core.js?v=3e4e3d89de3d","profile-sync.js?v=3.6","replay-core.js?v=6.0","replay-ui.js?v=6.0",
 "intelligence-data.js?v=6c1dd8f209f7","intelligence-core.js?v=6.0","intelligence-ui.js?v=6.0","offline.js?v=6.0"
];
// Reject partial or mismatched deferred datasets before activating the new shell.
const integrity=new Map([
 [new URL("archive-tracks.js?v=9c7687fd309f",base).href,"sha256-nHaH/TCfTtto/od+is6vPBxTVcijfFJJ4t5HorZlAic="],
 [new URL("paddock-data.js?v=5eb8b48972e3",base).href,"sha256-Xri0iXLjYN8Aa7XzxSUC8Q/RgrGQQgAxfZCe11WznPM="],
 [new URL("analytics-data.js?v=d6edeb92bda5",base).href,"sha256-1u3rkr2lrkmJQCrqb0Gmz1qKh5YUpyTI2vnz+FJh6/k="],
 [new URL("intelligence-data.js?v=6c1dd8f209f7",base).href,"sha256-bB3Y8gn3MQ/BzTi7MFgRfMIUt9jr4hN6gQ+slAuAv10="]
]);
const urls=new Set(manifest.map(p=>new URL(p,base).href)),index=new URL("index.html",base).href;
self.addEventListener("install",event=>event.waitUntil((async()=>{
 const cache=await caches.open(CACHE);
 await cache.addAll([...urls].map(url=>new Request(url,{cache:url===index?"no-cache":"default",credentials:"same-origin",integrity:integrity.get(url)||""})));
 // A CDN rollout can serve an older HTML entry alongside a newer worker.
 const page=await cache.match(index);
 const html=await page.text();
 if(!manifest.filter(p=>p.startsWith("offline.js?")||p.startsWith("design.css?")).every(asset=>html.includes(asset))){
   await caches.delete(CACHE);
   throw Error("Offline shell version mismatch");
 }
 await self.skipWaiting();
})()));
self.addEventListener("activate",event=>event.waitUntil((async()=>{
 await self.clients.claim();
 const keys=await caches.keys();await Promise.all(keys.filter(k=>k.startsWith("racecontrol-shell-")&&k!==CACHE).map(k=>caches.delete(k)));
})()));
self.addEventListener("fetch",event=>{
 const req=event.request;if(req.method!=="GET")return;
 const url=new URL(req.url);if(url.origin!==base.origin||!url.pathname.startsWith(base.pathname))return;
 const navigation=req.mode==="navigate"&&(url.pathname===base.pathname||url.pathname===base.pathname+"index.html");
 if(!navigation&&!urls.has(url.href))return;
 // Exact versioned assets belong to this shell. Navigations still discover
 // newer releases online. Never cache API responses or archive season storage.
 event.respondWith((async()=>{
   const cache=await caches.open(CACHE);
   if(!navigation&&url.searchParams.has("v")){
     const cached=await cache.match(url.href);if(cached)return cached;
   }
   try{const response=await fetch(req,navigation?{cache:"no-store"}:{});if(response.ok)return response;}catch(_){}
   const fallback=await cache.match(navigation?index:url.href);
   return fallback||Response.error();
 })());
});
