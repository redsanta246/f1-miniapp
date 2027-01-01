/* Race Control 3.5 analytics. All sporting inputs are the CC BY 4.0 F1DB snapshot.
 * Compare classifications, never infer a position for an unclassified result. */
(function(global){
  "use strict";
  const A=global.RaceArchive,index=global.RC_ANALYTICS||{};
  const position=v=>/^\d+$/.test(String(v??""))&&Number(v)>0?Number(v):null;
  const number=v=>v!==null&&v!==undefined&&v!==""&&Number.isFinite(Number(v))?Number(v):null;
  const minimum=values=>{const nums=values.filter(v=>v!=null);return nums.length?Math.min(...nums):null};
  const roundsOf=(s,year)=>Object.keys(s?.rounds||{}).map(Number).filter(n=>A.race(year,n)).sort((a,b)=>a-b);
  function compare(s,year,kind,ids,team=null){
    const field=kind==="teams"?"constructorId":"driverId",standings=kind==="teams"?"cs":"ds";
    return roundsOf(s,year).map(round=>{
      const raw=s.rounds[round];
      const decode=k=>(raw[k]||[]).map(r=>A.decode(k,r));
      const race=decode("race"),qual=decode("qualifying"),grid=decode("grid");
      const metric=(rows,id)=>minimum(rows.filter(r=>r[field]===id&&(!team||r.constructorId===team)).map(r=>position(r.positionText)));
      const standingsRow=id=>(raw[standings]||[]).find(r=>r[1]===id);
      return {round,race:A.race(year,round),
        points:ids.map(id=>number(standingsRow(id)?.[2])),
        standing:ids.map(id=>position(standingsRow(id)?.[0])),
        finish:ids.map(id=>metric(race,id)),qualifying:ids.map(id=>metric(qual,id)),grid:ids.map(id=>metric(grid,id))};
    });
  }
  function duel(rows,key){
    let left=0,right=0,ties=0,eligible=0,sumL=0,sumR=0;
    for(const r of rows){const [a,b]=r[key]||[];if(a==null||b==null)continue;
      eligible++;sumL+=a;sumR+=b;if(a<b)left++;else if(a>b)right++;else ties++;
    }
    return {left,right,ties,eligible,average:eligible?[sumL/eligible,sumR/eligible]:[null,null]};
  }
  // A pair is offered only if two drivers appear for the same constructor at
  // the same round/session; comparison then filters each session to that constructor.
  function teammateGroups(s,year){
    const groups=new Map();
    for(const round of roundsOf(s,year)){
      const raw=s.rounds[round];
      for(const kind of ["race","qualifying","grid"]){
        const teams=new Map();
        for(const row of raw[kind]||[]){const r=A.decode(kind,row);if(!r.driverId||!r.constructorId)continue;
          if(!teams.has(r.constructorId))teams.set(r.constructorId,new Set());
          teams.get(r.constructorId).add(r.driverId);
        }
        for(const [team,set] of teams){
          if(set.size<2)continue;
          if(!groups.has(team))groups.set(team,new Map());
          const group=groups.get(team),ids=[...set].sort();
          for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){
            const key=ids[i]+"|"+ids[j];if(!group.has(key))group.set(key,ids.slice(i,i+1).concat(ids[j]));
          }
        }
      }
    }
    return [...groups].map(([team,pairs])=>({team,pairs:[...pairs.values()]})).filter(g=>A.profile(g.team,"teams")).sort((a,b)=>A.profile(a.team,"teams").name.localeCompare(A.profile(b.team,"teams").name));
  }
  function seasonValues(s,kind,id){
    const stats=s?.[kind]?.[id];if(!stats)return null;
    const row=(s[kind==="teams"?"cs":"ds"]||[]).find(r=>r[1]===id);
    const copy=stats.slice();copy[0]=row?.[0]??null;copy[4]=number(row?.[2]);return copy;
  }
  const careerMetric={starts:0,wins:1,podiums:2,poles:3,fastest:4,titles:5,points:6};
  const seasonMetric={starts:1,wins:2,podiums:3,points:4,poles:5,fastest:6};
  function rank(items){
    const ordered=items.filter(x=>x.value!=null&&x.value>0).sort((a,b)=>b.value-a.value||a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
    return ordered.map((r,i)=>({...r,rank:i&&r.value===ordered[i-1].value?ordered.slice(0,i).findIndex(x=>x.value===r.value)+1:i+1}));
  }
  function records(kind,metric,season=null){
    const slot=(season?seasonMetric:careerMetric)[metric];if(slot==null)return [];
    const entries=season?Object.entries(season[kind]||{}):Object.entries(A.data[kind]||{});
    return rank(entries.flatMap(([id,row])=>{
      const p=A.profile(id,kind);if(!p)return [];
      return [{id,name:p.name,value:number((season?seasonValues(season,kind,id):p.career)?.[slot])}];
    }));
  }
  function timeMs(value){
    const m=/^(?:(\d+):)?(\d{1,2})(?:\.(\d{1,3}))?$/.exec(String(value||""));
    if(!m||Number(m[2])>=60)return null;
    const ms=Number(m[1]||0)*60000+Number(m[2])*1000+Number((m[3]||"").padEnd(3,"0"));return ms>0?ms:null;
  }
  function circuitStats(circuit,layout=null,kind="drivers",metric="wins"){
    const c=A.circuitHistory(circuit);if(!c)return null;
    const events=c.events.filter(e=>layout==null||e.layout===layout);
    const buckets=new Map(),recent=[],laps=[];let covered=0,lapEvents=0;
    for(const e of events){
      const entry=index[e.year]?.[e.round];
      if(!entry)continue;
      const [podiums,grid,fastest]=entry,win=podiums.filter(r=>r[0]===1);
      let selected=metric==="wins"?win:metric==="podiums"?podiums:metric==="grid"?grid:fastest;
      if(selected.length)covered++;
      const ids=new Set(selected.map(r=>r[kind==="teams"?2:1]).filter(Boolean));
      for(const id of ids){const p=A.profile(id,kind);if(!p)continue;const item=buckets.get(id)||{id,name:p.name,value:0,year:e.year};item.value++;item.year=Math.max(item.year,e.year);buckets.set(id,item)}
      if(win.length)recent.push({...e,winners:[...new Set(win.map(r=>r[1]))]});
      const valid=fastest.filter(r=>timeMs(r[3])!=null);
      if(valid.length)lapEvents++;
      for(const r of valid)laps.push({...e,driver:r[1],team:r[2],time:r[3],ms:timeMs(r[3])});
    }
    laps.sort((a,b)=>a.ms-b.ms||b.year-a.year||b.round-a.round);
    return {events:events.length,covered,leaders:rank([...buckets.values()]),recent:recent.sort((a,b)=>b.year-a.year||b.round-a.round),lapEvents,fastest:layout!=null||c.layouts.length===1?laps[0]||null:null};
  }
  global.RCAnalysis={position,compare,duel,teammateGroups,seasonValues,records,timeMs,circuitStats};
})(window);
