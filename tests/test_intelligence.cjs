const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),zlib=require("node:zlib"),assert=require("node:assert/strict");
const root=path.join(__dirname,".."),ctx={window:{}};vm.createContext(ctx);
for(const f of ["archive-data.js","archive-tracks.js","paddock-data.js","archive-core.js","analytics-data.js","analytics-core.js","intelligence-data.js","intelligence-core.js"])vm.runInContext(fs.readFileSync(path.join(root,f),"utf8"),ctx);
const A=ctx.window.RaceArchive,C=ctx.window.RCIntel,I=ctx.window.RC_INTEL_TEAMS,X=ctx.window.RCAnalysis;
const same=(a,b)=>assert.equal(JSON.stringify(a),JSON.stringify(b));
const load=y=>JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(root,"archive",y+".json.gz"))));
const R=require("../replay-core.js");let stopCount=0,withStops=0;
const expected={};let rounds=0,standingChecks=0;
for(const [year,events] of Object.entries(A.data.events)){
 const s=load(year);
 for(const round of Object.keys(events)){
   const r=s.rounds[round],facts=C.raceFacts(s,year,round),raw=(r.race||[]).map(row=>A.decode("race",row));
   assert.equal(facts.race.date,events[round].date);assert.equal(facts.listed,new Set(raw.filter(x=>x.driverId).map(x=>x.driverId)).size||null);
   same(facts.winners,[...new Set(raw.filter(x=>x.positionText==="1").map(x=>x.driverId).filter(Boolean))]);
   const records=(r.pit||[]).map(row=>A.decode("pit",row));
   const observed=R.pitStrategy(R.pitRows(records.map(p=>({...p,duration:p.time}))));
   assert.equal(observed.count,records.length,year+"/"+round);
   if(records.length)withStops++;
   stopCount+=records.length;
   same(observed.laps.map(x=>[x.lap,x.drivers.slice().sort()]),
     [...new Set(records.map(p=>p.lap))].sort((a,b)=>a-b).map(lap=>[lap,records.filter(p=>p.lap===lap).map(p=>p.driverId).sort()]));
   const groups=new Map();
   for(const row of raw){if(!row.driverId||!A.profile(row.constructorId,"teams"))continue;if(!groups.has(row.constructorId))groups.set(row.constructorId,[]);groups.get(row.constructorId).push(row)}
   for(const [team,list] of groups){
     const positions=list.map(x=>C.pos(x.positionText)).filter(x=>x!==null),grids=list.map(x=>C.pos(x.gridPositionText)).filter(x=>x!==null);
     (expected[team]||=[]).push([Number(year),Number(round),positions.length?Math.min(...positions):null,new Set(list.filter(x=>C.pos(x.positionText)!==null).map(x=>x.driverId)).size,new Set(list.map(x=>x.driverId)).size,grids.length?Math.min(...grids):null]);
   }
   rounds++;
 }
 for(const kind of ["drivers","teams"]){
   const base=C.championship(s,Number(year),kind),ids=base.order.slice(0,5),m=C.championship(s,Number(year),kind,ids);
   assert.equal(m.rows.length,Object.keys(events).length);
   for(const row of m.rows){const key=kind==="teams"?"cs":"ds",raw=s.rounds[row.round][key]||[];
     ids.forEach((id,i)=>{const candidates=raw.filter(r=>r[1]===id&&C.pos(r[0])!==null).sort((a,b)=>Number(a[0])-Number(b[0]));const best=candidates[0];
       assert.equal(row.values[i]?.rank??null,best?Number(best[0]):null);assert.equal(row.values[i]?.points??null,best?.[2]??null);standingChecks++;
     })
   }
 }
}
assert.equal(stopCount,22867);assert.equal(withStops,620);assert.equal(rounds,1172);assert.equal(Object.keys(I).length,186);for(const id of Object.keys(I))same(I[id],expected[id]);
const s24=load(2024),b=C.raceFacts(s24,2024,1),s25=load(2025),b25=C.raceFacts(s25,2025,4);
same(b.winners,["max-verstappen"]);assert.equal(b.maxLaps,57);assert.equal(b.stops,43);assert.equal(b.fastest.ms,92608);assert(C.commonDrivers(b,b25).length>10);
const c88=C.championship(load(1988),1988,"drivers",["ayrton-senna","alain-prost"]);same(c88.rows.at(-1).values.map(v=>v.points),[90,87]);assert.equal(c88.rows.at(-1).values[1].gap,3);
assert.equal(C.championship(load(1950),1950,"teams").order.length,0);
const dup=C.standingsMap({cs:[["3","a",12],["1","a",15],["2","b",10]]},"teams");assert.equal(dup.get("a").points,15);
const d=C.teamDuel(s24,2024,"red-bull",["max-verstappen","sergio-perez"]);assert.equal(d.rows[0].finish[0],1);assert.equal(d.rows[0].finish[1],2);assert.equal(d.rows[0].qualDelta.phase,"q3");assert.equal(d.rows[0].qualDelta.delta,-358);assert(d.qualifying.count>10);assert(d.racePoints.count>10);
assert.equal(C.pairedQual([{q3:"1:21.000"}],[{q1:"1:22.000"}]),null);
assert.equal(C.pairedQual([{q3:"1:21.000",q2:"1:22.000"}],[{q2:"1:23.000"}]).phase,"q2");
assert.equal(C.pairedQual([{time:"1:22.000"},{time:"1:21.000"}],[{time:"1:23.000"}]),null);
assert.equal(C.median([3,1,2,4]),2.5);
const career=C.career("lewis-hamilton","drivers");assert.equal(career[0].year,2007);assert(career.some(r=>r.year===2008&&r.rank===1));assert(career.every(y=>y.winRate===null||y.winRate>=0));
const track=C.teamCircuit("ferrari","monza");assert(track.events>65);assert(track.wins>15);assert(track.podiums>=track.wins);assert(C.teamCircuits("ferrari").some(c=>c.id==="monza"));
const layout=C.teamCircuit("red-bull","bahrain","bahrain-3");assert.equal(layout.events,1);assert.equal(layout.wins,0);assert.equal(C.teamCircuit("racing-point","bahrain","bahrain-3").wins,1);
const bad=C.teamCircuit("nonexistent","monza");assert.equal(bad.events,0);
console.log("PASS: "+rounds+" race comparisons; "+standingChecks+" official standing checks; "+Object.values(I).flat().length+" team-event rows; paired timing, career and circuit history");

for(const [query,id] of [["VER","max-verstappen"],["Spa 2021","2021-12"],["monza","monza"],["Monza 2024","2024-16"],["Сільверстоун 1950","1950-1"],["ферстаппен","max-verstappen"],["Макларен","mclaren"],["Portimão","portimao"]]){
  assert.equal(A.lookup(query)[0].id,id,query);
}
assert.equal(A.lookup("  ...  ").length,0);
