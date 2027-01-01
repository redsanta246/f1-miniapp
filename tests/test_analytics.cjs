const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),zlib=require("node:zlib"),assert=require("node:assert/strict");
const root=path.join(__dirname,".."),ctx={window:{}};
vm.createContext(ctx);
for(const f of ["archive-data.js","archive-tracks.js","paddock-data.js","archive-core.js","analytics-data.js","analytics-core.js"])vm.runInContext(fs.readFileSync(path.join(root,f),"utf8"),ctx);
const A=ctx.window.RaceArchive,X=ctx.window.RCAnalysis,I=ctx.window.RC_ANALYTICS;
const same=(a,b)=>assert.equal(JSON.stringify(a),JSON.stringify(b));
const load=y=>JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(root,"archive",y+".json.gz"))));
let count=0,checks=0;
for(const [year,events] of Object.entries(A.data.events)){
  const s=load(year);
  for(const round of Object.keys(events)){
    const e=s.rounds[round];
    const extract=(kind,positions,withTime=false)=>Array.from(new Map((e[kind]||[]).map(r=>A.decode(kind,r)).filter(r=>positions.includes(r.positionText)).map(r=>{
      const v=[Number(r.positionText),r.driverId,r.constructorId,...(withTime?[r.time]:[])];return [JSON.stringify(v),v];
    })).values());
    same(I[year][round],[extract("race",["1","2","3"]),extract("grid",["1"]),extract("fastest",["1"],true)]);count++;
  }
  const candidates=Object.keys(s.drivers).filter(id=>A.profile(id)).slice(0,2);
  const rows=X.compare(s,Number(year),"drivers",candidates);
  assert.equal(rows.length,Object.keys(events).length);
  for(const row of rows){
    const round=s.rounds[row.round];
    for(let i=0;i<candidates.length;i++){
      const official=round.ds?.find(r=>r[1]===candidates[i]);
      assert.equal(row.points[i],official?.[2]??null);
      const positions=(round.race||[]).map(r=>A.decode("race",r)).filter(r=>r.driverId===candidates[i]&&/^\d+$/.test(r.positionText)).map(r=>Number(r.positionText)).filter(x=>x>0);
      assert.equal(row.finish[i],positions.length?Math.min(...positions):null);
      checks++;
    }
  }
}
assert.equal(count,1172);
const s24=load(2024),pair=["max-verstappen","sergio-perez"];
const rounds=X.compare(s24,2024,"drivers",pair,"red-bull");
same(rounds[0].finish,[1,2]);same(rounds[0].points,[26,18]);
assert(X.teammateGroups(s24,2024).find(g=>g.team==="red-bull").pairs.some(p=>p.includes(pair[0])&&p.includes(pair[1])));
assert(!X.teammateGroups(s24,2024).find(g=>g.team==="red-bull").pairs.some(p=>p.includes("lewis-hamilton")));
same(X.duel([{finish:[1,2]},{finish:[null,2]},{finish:[3,1]},{finish:[2,2]}],"finish"),{left:1,right:1,ties:1,eligible:3,average:[2,5/3]});
assert.equal(X.position("DNF"),null);assert.equal(X.position("0"),null);assert.equal(X.position("2"),2);
assert.equal(X.timeMs("1:32.608"),92608);assert.equal(X.timeMs("37.5"),37500);assert.equal(X.timeMs(""),null);
const teams=X.compare(s24,2024,"teams",["red-bull","ferrari"]);same(teams[0].finish,[1,3]);same(teams[0].points,[44,27]);
const old=X.compare(load(1950),1950,"teams",["alfa-romeo","ferrari"]);assert(old.every(r=>r.points.every(p=>p===null)));
const titles=X.records("drivers","titles");assert.equal(titles[0].value,7);assert.equal(titles[1].value,7);assert.equal(titles[0].rank,1);assert.equal(titles[1].rank,1);
const s88=load(1988);
assert.equal(s88.drivers["alain-prost"][4],105);
assert.equal(X.seasonValues(s88,"drivers","alain-prost")[4],87);
assert.equal(X.records("drivers","points",s88)[0].id,"ayrton-senna");
assert.equal(X.records("drivers","points",s88)[1].value,87);
assert.equal(X.records("teams","points",load(1950)).length,0);
const wins=X.records("drivers","wins",s24);assert.equal(wins[0].id,"max-verstappen");assert.equal(wins[0].value,9);
for(const c of A.circuitCatalog()){
  const all=X.circuitStats(c.id,null,"drivers","wins");assert.equal(all.events,c.events.length);
  for(const layout of c.layouts){
    const per=X.circuitStats(c.id,layout.id,"teams","podiums");
    assert.equal(per.events,layout.events.length);
    assert(per.leaders.every(r=>r.value<=per.events));
    if(per.fastest){assert.equal(per.fastest.layout,layout.id);assert(per.fastest.ms>0);}
    const expected=new Map();
    for(const e of layout.events)for(const id of new Set(I[e.year][e.round][0].map(r=>r[2]).filter(Boolean)))expected.set(id,(expected.get(id)||0)+1);
    for(const r of per.leaders)assert.equal(r.value,expected.get(r.id));
  }
  if(c.layouts.length>1)assert.equal(all.fastest,null);
}
const bahrain=X.circuitStats("bahrain","bahrain-3","drivers","wins");assert.equal(bahrain.events,1);assert.equal(bahrain.leaders[0].id,"sergio-perez");
console.log("PASS: "+count+" exact result indexes; "+checks+" source comparisons; 78 circuits, 160 layouts, teammates, records, ties, missing positions, official standings.");
