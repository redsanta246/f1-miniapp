/* Race Control archive adapter. All historical facts: F1DB CC BY 4.0.
 * SVG track centreline samples are derived from julesr0y/f1-circuits-svg CC BY 4.0.
 * A missing datum is left missing; no historical timing or elevation is synthesized. */
(function(global){
  "use strict";
  const data=global.F1_ARCHIVE||{}, entries=data.events||{}, stored=new Map(), jobs=new Map();
  const norm=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
  const canonical=id=>global.F1_HISTORICAL?.aliases?.[id]||id;
  const event=race=>{
    const e=entries[race?.season]?.[race?.round];
    return e&&e.date===race.date&&canonical(race.Circuit?.circuitId)===e.circuit?e:null;
  };
  function track(circuit,race){
    const cid=circuit?.circuitId||"";
    if(global.F1_HISTORICAL?.layouts?.[cid])return {id:cid,data:global.F1_HISTORICAL?.layouts[cid]};
    if(!race)return null;
    const e=event(race), ids=global.F1_HISTORICAL?.seasons?.[canonical(cid)]?.[race.season]||[];
    const id=e?.layout||(ids.length===1?ids[0]:null);
    return id&&global.F1_HISTORICAL?.layouts[id]?{id,data:global.F1_HISTORICAL?.layouts[id]}:null;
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
  // A circuit index contains only actual championship events, not inferred season/layout pairs.
  let atlasIndex=null;
  const searchNormalize=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
  const circuitTerms={bahrain:"бахрейн сахир бахрейнський",monaco:"монако монте карло",silverstone:"сильверстоун сільверстоун великобритания велика британія",monza:"монца монца италия італія",'spa-francorchamps':"спа франкоршам бельгия бельгія",jacarepagua:"жакарепагуа рио ріо бразилия бразилія",interlagos:"интерлагос інтерлагос сан паулу бразилия бразилія",nurburgring:"нюрбургринг нюрбургрінг германия німеччина",hockenheimring:"хоккенхаймринг хоккенгаймринг германия німеччина",suzuka:"сузука судзука япония японія",melbourne:"мельбурн австралия австралія",catalunya:"барселона каталунья испания іспанія",spielberg:"шпильберг ред булл австрия австрія",hungaroring:"хунгароринг хунгарорінг венгрия угорщина",baku:"баку азербайджан",imola:"имола імола сан марино",zandvoort:"зандворт нидерланды нідерланди",shanghai:"шанхай китай",'yas-marina':"яс марина абу даби абу дабі оаэ оае",jeddah:"джидда саудовская аравия саудівська аравія",'marina-bay':"марина бей сингапур сінгапур",montreal:"монреаль канада жиля вильнёва",miami:"майами маямі сша",'las-vegas':"лас вегас сша",austin:"остин остін сша",'mexico-city':"мексика мехико мексиканський",lusail:"лусаил лусаїл катар",madring:"мадрид испания іспанія",'buenos-aires':"буэнос айрес буенос айрес аргентина",sepang:"сепанг малайзия малайзія",kyalami:"кьялами кьяламі юар південна африка"};
  function buildAtlas(){
    if(!global.F1_HISTORICAL?.layouts)return new Map();
    if(atlasIndex)return atlasIndex;
    atlasIndex=new Map();
    for(const [year,rounds] of Object.entries(entries))for(const [round,e] of Object.entries(rounds)){
      if(!data.circuits?.[e.circuit]||!global.F1_HISTORICAL?.layouts?.[e.layout])continue;
      if(!atlasIndex.has(e.circuit))atlasIndex.set(e.circuit,{...data.circuits[e.circuit],id:e.circuit,events:[],layouts:[]});
      const c=atlasIndex.get(e.circuit);
      c.events.push({year:Number(year),round:Number(round),date:e.date,name:e.name,layout:e.layout,length:e.length,turns:e.turns,direction:e.direction,type:e.type});
    }
    for(const c of atlasIndex.values()){
      c.events.sort((a,b)=>b.year-a.year||b.round-a.round);
      const grouped=new Map();
      for(const e of c.events){if(!grouped.has(e.layout))grouped.set(e.layout,[]);grouped.get(e.layout).push(e)}
      c.layouts=[...grouped].map(([id,events])=>({id,events,years:[...new Set(events.map(e=>e.year))].sort((a,b)=>a-b)}));
      c.years=[...new Set(c.events.map(e=>e.year))].sort((a,b)=>a-b);
      c.search=searchNormalize([c.id,c.name,c.locality,c.country,circuitTerms[c.id],...new Set(c.events.map(e=>e.name)),...Object.keys(global.F1_HISTORICAL?.aliases||{}).filter(k=>global.F1_HISTORICAL?.aliases[k]===c.id)].join(" "));
    }
    return atlasIndex;
  }
  function circuitHistory(id){return buildAtlas().get(canonical(id))||null}
  function circuitCatalog({query="",year=null,sort="name",multi=false}={}){
    const words=searchNormalize(query).split(" ").filter(Boolean);
    return [...buildAtlas().values()].filter(c=>(year==null||c.years.includes(Number(year)))&&(!multi||c.layouts.length>1)&&words.every(w=>c.search.includes(w))).sort((a,b)=>sort==="events"?b.events.length-a.events.length||a.name.localeCompare(b.name):sort==="recent"?b.events[0].date.localeCompare(a.events[0].date)||a.name.localeCompare(b.name):a.name.localeCompare(b.name));
  }
  function layoutEvent(id,layout,year,round){
    const c=circuitHistory(id),g=c?.layouts.find(x=>x.id===layout);if(!g)return null;
    return year==null?g.events[0]:g.events.find(e=>e.year===Number(year)&&e.round===Number(round))||null;
  }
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
  const archiveCacheName="racecontrol-archive-"+data.version;
  function checkYear(year){year=String(year);if(!/^\d{4}$/.test(year)||!entries[year])throw new Error("Season is not in the archive");return year}
  const seasonUrl=year=>"archive/"+year+".json.gz";
  async function decodeSeasonResponse(res,year){
    const buffer=await res.arrayBuffer(),bytes=new Uint8Array(buffer);let raw;
    if(bytes[0]===31&&bytes[1]===139){
      if(typeof DecompressionStream!=="function")throw new Error("Archive requires a modern browser");
      raw=await new Response(new Blob([buffer]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
    }else raw=new TextDecoder().decode(buffer);
    const payload=JSON.parse(raw);
    if(!payload.rounds||!payload.drivers||!payload.teams||Object.keys(entries[year]).some(r=>!payload.rounds[r]))throw new Error("Invalid archive");
    return payload;
  }
  function retain(year,payload){stored.set(year,payload);if(stored.size>4)stored.delete(stored.keys().next().value);return payload}
  async function season(year){
    year=checkYear(year);
    if(stored.has(year))return stored.get(year);
    if(jobs.has(year))return jobs.get(year);
    const req=(async()=>{
      const url=seasonUrl(year);let cache=null,res=null;
      try{if("caches" in global){cache=await global.caches.open(archiveCacheName);res=await cache.match(url)}}catch(_){}
      if(res){try{return retain(year,await decodeSeasonResponse(res,year))}catch(_){try{await cache.delete(url)}catch(__){}}}
      res=await fetch(url);if(!res.ok)throw new Error("Archive unavailable: "+res.status);
      const copy=cache?res.clone():null,payload=await decodeSeasonResponse(res,year);
      if(copy)try{await cache.put(url,copy)}catch(_){}
      return retain(year,payload);
    })();
    jobs.set(year,req);
    try{return await req}finally{jobs.delete(year)}
  }
  async function savedSeasons(){
    if(!("caches" in global))return [];
    const cache=await global.caches.open(archiveCacheName),keys=await cache.keys();
    return [...new Set(keys.map(k=>/\/archive\/(\d{4})\.json\.gz$/.exec(new URL(k.url).pathname)?.[1]).filter(y=>entries[y]))].map(Number).sort((a,b)=>b-a);
  }
  async function saveSeason(year){
    year=checkYear(year);if(!("caches" in global))throw new Error("Cache unavailable");
    const cache=await global.caches.open(archiveCacheName),url=seasonUrl(year),old=await cache.match(url);
    if(old){try{retain(year,await decodeSeasonResponse(old,year));return true}catch(_){await cache.delete(url)}}
    await season(year);
    if(await cache.match(url))return true;
    // The in-memory LRU can contain a season even if durable storage failed earlier.
    const response=await fetch(url);if(!response.ok)throw new Error("Archive unavailable");
    const clone=response.clone();retain(year,await decodeSeasonResponse(response,year));await cache.put(url,clone);return true;
  }
  async function removeSeason(year){
    year=checkYear(year);if(jobs.has(year))await jobs.get(year).catch(()=>{});
    stored.delete(year);if(!("caches" in global))return false;
    return (await global.caches.open(archiveCacheName)).delete(seasonUrl(year));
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
  // Career and chassis index is derived from the same fixed F1DB snapshot.
  let carIndex;
  const cars=()=>global.RC_PADDOCK?(carIndex??=global.RC_PADDOCK.cars.map(([team,name,years],i)=>({id:String(i),team,name,years}))):[];
  const careerHistory=(id,kind="drivers")=>global.RC_PADDOCK?.[kind]?.[id]||[];
  const carProfile=id=>/^\d+$/.test(String(id))?cars()[Number(id)]||null:null;
  const searchMatch=(query,values)=>searchNormalize(query).split(" ").filter(Boolean).every(w=>searchNormalize(values.join(" ")).includes(w));
  function carCatalog({year=null,team=null,query=""}={}){
    return cars().filter(c=>(year==null||c.years.includes(Number(year)))&&(!team||c.team===team)&&searchMatch(query,[c.name,profile(c.team,"teams")?.name,c.team,...c.years])).sort((a,b)=>a.name.localeCompare(b.name));
  }
  function entityCatalog(kind,query=""){
    return Object.keys(global.RC_PADDOCK?.[kind]||{}).filter(id=>{const p=profile(id,kind);return p&&searchMatch(query,[p.name,p.full,p.country,id])}).sort((a,b)=>profile(a,kind).name.localeCompare(profile(b,kind).name));
  }
  function seasonRounds(s,year,id,kind){
    const field=kind==="drivers"?"driverId":"constructorId";
    return Object.keys(s?.rounds||{}).map(Number).sort((a,b)=>a-b).flatMap(round=>{
      const r=race(year,round);if(!r)return [];
      const data=s.rounds[round],pick=k=>(data[k]||[]).map(row=>decode(k,row)).filter(a=>a[field]===id);
      const raceRows=pick("race"),sprint=pick("sprint"),qualifying=pick("qualifying"),grid=pick("grid");
      const pre=pick("pre"),q1=pick("q1"),q2=pick("q2");
      if(!raceRows.length&&!sprint.length&&!qualifying.length&&!grid.length&&!pre.length&&!q1.length&&!q2.length)return [];
      return [{round,race:r,raceRows,sprint,qualifying,grid,pre,q1,q2}];
    });
  }
  // Search only the compact archive already shipped with the home screen.
  // Additional spellings are index terms, never used as profile or race data.
  const lookupTerms={
    "ayrton-senna":"айртон сенна сенна аиртон","michael-schumacher":"михаэль михаель михаил шумахер міхаель",
    "ralf-schumacher":"ральф шумахер","mick-schumacher":"мик мік шумахер","alain-prost":"ален прост",
    "lewis-hamilton":"люис льюис льюїс хэмилтон хемилтон хемілтон гемілтон гамільтон гэмилтон",
    "max-verstappen":"макс ферстаппен верстаппен ферстапен","jos-verstappen":"йос ферстаппен верстаппен",
    "charles-leclerc":"шарль леклер леклерк","lando-norris":"ландо норрис норріс","oscar-piastri":"оскар пиастри піастрі",
    "sebastian-vettel":"себастьян феттель веттель","fernando-alonso":"фернандо алонсо","george-russell":"джордж расселл рассел",
    "kimi-raikkonen":"кими кімі райкконен ряйкконен райкконен","carlos-sainz":"карлос сайнс сайнз",
    "sergio-perez":"серхио серхіо перес","niki-lauda":"ники нікі лауда","juan-manuel-fangio":"хуан мануэль мануель фанхио фанхіо",
    ferrari:"феррари феррарі ферари ферарі скудерия скудерія",mclaren:"макларен макларэн",
    "red-bull":"ред булл редбулл ред бул редбул",mercedes:"мерседес", "aston-martin":"астон мартин мартін",
    williams:"уильямс вільямс",alpine:"альпин альпін",sauber:"заубер",haas:"хаас гаас",renault:"рено",
    lotus:"лотус",benetton:"бенеттон",audi:"ауди ауді",cadillac:"кадиллак каділлак",
    melbourne:"мельбурн австралия австралія альберт парк",portimao:"портимао портиман портіман алгарве португалия португалія",
    istanbul:"стамбул турция туреччина",silverstone:"силверстоун сілверстоун британия британія",
    monza:"монза",bahrain:"бахрайн",catalunya:"барселона испания іспанія"
  };
  let lookupIndex;
  function lookupRow(kind,id,title,sub,terms,extra={}){
    return {kind,id,title,sub,...extra,label:searchNormalize(title),key:searchNormalize([title,id,sub,terms,lookupTerms[id]].join(" "))};
  }
  function* archiveIndex(){
    const rows=[];
    for(const kind of ["drivers","teams"])for(const [id,p] of Object.entries(data[kind])){
      if(rows.length%48===0)yield;
      rows.push(lookupRow(kind,id,p.name,p.country,p.abbr,{code:p.abbr?.toLowerCase()}));
    }
    const venues=new Map();
    for(const [id,c] of Object.entries(data.circuits)){
      if(rows.length%48===0)yield;
      const row=lookupRow("circuits",id,c.name,[c.locality,c.country].filter(Boolean).join(" "),circuitTerms[id]);
      rows.push(row);venues.set(id,row.key);
    }
    for(const year of Object.keys(entries).reverse())for(const [round,e] of Object.entries(entries[year])){
      if(rows.length%24===0)yield;
      const row=lookupRow("races",year+"-"+round,e.name,year+" · R"+round+" · "+data.circuits[e.circuit].name,
        [e.official,e.date].join(" "),{year,round});
      row.key+=" "+venues.get(e.circuit)+" гран при прі гп gp";
      rows.push(row);
    }
    return rows;
  }
  // Prepare small batches in idle time. An early query completes the same
  // iterator synchronously so Enter can never select a partial result.
  let builder;
  function advanceLookup(){
    const step=(builder??=archiveIndex()).next();
    if(step.done){lookupIndex=step.value;builder=null}
  }
  function warmLookup(){
    if(!global.requestIdleCallback||lookupIndex)return;
    global.requestIdleCallback(deadline=>{
      const start=performance.now();
      while(!lookupIndex&&deadline.timeRemaining()>3&&performance.now()-start<6)advanceLookup();
      if(!lookupIndex)warmLookup();
    });
  }
  function lookup(query,upcoming=[]){
    const q=searchNormalize(String(query).slice(0,96));
    if(!q)return [];
    const words=q.split(" ");
    const live=upcoming.map(item=>lookupRow("races",item.id,item.title,item.sub,[item.terms,circuitTerms[item.id]].join(" "),{item}));
    const hits=[];
    while(!lookupIndex)advanceLookup();
    for(const row of live.concat(lookupIndex)){
      if(!words.every(w=>row.key.includes(w)))continue;
      const title=row.label;
      const score=title===q?0:row.code===q?0.5:title.startsWith(q)?1:
        words.every(w=>(" "+row.key+" ").includes(" "+w+" "))?2:3;
      hits.push({row,score:score+(row.kind==="races"?0.5:0)});
    }
    // Disambiguate shared surnames by recorded starts.
    const starts=r=>r.kind==="drivers"?data.drivers[r.id].career?.[0]||0:0;
    return hits.sort((a,b)=>a.score-b.score||starts(b.row)-starts(a.row)).map(hit=>hit.row);
  }
  global.RaceArchive={lookup,warmLookup,careerHistory,carProfile,carCatalog,entityCatalog,seasonRounds,data,event,track,canonical,circuitHistory,circuitCatalog,layoutEvent,schedule,enrich,profile,identify,decode,season,savedSeasons,saveSeason,removeSeason,results,standings,record,driver,team,race,hasYear:y=>Boolean(entries[y])};
})(window);
