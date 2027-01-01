/* Race Control 3.7 — analysis of published lap timing, not GPS or live telemetry. */
(function(root){
 "use strict";
 const LIMIT=100,MAX_TIMINGS=12000,MAX_LAP=500;
 const integer=(v,min,max)=>{const n=Number(v);return v!==null&&v!==""&&Number.isInteger(n)&&n>=min&&n<=max?n:null};
 const id=v=>typeof v==="string"&&/^[a-z0-9_-]{1,100}$/i.test(v)?v:null;
 function milliseconds(v){
   if(typeof v!=="string"||!/^\d{1,4}(?::[0-5]\d){0,2}\.\d{1,3}$/.test(v))return null;
   const p=v.split(":");const last=Number(p.pop());if(p.length&&last>=60)return null;
   let secs=0;for(const n of p)secs=secs*60+Number(n);const ms=Math.round((secs*60+last)*1000);
   return ms>0&&ms<=3600000?ms:null;
 }
 function format(ms){if(!Number.isFinite(ms)||ms<0)return "—";const t=Math.round(ms),m=Math.floor(t/60000),s=String(Math.floor(t/1000)%60).padStart(2,"0");return m+":"+s+"."+String(t%1000).padStart(3,"0")}
 function racePage(payload,race,field,offset){
   const m=payload?.MRData;const total=integer(m?.total,0,MAX_TIMINGS),pageOffset=integer(m?.offset,0,MAX_TIMINGS);
   if(total===null||pageOffset!==offset||!Array.isArray(m?.RaceTable?.Races))throw Error("invalid_page");
   if(total===0&&m.RaceTable.Races.length===0)return {total,rows:[]};
   const r=m.RaceTable.Races.find(x=>String(x.season)===String(race.season)&&String(x.round)===String(race.round)&&x.date===race.date);
   if(!r||!Array.isArray(r[field]))throw Error("wrong_race");
   const rows=field==="Laps"?r.Laps.flatMap(l=>{if(!Array.isArray(l.Timings))throw Error("invalid_page");return l.Timings.map(t=>[l.number,t.driverId,t.position,t.time])}):r[field];
   if(rows.length>LIMIT||offset+rows.length>total||!rows.length&&offset<total)throw Error("invalid_page");
   return {total,rows};
 }
 // API paginates individual timing entries, so a single lap can span multiple pages.
 async function collect(race,field,request,{signal,onProgress=()=>{},wait=()=>Promise.resolve()}={}){
   const all=[];let total=null,offset=0;
   do{
     if(signal?.aborted)throw new DOMException("Aborted","AbortError");
     if(offset)await wait(signal);
     if(signal?.aborted)throw new DOMException("Aborted","AbortError");
     const p=racePage(await request(offset,signal),race,field,offset);
     if(total!==null&&p.total!==total)throw Error("changed_data");
     total=p.total;all.push(...p.rows);offset+=p.rows.length;onProgress(offset,total);
   }while(offset<total);
   return all;
 }
 function timings(rows){
   const byLap=new Map(),byDriver=new Map();let count=0;
   for(const row of rows){
     if(!Array.isArray(row))continue;
     const [rawLap,rawId,rawPos,rawTime]=row,lap=integer(rawLap,1,MAX_LAP),driver=id(rawId),position=integer(rawPos,1,100),ms=milliseconds(rawTime);
     if(!lap||!driver||!position)continue;
     if(!byLap.has(lap))byLap.set(lap,new Map());
     const group=byLap.get(lap),old=group.get(driver);
     if(old){if(old.position!==position||old.ms!==ms)throw Error("conflicting_timing");continue}
     const t={lap,driver,position,ms};group.set(driver,t);
     if(!byDriver.has(driver))byDriver.set(driver,new Map());
     byDriver.get(driver).set(lap,t);count++;
   }
   return {byLap,byDriver,laps:[...byLap.keys()].sort((a,b)=>a-b),count};
 }
 function pitRows(rows){
   const seen=new Map();
   for(const p of rows||[]){
     const driver=id(p?.driverId),lap=integer(p?.lap,1,MAX_LAP),stop=integer(p?.stop,1,100);
     if(!driver||!lap||!stop)continue;
     const key=driver+":"+stop;
     if(!seen.has(key))seen.set(key,{driver,lap,stop,ms:milliseconds(p.duration)});
   }
   return [...seen.values()].sort((a,b)=>a.lap-b.lap||a.stop-b.stop||a.driver.localeCompare(b.driver));
 }
 function classification(results){
   return (results||[]).map(r=>{
     const driver=id(r.Driver?.driverId);if(!driver)return null;
     const grid=integer(r.grid,1,100),finish=integer(r.positionText??r.position,1,100),laps=integer(r.laps,0,MAX_LAP);
     const name=[r.Driver?.givenName,r.Driver?.familyName].filter(Boolean).join(" ")||driver;
     return {driver,name,code:r.Driver?.code||"",team:r.Constructor?.name||"",grid,finish,laps,fastest:milliseconds(r.FastestLap?.Time?.time),status:String(r.status||"").slice(0,150),gain:grid&&finish&&laps!==0?grid-finish:null};
   }).filter(Boolean);
 }
 const median=v=>{const a=v.filter(Number.isFinite).sort((x,y)=>x-y),i=Math.floor(a.length/2);return a.length?(a.length%2?a[i]:(a[i-1]+a[i])/2):null};
 function series(data,driver,pits=[],exclude=false){
   const omitted=new Set();
   if(exclude)for(const p of pits)if(p.driver===driver){omitted.add(p.lap);omitted.add(p.lap+1)}
   return [...(data.byDriver.get(driver)?.values()||[])].sort((a,b)=>a.lap-b.lap).filter(t=>t.ms!==null&&!omitted.has(t.lap));
 }
 function pace(data,a,b,pits=[],exclude=false){
   const first=series(data,a,pits,exclude),second=series(data,b,pits,exclude),m=new Map(second.map(t=>[t.lap,t.ms]));
   const paired=first.filter(t=>m.has(t.lap)).map(t=>({lap:t.lap,delta:t.ms-m.get(t.lap),a:t.ms,b:m.get(t.lap)}));
   const stats=s=>({count:s.length,best:s.length?Math.min(...s.map(x=>x.ms)):null,median:median(s.map(x=>x.ms))});
   return {first,second,a:stats(first),b:stats(second),paired,delta:median(paired.map(t=>t.delta))};
 }
 function splitSeries(points,value){
   const lines=[];let seg=[],prev=null;
   for(const p of points){const v=value(p);if(!Number.isFinite(v)||prev!==null&&p.lap!==prev+1){if(seg.length)lines.push(seg);seg=[]}if(Number.isFinite(v)){seg.push({lap:p.lap,value:v});prev=p.lap}else prev=null}
   if(seg.length)lines.push(seg);return lines;
 }
 // Changes between consecutive recorded laps only. Missing prior lap is unknown,
 // and changes in classification are not a count of overtakes.
 function lapChanges(data,lap,pits=[]){
   const current=data?.byLap?.get(lap)||new Map(),previous=data?.byLap?.get(lap-1)||new Map();
   const stopped=new Set(pits.filter(p=>p.lap===lap).map(p=>p.driver));
   return [...current.values()].sort((a,b)=>a.position-b.position).map(t=>({...t,change:previous.has(t.driver)?previous.get(t.driver).position-t.position:null,pit:stopped.has(t.driver)}));
 }
 // Intervals between explicitly recorded stops, not tyre stints. Never synthesize a
 // stop, a compound, or a zero-stop strategy for a driver absent from the pit data.
 function pitStrategy(pits,results=[],data=null){
   const groups=new Map(),classified=new Map(results.map(r=>[r.driver,r]));
   for(const p of pits){if(!groups.has(p.driver))groups.set(p.driver,[]);groups.get(p.driver).push(p)}
   const maxLap=Math.max(1,...pits.map(p=>p.lap),...results.map(d=>d.laps||0),...(data?.laps||[]));
   const rows=[...groups].map(([driver,stops])=>{
     const sorted=stops.slice().sort((a,b)=>a.lap-b.lap||a.stop-b.stop),classification=classified.get(driver);
     const intervals=[];let previous=null;
     for(const p of sorted){
       if(previous&&p.stop===previous.stop+1&&p.lap>previous.lap)intervals.push({start:previous.lap,end:p.lap,kind:"between"});
       else if(!previous&&p.stop===1)intervals.push({start:0,end:p.lap,kind:"first"});
       previous=p;
     }
     const finalLap=classification?.laps;
     if(previous&&Number.isInteger(finalLap)&&finalLap>previous.lap)intervals.push({start:previous.lap,end:finalLap,kind:"final"});
     const times=sorted.map(p=>p.ms).filter(Number.isFinite);
     return {driver,stops:sorted,intervals,finish:classification?.finish??null,best:times.length?Math.min(...times):null,timed:times.length,total:times.length===sorted.length?times.reduce((a,b)=>a+b,0):null};
   });
   const timed=pits.filter(p=>Number.isFinite(p.ms)),fastest=timed.slice().sort((a,b)=>a.ms-b.ms||a.lap-b.lap)[0]||null;
   // Sparse by design. An unrecorded lap is not evidence of zero stops.
   const byLap=new Map();
   for(const stop of pits){
     if(!byLap.has(stop.lap))byLap.set(stop.lap,[]);
     byLap.get(stop.lap).push(stop.driver);
   }
   const laps=[...byLap].sort(([a],[b])=>a-b).map(([lap,drivers])=>({lap,drivers}));
   return {laps,maxLap,rows,count:pits.length,drivers:rows.length,timed:timed.length,fastest};
 }
 const api={LIMIT,milliseconds,format,racePage,collect,timings,pitRows,classification,median,pace,splitSeries,lapChanges,pitStrategy};
 if(typeof module!=="undefined")module.exports=api;else root.RCReplay=api;
})(typeof globalThis!=="undefined"?globalThis:this);
