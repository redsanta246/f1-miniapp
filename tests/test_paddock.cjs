const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),zlib=require("node:zlib"),assert=require("node:assert/strict");
const root=path.join(__dirname,".."),ctx={window:{}};
vm.createContext(ctx);
for(const f of ["archive-data.js","archive-tracks.js","paddock-data.js","archive-core.js"])vm.runInContext(fs.readFileSync(path.join(root,f),"utf8"),ctx);
const A=ctx.window.RaceArchive,P=ctx.window.RC_PADDOCK;
const json=x=>JSON.stringify(x);
assert.equal(Object.keys(P.drivers).length,921);
assert.equal(Object.keys(P.teams).length,187);
assert.equal(A.carCatalog().length,1152);
assert.equal(A.entityCatalog("drivers","Alain Prost")[0],"alain-prost");
assert.equal(A.entityCatalog("drivers","ZZZ no driver").length,0);
assert.equal(A.carCatalog({query:"Ferrari SF-24"})[0].name,"Ferrari SF-24");
assert.equal(A.carCatalog({year:1985,team:"mclaren"})[0].name,"McLaren MP4/2B");
let seasons=0,careerRecords=0,chassisYears=0,races=0;
const carYearPairs=new Set();
for(const year of Object.keys(A.data.events).map(Number)){
  seasons++;
  const data=JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(root,"archive",year+".json.gz"))));
  for(const kind of ["drivers","teams"]){
    for(const [id,stats] of Object.entries(data[kind])){
      assert(A.profile(id,kind),id);
      const rows=A.careerHistory(id,kind).filter(r=>r[0]===year);
      assert.equal(rows.length,1);
      const official=(data[kind==="drivers"?"ds":"cs"]||[]).find(r=>r[1]===id);
      assert.equal(json(rows[0]),json([year,official?.[0]??null,...stats.slice(1,4),official?.[2]??null]));
      careerRecords++;
    }
  }
  const cars=A.carCatalog({year});
  for(const [team,names] of Object.entries(data.cars)){
    assert.equal(json(cars.filter(c=>c.team===team).map(c=>c.name).sort()),json(names.slice().sort()));
    for(const name of names){
      const c=cars.find(c=>c.team===team&&c.name===name);
      assert(c);assert.equal(A.carProfile(c.id).name,name);
      carYearPairs.add(c.id+":"+year);chassisYears++;
    }
  }
  assert.equal(cars.length,Object.values(data.cars).flat().length);
  for(const [round,entry] of Object.entries(data.rounds)){
    if(!A.race(year,round))continue;
    races++;
    for(const kind of ["drivers","teams"]){
      const field=kind==="drivers"?"driverId":"constructorId";
      const expected=new Map();
      for(const row of entry.race||[]){
        const decoded=A.decode("race",row),id=decoded[field];
        if(!expected.has(id))expected.set(id,[]);
        expected.get(id).push(decoded);
      }
      // One representative result per round, plus exhaustive entity career and chassis checks above.
      const [id,rows]=expected.entries().next().value;
      const actual=A.seasonRounds(data,year,id,kind).find(r=>r.round===Number(round));
      assert(actual);assert.equal(json(actual.raceRows),json(rows));
    }
  }
}
assert.equal(seasons,77);assert.equal(races,1172);
assert.equal(careerRecords,Object.values(P.drivers).flat().length+Object.values(P.teams).flat().length);
assert.equal(chassisYears,carYearPairs.size);
assert.equal(chassisYears,A.carCatalog().reduce((n,c)=>n+c.years.length,0));
assert.equal(A.careerHistory("ferrari","teams")[0][5],null);
assert.equal(A.careerHistory("alain-prost","drivers").find(r=>r[0]===1988)[5],87);
assert.equal(A.careerHistory("ferrari","teams")[0][1],null); // No constructors' championship in 1950.
assert.equal(A.carProfile("invalid"),null);
console.log("PASS: "+careerRecords+" career season records, "+chassisYears+" chassis-season entries, "+races+" round links across "+seasons+" seasons.");
