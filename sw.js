/* Race Control 6.2 offline application shell. No external API or authenticated requests cached. */
"use strict";
const CACHE="racecontrol-shell-6.2",base=new URL(self.registration.scope);
const manifest=[
 "manifest.webmanifest","icons/rc-192.png","icons/rc-512.png","icons/rc-180.png",
 "index.html","design.css?v=6.2","tracks.js?v=9781a616daff","archive-tracks.js?v=9c7687fd309f","archive-data.js?v=f77486e72e97","paddock-data.js?v=5eb8b48972e3",
 "archive-core.js?v=6.2","analytics-data.js?v=d6edeb92bda5","analytics-core.js?v=6.2","locales.js?v=6.2",
 "locale-core.js?v=3e4e3d89de3d","profile-sync.js?v=3.6","replay-core.js?v=6.2","replay-ui.js?v=6.2",
 "intelligence-data.js?v=6c1dd8f209f7","intelligence-core.js?v=6.2","intelligence-ui.js?v=6.2","offline.js?v=6.2"
];
// Reject partial or mismatched deferred datasets before activating the new shell.
const integrity=new Map([
 [new URL("manifest.webmanifest",base).href,"sha256-xPPvlrlyqDJaH6PKVVivIls+zgYXQDjJ/wIref49WqU="],
 [new URL("icons/rc-192.png",base).href,"sha256-2MgpxrTF9NoHsznrSzVE0cfyFtH2MXd0Fa6cyFkd5j4="],
 [new URL("icons/rc-512.png",base).href,"sha256-G9R/0vbc07pi6STcdzmkZi25+sQbP4PMyEsI964GheM="],
 [new URL("icons/rc-180.png",base).href,"sha256-MSQq6jcfUei6r4ZVGSb5DpJxH4n+l2v5wsQyO9NozXI="],
 [new URL("index.html",base).href,"sha256-bKWxlR+Sw6vzD3MLuFtvD9Vdp4EqtUAtJIrSLl2xdbg="],
 [new URL("design.css?v=6.2",base).href,"sha256-1Vb5HoVxS8ypWQggK8nJw7Qw7jtkuK4P2Ge0bKYxG4U="],
 [new URL("tracks.js?v=9781a616daff",base).href,"sha256-l4GmFtr/u44AYAim2xSwRNROMJcQy4LzF9Fkt8JrIdY="],
 [new URL("archive-tracks.js?v=9c7687fd309f",base).href,"sha256-nHaH/TCfTtto/od+is6vPBxTVcijfFJJ4t5HorZlAic="],
 [new URL("archive-data.js?v=f77486e72e97",base).href,"sha256-93SG5y6XABnDv7aGkz8CF15bSakFA7swXpYRSUfSofc="],
 [new URL("paddock-data.js?v=5eb8b48972e3",base).href,"sha256-Xri0iXLjYN8Aa7XzxSUC8Q/RgrGQQgAxfZCe11WznPM="],
 [new URL("archive-core.js?v=6.2",base).href,"sha256-s6LdWftnRB/Dl+e91Cpap5qdqWv8iMOBd5CfskuOLJs="],
 [new URL("analytics-data.js?v=d6edeb92bda5",base).href,"sha256-1u3rkr2lrkmJQCrqb0Gmz1qKh5YUpyTI2vnz+FJh6/k="],
 [new URL("analytics-core.js?v=6.2",base).href,"sha256-mLq3m924AhRo6CLcptdn3ZvsiL8wSalhi1bkiVK7z4Y="],
 [new URL("locales.js?v=6.2",base).href,"sha256-lumdceKL4Xlt+uD7pjK/w0zbH1uUzSjPLpV28pc47e0="],
 [new URL("locale-core.js?v=3e4e3d89de3d",base).href,"sha256-Pk49id49n01ej05/w8yo2yVwUcJgrsgvUz6T05dCzRY="],
 [new URL("profile-sync.js?v=3.6",base).href,"sha256-29CxU1lbD8pGRFm9KQQy/vOn42pdYorFj6AQrSO/OWo="],
 [new URL("replay-core.js?v=6.2",base).href,"sha256-QTsUI1XUAYttAaGq7zxysfViXw6VS0zi3xBLojhoEpg="],
 [new URL("replay-ui.js?v=6.2",base).href,"sha256-BuQynRfIlfe2x8ex0Il0BB9QqbM2I2Qvz1OJUwf2ht4="],
 [new URL("intelligence-data.js?v=6c1dd8f209f7",base).href,"sha256-bB3Y8gn3MQ/BzTi7MFgRfMIUt9jr4hN6gQ+slAuAv10="],
 [new URL("intelligence-core.js?v=6.2",base).href,"sha256-ru3PV8XB99EdswYTHbJnsUgQZF6ZpEN1R7xDuxMhhDs="],
 [new URL("intelligence-ui.js?v=6.2",base).href,"sha256-wgw7iTHFhUJB7IZrAdzYzQjmV6nmQamMEjmrsA73Zm8="],
 [new URL("offline.js?v=6.2",base).href,"sha256-dyIYB8q4iwHa/rm8iE+QTk9l7WrRL/LywuU+wCUJrrs="]
]);
const urls=new Set(manifest.map(p=>new URL(p,base).href)),index=new URL("index.html",base).href;
// An incomplete deployment must never take control. Cache.addAll commits atomically.
self.addEventListener("install",event=>event.waitUntil((async()=>{
 const cache=await caches.open(CACHE);
 await cache.addAll([...urls].map(url=>new Request(url,{cache:"no-cache",credentials:"same-origin",integrity:integrity.get(url)})));
 await self.skipWaiting();
})()));
self.addEventListener("activate",event=>event.waitUntil((async()=>{
 // Preserve the previous shell for already-open tabs. Never touch archive storage.
 const shells=(await caches.keys()).filter(k=>k.startsWith("racecontrol-shell-")&&k!==CACHE);
 await Promise.all(shells.slice(0,-1).map(k=>caches.delete(k)));
 await self.clients.claim();
})()));
self.addEventListener("message",event=>{
 if(event.data==="rc-shell-version")event.source?.postMessage({shell:CACHE});
});
self.addEventListener("fetch",event=>{
 const req=event.request;
 if(req.method!=="GET")return;
 const url=new URL(req.url);
 if(url.origin!==base.origin||!url.pathname.startsWith(base.pathname))return;
 const navigation=req.mode==="navigate"&&(url.pathname===base.pathname||url.pathname===base.pathname+"index.html");
 const key=navigation?index:url.href;
 if(!urls.has(key)){
   // A previous release may still request its own versioned script. Never
   // substitute a newer file for the old URL, including while offline.
   if(url.searchParams.has("v")&&["script","style"].includes(req.destination)){
     event.respondWith((async()=>{
       for(const name of await caches.keys()){
         if(name===CACHE||!name.startsWith("racecontrol-shell-"))continue;
         const hit=await caches.match(key,{cacheName:name});
         if(hit)return hit;
       }
       return Response.error();
     })());
   }
   return;
 }
 event.respondWith((async()=>{
   const cache=await caches.open(CACHE);
   const hit=await cache.match(key);
   if(hit)return hit;
   // Evicted entries can only be repaired from the same release.
   const response=await fetch(key,{integrity:integrity.get(key),cache:"no-cache",credentials:"same-origin"});
   if(!response.ok)return Response.error();
   try{await cache.put(key,response.clone())}catch(_){}
   return response;
 })());
});
