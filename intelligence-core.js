/* Race Control 3.8: verified archive comparisons, no reconstructed standings. */
(function(root){
"use strict";
const A=root.RaceArchive, X=root.RCAnalysis, teamIndex=root.RC_INTEL_TEAMS||{};
const number=v=>v!==null&&v!==undefined&&v!==""&&Number.isFinite(Number(v))?Number(v):null;
const pos=v=>/^\d+$/.test(String(v??""))&&Number(v)>0?Number(v):null;
const min=vs=>{const a=vs.filter(v=>v!=null);return a.length?Math.min(...a):null};
const max=vs=>{const a=vs.filter(v=>v!=null);return a.length?Math.max(...a):null};
const uniq=vs=>[...new Set(vs.filter(Boolean))];
function median(values){const a=values.filter(Number.isFinite).sort((x,y)=>x-y),i=Math.floor(a.length/2);return a.length?(a.length%2?a[i]:(a[i-1]+a[i])/2):null}
function roundRows(s,round,kind){return (s?.rounds?.[round]?.[kind]||[]).map(row=>A.decode(kind,row))}
function roundKeys(s,year){return Object.keys(s?.rounds||{}).map(Number).filter(n=>A.race(year,n)).sort((a,b)=>a-b)}
function driverResults(rows){
 const grouped=new Map();
 for(const r of rows){if(!r.driverId)continue;if(!grouped.has(r.driverId))grouped.set(r.driverId,[]);grouped.get(r.driverId).push(r)}
 return [...grouped].map(([id,rs])=>({id,teams:uniq(rs.map(r=>r.constructorId)),finish:min(rs.map(r=>pos(r.positionText))),grid:min(rs.map(r=>pos(r.gridPositionText))),laps:max(rs.map(r=>number(r.laps))),shared:rs.length>1||rs.some(r=>r.sharedCar==="true"||r.sharedCar===true)}))
}
function raceFacts(s,year,round){
 const race=A.race(year,round);if(!race)return null;
 const raw=roundRows(s,round,"race"),drivers=driverResults(raw),event=A.event(race);
 const winners=uniq(raw.filter(r=>pos(r.positionText)===1).map(r=>r.driverId)),winnerTeams=uniq(raw.filter(r=>pos(r.positionText)===1).map(r=>r.constructorId));
 const firstGrid=uniq(roundRows(s,round,"grid").filter(r=>pos(r.positionText)===1).map(r=>r.driverId));
 const podium=[1,2,3].map(p=>({position:p,drivers:uniq(raw.filter(r=>pos(r.positionText)===p).map(r=>r.driverId))}));
 const fastest=roundRows(s,round,"fastest").filter(r=>X.timeMs(r.time)!=null).sort((a,b)=>X.timeMs(a.time)-X.timeMs(b.time));
 const stops=roundRows(s,round,"pit"),validStops=new Set(stops.filter(r=>r.driverId&&number(r.stop)>0&&number(r.lap)>0).map(r=>r.driverId+":"+r.stop));
 return {race,layout:event?.layout??null,length:number(event?.length),winners,winnerTeams,firstGrid,podium,drivers,
  listed:drivers.length||null,classified:drivers.length?drivers.filter(d=>d.finish!==null).length:null,maxLaps:max(drivers.map(d=>d.laps)),
  stops:validStops.size||null,fastest:fastest.length?{driver:fastest[0].driverId,time:fastest[0].time,ms:X.timeMs(fastest[0].time)}:null};
}
function commonDrivers(a,b){
 const byB=new Map(b.drivers.map(d=>[d.id,d]));
 return a.drivers.filter(d=>byB.has(d.id)).map(d=>({id:d.id,a:d,b:byB.get(d.id)})).sort((x,y)=>(x.a.finish??999)-(y.a.finish??999)||(x.b.finish??999)-(y.b.finish??999)||x.id.localeCompare(y.id));
}
// F1DB sometimes has multiple constructor standings rows (engine/tyre partnerships).
// Keep the best numerical rank; never sum championship values.
function standingsMap(raw,kind){
 const m=new Map(),key=kind==="teams"?"cs":"ds";
 for(const row of raw?.[key]||[]){
   const [place,id,p]=row,rank=pos(place);if(!id||rank===null)continue;
   const old=m.get(id);if(!old||rank<old.rank)m.set(id,{id,rank,points:number(p)});
 }
 return m;
}
function championship(s,year,kind,ids=[]){
 const rounds=roundKeys(s,year).map(round=>{const map=standingsMap(s.rounds[round],kind);return {round,race:A.race(year,round),map,leader:[...map.values()].find(d=>d.rank===1)||null}});
 const latest=[...rounds].reverse().find(r=>r.map.size),choices=new Set(rounds.flatMap(r=>[...r.map.keys()]));
 const order=[...choices].filter(id=>A.profile(id,kind)).sort((a,b)=>(latest?.map.get(a)?.rank??999)-(latest?.map.get(b)?.rank??999)||a.localeCompare(b));
 const selected=uniq(ids).filter(id=>choices.has(id)&&A.profile(id,kind)).slice(0,5);
 return {order,selected,latest:latest?.round??null,rows:rounds.map(r=>({round:r.round,race:r.race,leader:r.leader,
   values:selected.map(id=>{const v=r.map.get(id);return v?{...v,gap:v.points!=null&&r.leader?.points!=null?r.leader.points-v.points:null}:null})}))};
}
function pairedQual(a,b){
 if(a.length!==1||b.length!==1)return null;
 const [x]=a,[y]=b;
 for(const phase of ["q3","q2","q1"]){const l=X.timeMs(x[phase]),r=X.timeMs(y[phase]);if(l!=null&&r!=null)return {phase,a:l,b:r,delta:l-r}}
 if(["q1","q2","q3"].some(k=>x[k]||y[k]))return null;
 const l=X.timeMs(x.time),r=X.timeMs(y.time);return l!=null&&r!=null?{phase:"time",a:l,b:r,delta:l-r}:null;
}
function teamDuel(s,year,team,ids){
 if(ids.length!==2||ids[0]===ids[1])return null;
 const rows=roundKeys(s,year).map(round=>{
   const paired=kind=>ids.map(id=>roundRows(s,round,kind).filter(r=>r.constructorId===team&&r.driverId===id));
   const race=paired("race"),qual=paired("qualifying"),grid=paired("grid"),sprint=paired("sprint"),fast=paired("fastest");
   const positions=rs=>rs.map(v=>min(v.map(r=>pos(r.positionText))));
   const pp=rs=>rs.map(v=>v.length===1&&v[0].sharedCar!=="true"&&v[0].sharedCar!==true?number(v[0].points):null);
   const times=fast.map(v=>min(v.map(r=>X.timeMs(r.time))));
   return {round,race:A.race(year,round),finish:positions(race),qualifying:positions(qual),grid:positions(grid),sprint:positions(sprint),
     racePoints:pp(race),sprintPoints:pp(sprint),qualDelta:pairedQual(...qual),fastDelta:times.every(v=>v!==null)?times[0]-times[1]:null,
     bothRace:race.every(v=>v.length>0),bothQual:qual.every(v=>v.length>0)};
 }).filter(r=>r.bothRace||r.bothQual||["finish","grid","sprint"].some(k=>r[k].every(v=>v!==null)));
 const sumPair=key=>{const eligible=rows.filter(r=>r[key].every(v=>v!==null));return {count:eligible.length,values:ids.map((_,i)=>eligible.length?eligible.reduce((sum,r)=>sum+r[key][i],0):null)}};
 const qual=rows.filter(r=>r.qualDelta),fast=rows.filter(r=>r.fastDelta!==null);
 return {rows,duels:Object.fromEntries(["finish","qualifying","grid","sprint"].map(k=>[k,X.duel(rows,k)])),racePoints:sumPair("racePoints"),sprintPoints:sumPair("sprintPoints"),
   qualifying:{count:qual.length,median:median(qual.map(r=>r.qualDelta.delta))},fastest:{count:fast.length,median:median(fast.map(r=>r.fastDelta))}};
}
function career(id,kind){
 return A.careerHistory(id,kind).map(([year,rank,starts,wins,podiums,points])=>({year:Number(year),rank:pos(rank),starts:number(starts),wins:number(wins),podiums:number(podiums),points:number(points),winRate:number(starts)>0&&number(wins)!=null?number(wins)/number(starts)*100:null})).sort((a,b)=>a.year-b.year);
}
function teamCircuit(team,circuit,layout=null){
 const c=A.circuitHistory(circuit);if(!c)return null;
 const available=new Map(c.events.filter(e=>!layout||e.layout===layout).map(e=>[e.year+":"+e.round,e]));
 const rows=(teamIndex[team]||[]).flatMap(([year,round,finish,classified,listed,grid])=>{
   const e=available.get(year+":"+round);return e?[{...e,finish,classified,listed,grid}]:[];
 }).sort((a,b)=>b.year-a.year||b.round-a.round);
 return {rows,eligible:available.size,events:rows.length,wins:rows.filter(r=>r.finish===1).length,podiums:rows.filter(r=>r.finish!=null&&r.finish<=3).length,best:min(rows.map(r=>r.finish)),grid:min(rows.map(r=>r.grid)),layouts:uniq(rows.map(r=>r.layout))};
}
function teamCircuits(team){const ids=new Set((teamIndex[team]||[]).map(([y,r])=>A.data.events[y]?.[r]?.circuit).filter(Boolean));return [...ids].map(id=>A.circuitHistory(id)).filter(Boolean).sort((a,b)=>a.name.localeCompare(b.name))}
const api={number,pos,median,raceFacts,commonDrivers,standingsMap,championship,pairedQual,teamDuel,career,teamCircuit,teamCircuits};
root.RCIntel=api;
})(window);
