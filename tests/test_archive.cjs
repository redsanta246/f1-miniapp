const fs=require("node:fs"), path=require("node:path"), vm=require("node:vm"), zlib=require("node:zlib"), assert=require("node:assert/strict");
const root=path.join(__dirname,"..");
const ctx={window:{},console,Map,Set,Date,URL,Blob,Response,DecompressionStream,TextDecoder,Uint8Array,fetch:async url=>new Response(fs.readFileSync(path.join(root,url)))};
vm.createContext(ctx);
for(const f of ["archive-data.js","archive-tracks.js","archive-core.js"])vm.runInContext(fs.readFileSync(path.join(root,f),"utf8"),ctx);
const {RaceArchive:A,F1_ARCHIVE:d,F1_HISTORICAL:g}=ctx.window;
(async()=>{
let races=0,qualifying=0,grid=0,results=0;
assert.equal(Object.keys(d.events).length,77);
assert.equal(Object.keys(d.circuits).length,78);assert.equal(Object.keys(g.layouts).length,160);
for(const [year,events] of Object.entries(d.events)){
 const file=path.join(root,"archive",year+".json.gz"),s=JSON.parse(zlib.gunzipSync(fs.readFileSync(file)));
 const schedule=A.schedule(year);assert.equal(schedule.length,Object.keys(events).length);
 for(const r of schedule){
   races++;const e=A.event(r);assert(e,"event "+year+":"+r.round);
   const t=A.track(r.Circuit,r);assert.equal(t.id,e.layout,year+":"+r.round);assert(t.data.closed);
   assert.equal(JSON.stringify(t.data.points[0]),JSON.stringify(t.data.points.at(-1)));
   assert(t.data.points.every(p=>p.length===2&&p.every(x=>Number.isFinite(x)&&x>=0&&x<=1)));
   const round=s.rounds[r.round];assert(round?.race?.length);assert(round?.qualifying?.length);assert(round?.grid?.length);
   results+=round.race.length;qualifying+=round.qualifying.length;grid+=round.grid.length;
 }
}
assert.equal(races,1172);
const catalog=A.circuitCatalog();assert.equal(catalog.length,78);assert.equal(catalog.reduce((n,c)=>n+c.events.length,0),1172);assert.equal(catalog.reduce((n,c)=>n+c.layouts.length,0),160);
const indexed=new Set();for(const c of catalog){assert(c.years.length);for(const layout of c.layouts){assert(g.layouts[layout.id]);assert(layout.events.length);for(const item of layout.events){const key=item.year+":"+item.round;assert(!indexed.has(key),key);indexed.add(key);const race=A.race(item.year,item.round);const e=A.event(race);assert.equal(e.circuit,c.id);assert.equal(e.layout,layout.id);assert.equal(e.length,item.length);assert.equal(e.turns,item.turns);assert.equal(A.layoutEvent(c.id,layout.id,item.year,item.round).date,e.date)}}}assert.equal(indexed.size,1172);
assert.equal(A.circuitHistory("villeneuve").id,"montreal");assert.equal(A.circuitCatalog({query:"Бахрейн",year:2020})[0].id,"bahrain");assert(A.circuitCatalog({query:"Francorchamps"}).some(c=>c.id==="spa-francorchamps"));assert(A.circuitCatalog({query:"ZZZ no circuit"}).length===0);assert(A.circuitCatalog({multi:true}).every(c=>c.layouts.length>1));assert(A.circuitCatalog({year:1950}).every(c=>c.years.includes(1950)));assert.equal(A.circuitHistory("bahrain").layouts.length,3);assert.equal(A.layoutEvent("bahrain","bahrain-1",2020,15).length,5.412);assert.equal(A.layoutEvent("bahrain","bahrain-3",2020,16).length,3.543);assert.equal(A.layoutEvent("bahrain","bahrain-3",2020,15),null);

const jac=A.race(1985,1);assert.equal(A.event(jac).layout,"jacarepagua-1");assert.equal(A.event(jac).length,5.031);
assert.equal(A.event(A.race(2020,15)).layout,"bahrain-1");assert.equal(A.event(A.race(2020,16)).layout,"bahrain-3");
assert.notEqual(A.event(A.race(1950,1)).layout,A.event(A.race(2026,9)).layout);
const s=await A.season(1950);assert(A.results(A.race(1950,1),s).length>15);
assert(A.standings(1950,s).driverRecord.payload.MRData.StandingsTable.StandingsLists[0].DriverStandings.length>10);
assert.equal(A.standings(1950,s).constructorRecord.payload.MRData.StandingsTable.StandingsLists[0].ConstructorStandings.length,0);
assert.equal(A.event({...jac,round:"2"}),null);
assert.equal(A.track({circuitId:"bahrain"},{season:2020,round:99,date:"2020-12-01",Circuit:{circuitId:"bahrain"}}),null);
const {dueSessions}=await import("../bot/worker.mjs");
const now=Date.parse("2027-03-01T10:00:00Z");
const upcoming={season:"2027",round:"1",raceName:"Test",date:"2027-03-01",time:"12:00:00Z",FirstPractice:{date:"2027-03-01",time:"10:25:00Z"}};
assert.equal(dueSessions([upcoming],now).length,1);assert.equal(dueSessions([upcoming],now)[0].name,"Practice 1");
assert.equal(dueSessions([{...upcoming,FirstPractice:{date:"2027-03-01"}}],now).length,0);
console.log("PASS: 1172/1172 archived GPs; 160 closed era-specific layouts; "+results+" race results, "+qualifying+" qualifying, "+grid+" grid entries; Bahrain double layout; Jacarepaguá; 1950 standings; gzip loader; reminder timing.");
})().catch(e=>{console.error(e);process.exitCode=1});
