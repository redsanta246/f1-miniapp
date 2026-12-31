/* Race Control archive adapter. All historical facts: F1DB CC BY 4.0.
 * SVG track centreline samples are derived from julesr0y/f1-circuits-svg CC BY 4.0.
 * A missing datum is left missing; no historical timing or elevation is synthesized. */
(function(global){
  "use strict";
  const data=global.F1_ARCHIVE||{}, geo=global.F1_HISTORICAL||{}, entries=data.events||{}, stored=new Map(), jobs=new Map();
  const norm=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
  const canonical=id=>geo.aliases?.[id]||id;
  const event=race=>{
    const e=entries[race?.season]?.[race?.round];
    return e&&e.date===race.date&&canonical(race.Circuit?.circuitId)===e.circuit?e:null;
  };
  function track(circuit,race){
    const cid=circuit?.circuitId||"";
    if(geo.layouts?.[cid])return {id:cid,data:geo.layouts[cid]};
    if(!race)return null;
    const e=event(race), ids=geo.seasons?.[canonical(cid)]?.[race.season]||[];
    const id=e?.layout||(ids.length===1?ids[0]:null);
    return id&&geo.layouts[id]?{id,data:geo.layouts[id]}:null;
  }
  function circuit(id){
    const c=data.circuits?.[id];
    return c?{circuitId:c.id,circuitName:c.name,url:c.url,Location:{locality:c.locality,country:c.country,lat:c.lat,long:c.long}}:{circuitId:id,circuitName:id};
  }
  function race(year,round){
    const e=entries[year]?.[round];if(!e)return null;
    return {season:String(year),round:String(round),raceName:e.name,date:e.date,time:e.time,Circuit:circuit(e.circuit),...e.sessions};
  }
  function schedule(year){return Object.keys(entries[year]||{}).sort((a,b)=>Number(a)-Number(b)).map(r=>race(year,r))}
  function enrich(r){
    const e=event(r);return e?{...r,...Object.fromEntries(Object.entries(e.sessions||{}).filter(([k])=>!r[k]?.date))}:r;
  }
  const profile=(id,kind="drivers")=>data[kind]?.[id]||null;
  const driver=id=>{let d=profile(id);return {driverId:id,givenName:d?.first||"",familyName:d?.last||d?.name||id,code:d?.abbr,permanentNumber:d?.number,dateOfBirth:d?.birth,nationality:d?.country}};
  const team=id=>{let c=profile(id,"teams");return {constructorId:id.replace(/-/g,"_"),name:c?.name||id,nationality:c?.country,archiveId:id}};
  function identify(obj,kind){
    if(!obj)return null;
    if(obj.archiveId&&profile(obj.archiveId,kind))return obj.archiveId;
    const name=kind==="teams"?obj.name:[obj.givenName,obj.familyName].filter(Boolean).join(" ");
    const raw=kind==="teams"?obj.constructorId:obj.driverId;
    if(raw&&profile(raw,kind))return raw;
    const idx=Object.entries(data[kind]||{}).find(([id,p])=>norm(p.name)===norm(name)||norm(id)===norm(raw));
    return idx?.[0]||null;
  }
  function decode(kind,row){
    const schema=data.schemas?.[kind]||[];
    return Object.fromEntries(schema.map((k,i)=>[k,row[i]]));
  }
  function record(payload){return {payload,archive:true,asOf:data.asOf,time:Date.parse(data.asOf+"T23:59:59Z"),cached:true,stale:false}}
  async function season(year){
    year=String(year);
    if(!/^\d{4}$/.test(year)||!entries[year])throw new Error("Season is not in the archive");
    if(stored.has(year))return stored.get(year);
    if(jobs.has(year))return jobs.get(year);
    const req=(async()=>{
      const url="archive/"+year+".json.gz";
      let cache=null,res=null;
      try{if("caches" in global){cache=await global.caches.open("racecontrol-archive-"+data.version);res=await cache.match(url)}}catch(_){}
      if(!res){res=await fetch(url);if(!res.ok)throw new Error("Archive unavailable: "+res.status);if(cache)try{await cache.put(url,res.clone())}catch(_){}}
      const buffer=await res.arrayBuffer(), bytes=new Uint8Array(buffer);
      let raw;
      if(bytes[0]===31&&bytes[1]===139){
        if(typeof DecompressionStream!=="function")throw new Error("Archive requires a modern browser");
        const stream=new Blob([buffer]).stream().pipeThrough(new DecompressionStream("gzip"));
        raw=await new Response(stream).text();
      }else raw=new TextDecoder().decode(buffer);
      const payload=JSON.parse(raw);
      if(!payload.rounds||!payload.drivers)throw new Error("Invalid archive");
      stored.set(year,payload);
      if(stored.size>4)stored.delete(stored.keys().next().value);
      return payload;
    })();
    jobs.set(year,req);
    try{return await req}finally{jobs.delete(year)}
  }
  function results(r,seasonData,kind="race"){
    const round=seasonData.rounds?.[r.round]||{}, fast=new Map((round.fastest||[]).map(row=>{const a=decode("fastest",row);return [a.driverId,a]}));
    return (round[kind]||[]).map(row=>{
      const a=decode(kind,row), f=kind==="race"?fast.get(a.driverId):null;
      const status=a.reasonRetired||(a.gapLaps!=null?"+"+a.gapLaps+" lap(s)":a.positionText==="1"||a.time||a.gap?"Finished":a.positionText||"—");
      const time=a.time||a.gap;
      return {position:a.positionText,positionText:a.positionText,Driver:driver(a.driverId),Constructor:team(a.constructorId),number:a.driverNumber,grid:a.gridPositionText,laps:a.laps,points:a.points,status,Time:time?{time}:undefined,FastestLap:f?.time?{rank:f.positionText,lap:f.lap,Time:{time:f.time}}:undefined,archive:a};
    });
  }
  function standings(year,s){
    const drivers=(s.ds||[]).map(([position,id,points])=>({position,points,wins:s.drivers[id]?.[2],Driver:driver(id),Constructors:Object.entries(s.lineups).filter(([,list])=>list.includes(id)).map(([tid])=>team(tid))}));
    const teams=(s.cs||[]).map(([position,id,points])=>({position,points,wins:s.teams[id]?.[2],Constructor:team(id)}));
    const wrap=(key,rows)=>record({MRData:{StandingsTable:{StandingsLists:[{season:String(year),round:String(Object.keys(s.rounds).length),[key]:rows}]}}});
    return {driverRecord:wrap("DriverStandings",drivers),constructorRecord:wrap("ConstructorStandings",teams)};
  }
  global.RaceArchive={data,event,track,canonical,schedule,enrich,profile,identify,decode,season,results,standings,record,driver,team,race,hasYear:y=>Boolean(entries[y])};
})(window);
