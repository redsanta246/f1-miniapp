/* Race Control 3.8 — historical analytics studio. All facts are from F1DB. */
(function(root){
"use strict";
const A=root.RaceArchive,X=root.RCAnalysis,C=root.RCIntel;if(!A||!X||!C)return;
const E=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const years=Object.keys(A.data.events).map(Number).sort((a,b)=>b-a);
const latest=years[0],colors=[1,2,3,4,5].map(n=>"var(--plot-"+n+")");
const name=(id,kind="drivers")=>A.profile(id,kind)?.name||id||"—";
const num=v=>v==null?"—":String(Math.round(v*1000)/1000);
const rank=v=>v==null?"—":"P"+v;
const signed=v=>v==null?"—":(v>0?"+":"")+num(v);
const secs=v=>v==null?"—":(v>0?"+":v<0?"−":"")+(Math.abs(v)/1000).toFixed(3)+" s";
const yearOptions=()=>years.map(y=>[String(y),String(y)]);
const roundOptions=y=>A.schedule(y).map(r=>[r.round,"R"+r.round+" · "+r.raceName]);
const entityOptions=(kind,ids)=>ids.map(id=>[id,name(id,kind)]).sort((a,b)=>a[1].localeCompare(b[1]));
const state={mode:"race",yearA:latest,roundA:roundOptions(latest).at(-1)?.[0],yearB:latest,roundB:roundOptions(latest).at(-2)?.[0]||"1",champYear:latest,champKind:"drivers",champIds:[],champMetric:"points",champRound:null,champPicksOpen:false,matesYear:latest,matesTeam:"mclaren",matesPair:"",careerKind:"drivers",careerId:"lewis-hamilton",careerQuery:"",careerMetric:"wins",careerYear:null,trackTeam:"ferrari",trackCircuit:"monza",trackLayout:"",trackLimit:15};
const options=(list,value)=>list.map(([id,label])=>'<option value="'+E(id)+'"'+(String(id)===String(value)?" selected":"")+'>'+E(label)+'</option>').join("");
const select=(field,label,list,value)=>'<label class="intel-field"><span>'+E(label)+'</span><select class="settings-select" data-intel-control="'+field+'" aria-label="'+E(label)+'">'+options(list,value)+'</select></label>';
const button=(action,label,value="",extra="")=>'<button class="watch-btn '+extra+'" type="button" data-intel-action="'+action+'" data-value="'+E(value)+'">'+E(label)+'</button>';
const sub=(title,body,meta="")=>'<section class="card intel-section"><div class="section-head"><h3 class="section-title">'+E(title)+'</h3>'+(meta?'<span class="section-meta">'+E(meta)+'</span>':"")+'</div>'+body+'</section>';
const note=t=>'<p class="watch-note">'+E(t)+'</p>';
const stat=(label,v,accent="")=>'<div class="intel-stat"><small>'+E(label)+'</small><strong'+(accent?' class="'+accent+'"':"")+'>'+E(v??"—")+'</strong></div>';
const grid=items=>'<div class="intel-stats">'+items.join("")+'</div>';
const raceLink=(y,r,label)=>'<button type="button" class="profile-link" data-archive-open-year="'+E(y)+'" data-archive-open-round="'+E(r)+'">'+E(label||"R"+r)+'</button>';
const profileLink=(kind,id,y,label)=>'<button type="button" class="profile-link" data-profile="'+E(id)+'" data-profile-kind="'+E(kind)+'" data-profile-year="'+E(y)+'">'+E(label||name(id,kind))+'</button>';
function chart(series,xValues,{metric="points",cursor=null,caption=""}={}){
 const valid=series.flatMap(s=>s.values).filter(Number.isFinite);if(!valid.length)return note("Нет подтверждённых значений для графика.");
 const W=340,H=194,x0=44,x1=327,y0=12,y1=157,reverse=metric==="rank",start=Math.min(...xValues),end=Math.max(...xValues);
 let min=reverse?1:Math.min(0,...valid),max=reverse?Math.max(2,...valid):Math.max(1,...valid);
 if(metric==="winRate"){min=0;max=100}
 else if(!reverse&&min===0){
   // Round the scale, never the recorded observations.
   const unit=10**Math.floor(Math.log10(max/4));
   max=4*unit*[1,1.25,1.5,2,2.5,3,4,5,6,8,10].find(step=>4*unit*step>=max);
 }
 const x=v=>x0+(v-start)/Math.max(1,end-start)*(x1-x0),y=v=>reverse?y0+(v-min)/Math.max(1,max-min)*(y1-y0):y1-(v-min)/Math.max(1,max-min)*(y1-y0);
 const ticks=[...new Set(Array.from({length:5},(_,i)=>reverse?Math.round(min+(max-min)*i/4):Math.round((min+(max-min)*i/4)*10)/10))];
 let body=ticks.map(v=>'<line x1="'+x0+'" y1="'+y(v)+'" x2="'+x1+'" y2="'+y(v)+'" class="intel-grid"/><text x="'+(x0-5)+'" y="'+(y(v)+3)+'" text-anchor="end">'+E(num(v))+'</text>').join("");
 const labels=[...new Set([start,Math.round(start+(end-start)/2),end])];body+=labels.map(v=>'<text x="'+x(v)+'" y="179" text-anchor="middle">'+v+'</text>').join("");
 if(cursor!=null)body+='<line x1="'+x(cursor)+'" x2="'+x(cursor)+'" y1="'+y0+'" y2="'+y1+'" class="intel-cursor"/>';
 // Distinct line patterns and marker shapes keep series identifiable in monochrome.
 const patterns=["none","7 4","2 4","9 3 2 3","11 5"];
 function marker(i,cx,cy,r){
   const shape=['<circle r="'+r+'"/>','<rect x="-1" y="-1" width="2" height="2"/>',
     '<path d="M0 -1.3 1.3 0 0 1.3 -1.3 0Z"/>','<path d="M0 -1.3 1.2 1H-1.2Z"/>',
     '<path d="M-1.2 0H1.2M0 -1.2V1.2" stroke="'+colors[i]+'" stroke-width=".85"/>'][i];
   return '<g transform="translate('+cx+' '+cy+') scale('+(i?r:1)+')" fill="'+colors[i]+'">'+shape+'</g>';
 }
 series.forEach((s,i)=>{
   let last=null;
   const path=s.values.map((v,j)=>{
     if(!Number.isFinite(v)){last=null;return ""}
     const xx=xValues[j],cmd=last!==null&&xx===last+1?"L":"M";last=xx;
     return cmd+x(xx).toFixed(1)+" "+y(v).toFixed(1);
   }).join(" ");
   body+='<path d="'+path+'" stroke="'+colors[i]+'" stroke-dasharray="'+patterns[i]+'" fill="none" stroke-width="2" stroke-linejoin="round"/>';
   s.values.forEach((v,j)=>{
     if(Number.isFinite(v))body+=marker(i,x(xValues[j]).toFixed(1),y(v).toFixed(1),xValues[j]===cursor?3.8:2);
   });
 });
 const axis=start>=1950?"Сезон":"Этап";
 const selected=xValues.indexOf(cursor);
 const legend=series.map((s,i)=>'<span><svg aria-hidden="true" width="26" height="14" viewBox="0 0 26 14"><path d="M1 7H25" stroke="'+colors[i]+'" stroke-width="2" stroke-dasharray="'+patterns[i]+'"/>'+marker(i,13,7,3)+'</svg>'+E(s.label)+(selected<0?'':'<b>'+num(s.values[selected])+'</b>')+'</span>').join("");
 const rows=xValues.map((v,j)=>'<tr'+(cursor===v?' aria-current="true"':'')+'><th scope="row">'+v+'</th>'+series.map(s=>'<td>'+num(s.values[j])+'</td>').join("")+'</tr>').join("");
 return '<div class="plot-context"><span>F1DB</span><strong><span>'+axis+'</span> '+E(cursor)+'</strong></div><div class="intel-legend">'+legend+'</div><svg class="intel-chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+E(caption)+'">'+body+'</svg>'+
   '<details class="plot-data"><summary>Значения на графике</summary><div tabindex="0"><table><caption>F1DB · <span>'+E(caption)+'</span></caption><thead><tr><th scope="col">'+axis+'</th>'+
   series.map(s=>'<th scope="col">'+E(s.label)+'</th>').join("")+'</tr></thead><tbody>'+rows+'</tbody></table></div></details>';
}
function setTarget(mode,params={}){
 if(mode==="race"){state.mode="race";if(A.race(params.year,params.round)){state.yearA=Number(params.year);state.roundA=String(params.round);if(state.yearB===state.yearA&&state.roundB===state.roundA){const other=roundOptions(state.yearA).find(x=>x[0]!==state.roundA);if(other)state.roundB=other[0];else {state.yearB=years.find(y=>y!==state.yearA)||latest;state.roundB=roundOptions(state.yearB)[0]?.[0]}}}}
 else if(mode==="career"&&["drivers","teams"].includes(params.kind)&&A.profile(params.id,params.kind)){state.mode="career";state.careerKind=params.kind;state.careerId=params.id;state.careerQuery="";state.careerYear=null}
 else if(mode==="track"&&A.profile(params.id,"teams")){state.mode="track";state.trackTeam=params.id;state.trackCircuit=params.circuit||"";state.trackLayout="";state.trackLimit=15}
 else if(mode==="champ"){state.mode="champ";if(years.includes(Number(params.year)))state.champYear=Number(params.year);state.champKind=params.kind==="teams"?"teams":"drivers";state.champIds=[];state.champRound=null}
 else if(mode==="mates"){state.mode="mates";if(years.includes(Number(params.year)))state.matesYear=Number(params.year);state.matesTeam=params.id||"";state.matesPair=""}
}
function mount(el,ctx){
 let dead=false,seq=0;
 const active=()=>!dead&&el.isConnected&&ctx.active();
 const tabs=()=>'<div class="intel-tabs" role="group" aria-label="Центр аналитики">'+[["race","Две гонки"],["champ","Чемпионат"],["mates","Дуэль напарников"],["career","Карьера"],["track","Команда на трассе"]].map(([k,l])=>'<button type="button" class="filter-btn'+(state.mode===k?" active":"")+'" data-intel-mode="'+k+'" aria-pressed="'+(state.mode===k)+'">'+E(l)+'</button>').join("")+'</div>';
 function hidden(key,title){return ctx.hidden(key)?ctx.spoiler(key,title):""}
 function set(html){if(active())el.innerHTML=tabs()+html}
 function output(id,body){const node=el.querySelector("#"+id);if(active()&&node)node.innerHTML=body}
 const waiting=()=>'<div class="state-card"><div class="spinner"></div><p>Загрузка архивных данных…</p></div>';
 const retry=()=>'<div class="card">'+note("Архив не удалось загрузить. Сохранённые сезоны доступны без интернета.")+button("retry","Повторить")+'</div>';
 function racePick(field,year,round){return '<div class="intel-race-pick"><strong class="intel-side '+(field==="A"?"intel-a":"intel-b")+'">'+field+'</strong>'+select("year"+field,"Сезон",yearOptions(),year)+select("round"+field,"Гран-при",roundOptions(year),round)+'</div>'}
 function raceCompare(a,b){
   const names=ids=>ids.length?ids.map(id=>name(id)).join(" / "):"—";
   const fastest=r=>r.fastest?r.fastest.time+" · "+name(r.fastest.driver):"—";
   const rows=[["Победитель",names(a.winners),names(b.winners)],["Конструктор победителя",a.winnerTeams.map(id=>name(id,"teams")).join(" / ")||"—",b.winnerTeams.map(id=>name(id,"teams")).join(" / ")||"—"],["Первое место на старте",names(a.firstGrid),names(b.firstGrid)],["Длина конфигурации",a.length==null?"—":num(a.length)+" км",b.length==null?"—":num(b.length)+" км"],["Макс. кругов",a.maxLaps,b.maxLaps],["Участников в результатах",a.listed,b.listed],["Числовых классификаций",a.classified,b.classified],["Записанные пит-стопы",a.stops,b.stops],["Лучший записанный круг",fastest(a),fastest(b)]];
   const common=C.commonDrivers(a,b);
   return sub("Сравнение Гран-при",'<div class="intel-match-header"><div class="intel-a">'+E(a.race.season)+' · '+raceLink(a.race.season,a.race.round,a.race.raceName)+'</div><div class="intel-b">'+E(b.race.season)+' · '+raceLink(b.race.season,b.race.round,b.race.raceName)+'</div></div><div class="intel-compare">'+rows.map(([l,x,y])=>'<div class="intel-compare-row"><span>'+E(l)+'</span><div><strong>'+E(x??"—")+'</strong><strong>'+E(y??"—")+'</strong></div></div>').join("")+'</div>'+note("Сравниваются опубликованные данные. Форматы, дистанции и конфигурации могут отличаться; более быстрый круг не означает более быстрый болид."))+
   sub("Подиумы",'<div class="intel-compare">'+a.podium.map((p,i)=>'<div class="intel-compare-row"><span>P'+p.position+'</span><div><strong>'+E(names(p.drivers))+'</strong><strong>'+E(names(b.podium[i].drivers))+'</strong></div></div>').join("")+'</div>')+
   sub("Общие пилоты",common.length?'<div class="intel-simple-table"><div class="intel-line intel-head"><span>Пилот</span><span>Финиш A</span><span>Финиш B</span></div>'+common.map(r=>'<div class="intel-line"><strong>'+E(name(r.id))+'</strong><span>'+rank(r.a.finish)+'</span><span>'+rank(r.b.finish)+'</span></div>').join("")+'</div>'+note("Если у пилота несколько записей, показана лучшая числовая позиция. Неклассифицированные результаты не получают выдуманное место."):note("В этих гонках нет общих записанных пилотов."),String(common.length));
 }
 async function raceView(token){
   const aYear=state.yearA,bYear=state.yearB,aRound=state.roundA,bRound=state.roundB;
   const lock=hidden("intel:race:"+aYear+":"+aRound+":"+bYear+":"+bRound,"Сравнение гонок скрыто");
   set(sub("Две гонки",'<div class="intel-race-picks">'+racePick("A",aYear,aRound)+racePick("B",bYear,bRound)+'</div>'+button("swap","Поменять A ↔ B"))+(lock||'<div id="intel-result">'+waiting()+'</div>'));
   if(lock)return;
   try{const [s,t]=await Promise.all([A.season(aYear),A.season(bYear)]);if(!active()||token!==seq)return;
     const a=C.raceFacts(s,aYear,aRound),b=C.raceFacts(t,bYear,bRound);output("intel-result",a&&b?raceCompare(a,b):sub("Сравнение Гран-при",note("Нет подтверждённых результатов.")));
   }catch{if(active()&&token===seq)output("intel-result",retry())}
 }
 async function champView(token){
   const focused=document.activeElement;
   const attr=el.contains(focused)&&["data-intel-control","data-intel-pick","data-intel-mode"].find(a=>focused.hasAttribute(a));
   const restore=()=>{
     if(attr&&document.activeElement===document.body&&active()&&token===seq){
       const field=[...el.querySelectorAll("["+attr+"]")].find(n=>n.getAttribute(attr)===focused.getAttribute(attr));
       field?.focus({preventScroll:true});
     }
   };
   const year=state.champYear,kind=state.champKind;const lock=hidden("intel:champ:"+year+":"+kind,"Динамика чемпионата скрыта");
   set(sub("Борьба за чемпионство",'<div class="intel-two">'+select("champYear","Сезон",yearOptions(),year)+select("champKind","Зачёт",[["drivers","Пилоты"],["teams","Конструкторы"]],kind)+'</div>')+(lock||'<div id="intel-result">'+waiting()+'</div>'));
   restore();
   if(lock)return;
   try{const s=await A.season(year);if(!active()||token!==seq)return;const base=C.championship(s,year,kind);
     if(!base.order.length){output("intel-result",sub("Зачёт",note(kind==="teams"&&year<1958?"До 1958 года зачёта конструкторов не было.":"Нет официальных зачётных записей.")));return}
     state.champIds=state.champIds.filter(id=>base.order.includes(id)).slice(0,5);if(!state.champIds.length)state.champIds=base.order.slice(0,4);
     const model=C.championship(s,year,kind,state.champIds),rows=model.rows,rounds=rows.map(r=>r.round);if(!rounds.includes(Number(state.champRound)))state.champRound=model.latest;
     const current=rows.find(r=>r.round===Number(state.champRound)),metric=state.champMetric,labels={points:"Очки",rank:"Место в зачёте",gap:"Отставание по очкам"};
     const series=state.champIds.map((id,i)=>({label:name(id,kind),values:rows.map(r=>r.values[i]?.[metric]??null)}));
     const checks='<details class="intel-picks"'+(state.champPicksOpen?" open":"")+'><summary>Участники ('+state.champIds.length+'/5)</summary><div class="intel-pick-list">'+entityOptions(kind,base.order).map(([id,l])=>'<label><input type="checkbox" data-intel-pick="'+E(id)+'" '+(state.champIds.includes(id)?"checked":"")+' '+(!state.champIds.includes(id)&&state.champIds.length>=5?"disabled":"")+'> <span>'+E(l)+'</span></label>').join("")+'</div></details>';
     output("intel-result",sub("График чемпионата",checks+select("champMetric","Показатель",Object.entries(labels),metric)+chart(series,rounds,{metric,cursor:current?.round,caption:labels[metric]})+select("champRound","Этап",rows.map(r=>[r.round,"R"+r.round+" · "+r.race.raceName]),state.champRound)+
       (current?.leader?'<div class="intel-leader"><span>Лидер после этапа</span><strong>'+E(name(current.leader.id,kind))+'</strong><b>'+num(current.leader.points)+' очк.</b></div>':note("Нет официального зачёта после этого этапа."))+
       '<div class="intel-simple-table"><div class="intel-line intel-four intel-head"><span>Участник</span><span>Место</span><span>Очки</span><span>Δ</span></div>'+state.champIds.map((id,i)=>{const v=current?.values[i];return '<div class="intel-line intel-four"><strong style="border-left:3px solid '+colors[i]+';padding-left:6px">'+E(name(id,kind))+'</strong><span>'+rank(v?.rank)+'</span><span>'+num(v?.points)+'</span><span>'+signed(v?.gap)+'</span></div>'}).join("")+'</div>'+
       (current?raceLink(year,current.round,"Открыть выбранный этап ↗"):"")+note("Только официальные значения F1DB после этапа, с действовавшими тогда правилами зачёта. Пропуски остаются пропусками. Для дублирующихся записей конструктора берётся лучшая позиция без сложения очков."),String(year)));
     restore();
   }catch{if(active()&&token===seq)output("intel-result",retry())}
 }
 const duelLabels={finish:"Гонка",qualifying:"Квалификация",grid:"Стартовая решётка",sprint:"Спринт"};
 function duelLine(key,d){const n=d.eligible;return '<div class="intel-duel"><div class="intel-duel-title"><strong>'+E(duelLabels[key])+'</strong><small>'+n+' · парных этапов</small></div><div class="intel-duel-score"><b class="intel-a">'+d.left+'</b><span>'+d.ties+' · равных</span><b class="intel-b">'+d.right+'</b></div><div class="intel-duel-bar">'+(n?'<i style="width:'+d.left/n*100+'%;background:'+colors[0]+'"></i><i style="width:'+d.ties/n*100+'%;background:#777"></i><i style="width:'+d.right/n*100+'%;background:'+colors[1]+'"></i>':"")+'</div></div>'}
 async function matesView(token){
   const year=state.matesYear;const lock=hidden("intel:mates:"+year,"Результаты напарников скрыты");
   set(sub("Дуэль напарников",select("matesYear","Сезон",yearOptions(),year))+(lock||'<div id="intel-result">'+waiting()+'</div>'));
   if(lock)return;
   try{const s=await A.season(year);if(!active()||token!==seq)return;const groups=X.teammateGroups(s,year);
     if(!groups.length){output("intel-result",sub("Напарники",note("Нет подтверждённых пар напарников.")));return}
     const g=groups.find(v=>v.team===state.matesTeam)||groups[0];state.matesTeam=g.team;
     const pair=g.pairs.find(p=>p.join("|")===state.matesPair)||g.pairs[0];state.matesPair=pair.join("|");
     const d=C.teamDuel(s,year,g.team,pair);
     const control=select("matesTeam","Конструктор",groups.map(t=>[t.team,name(t.team,"teams")]),g.team)+select("matesPair","Пара напарников",g.pairs.map(p=>[p.join("|"),p.map(id=>name(id)).join(" / ")]),state.matesPair);
     const legend='<div class="intel-match-header"><div class="intel-a">'+profileLink("drivers",pair[0],year)+'</div><div class="intel-b">'+profileLink("drivers",pair[1],year)+'</div></div>';
     output("intel-result",sub("Напарники",control+legend+Object.entries(d.duels).map(([k,v])=>duelLine(k,v)).join("")+note("Только общие сессии за выбранного конструктора и две числовые позиции. Сходы без классификации не считаются последним местом."))+
       sub("Разница темпа",grid([stat("Квалификация A − B",secs(d.qualifying.median)),stat("Парных квалификаций",d.qualifying.count),stat("Быстрые круги A − B",secs(d.fastest.median)),stat("Парных гонок со временем",d.fastest.count)])+note("Медиана разницы сравнимой фазы квалификации (Q3, Q2, Q1 либо общий формат) и лучших опубликованных кругов гонки. Отрицательная разница — A быстрее."))+
       sub("Очки по общим этапам",'<div class="intel-compare"><div class="intel-compare-row"><span>Гонки · '+d.racePoints.count+'</span><div><strong>'+num(d.racePoints.values[0])+'</strong><strong>'+num(d.racePoints.values[1])+'</strong></div></div><div class="intel-compare-row"><span>Спринты · '+d.sprintPoints.count+'</span><div><strong>'+num(d.sprintPoints.values[0])+'</strong><strong>'+num(d.sprintPoints.values[1])+'</strong></div></div></div>'+note("Очки из классификаций общих сессий без неоднозначных записей; не официальный чемпионский зачёт."))+
       sub("По этапам",'<div class="intel-simple-table"><div class="intel-line intel-four intel-head"><span>Этап</span><span>Гонка A/B</span><span>Квал. A/B</span><span>Δ квалиф.</span></div>'+d.rows.map(r=>'<div class="intel-line intel-four">'+raceLink(year,r.round,"R"+r.round)+'<span>'+r.finish.map(rank).join(" / ")+'</span><span>'+r.qualifying.map(rank).join(" / ")+'</span><span>'+secs(r.qualDelta?.delta)+'</span></div>').join("")+'</div>'));
   }catch{if(active()&&token===seq)output("intel-result",retry())}
 }
 function careerOptions(){
   const ids=A.entityCatalog(state.careerKind,state.careerQuery).slice(0,80);if(!ids.includes(state.careerId)&&A.profile(state.careerId,state.careerKind))ids.unshift(state.careerId);
   return entityOptions(state.careerKind,ids);
 }
 function careerView(){
   const kind=state.careerKind;if(!A.profile(state.careerId,kind))state.careerId=kind==="drivers"?"lewis-hamilton":"ferrari";
   const id=state.careerId,lock=hidden("intel:career:"+kind+":"+id,"Графики карьеры скрыты");
   const metrics={rank:"Место в зачёте",starts:"Старты",wins:"Победы",podiums:"Подиумы",points:"Очки",winRate:"Доля побед, %"};
   if(kind==="teams")delete metrics.winRate;if(!(state.careerMetric in metrics))state.careerMetric="wins";
   const controls=select("careerKind","Категория",[["drivers","Пилоты"],["teams","Конструкторы"]],kind)+'<label class="intel-field"><span>Поиск участника</span><input type="search" class="watch-input" data-intel-search placeholder="Имя / команда" value="'+E(state.careerQuery)+'"></label>'+select("careerId","Участник",careerOptions(),id);
   if(lock){set(sub("Карьера",controls)+lock);return}
   const rows=C.career(id,kind),metric=state.careerMetric,ys=rows.map(r=>r.year);if(!ys.includes(Number(state.careerYear)))state.careerYear=ys.at(-1);
   const current=rows.find(r=>r.year===Number(state.careerYear));
   set(sub("Карьера",controls+select("careerMetric","Показатель",Object.entries(metrics),metric))+
     sub(name(id,kind),rows.length?chart([{label:metrics[metric],values:rows.map(r=>r[metric])}],ys,{metric,cursor:Number(state.careerYear),caption:metrics[metric]})+select("careerYear","Сезон",rows.slice().reverse().map(r=>[r.year,String(r.year)]),state.careerYear)+grid([stat("Место",rank(current?.rank)),stat("Стартов",num(current?.starts)),stat("Побед",num(current?.wins)),stat("Подиумов",num(current?.podiums)),stat("Очки",num(current?.points)),...(kind==="drivers"?[stat("Доля побед",current?.winRate==null?"—":num(current.winRate)+"%")]:[])])+profileLink(kind,id,state.careerYear,"Открыть профиль сезона ↗")+note("Очки разных эпох напрямую не сопоставимы. Годы без данных не соединяются на графике. Доля побед — отношение побед к стартам из F1DB."):note("Нет архивной истории участника."),ys.length?ys[0]+"–"+ys.at(-1):""));
 }
 function trackView(){
   if(!A.profile(state.trackTeam,"teams"))state.trackTeam="ferrari";
   const circuits=C.teamCircuits(state.trackTeam);if(!circuits.some(c=>c.id===state.trackCircuit))state.trackCircuit=circuits[0]?.id||"";
   const c=circuits.find(c=>c.id===state.trackCircuit),team=state.trackTeam;if(!c){set(sub("Команда на трассе",note("Нет записей выступлений.")));return}
   const layoutChoices=[["","Весь автодром"],...c.layouts.map(l=>[l.id,l.years[0]+"–"+l.years.at(-1)+" · "+l.id])];
   if(!layoutChoices.some(o=>o[0]===state.trackLayout))state.trackLayout="";
   const lock=hidden("intel:track:"+team+":"+c.id+":"+state.trackLayout,"История выступлений скрыта");
   const header=sub("Команда на трассе",select("trackTeam","Конструктор",entityOptions("teams",Object.keys(root.RC_INTEL_TEAMS||{})),team)+select("trackCircuit","Автодром",circuits.map(x=>[x.id,x.name]),c.id)+select("trackLayout","Конфигурация",layoutChoices,state.trackLayout));
   if(lock){set(header+lock);return}
   const d=C.teamCircuit(team,c.id,state.trackLayout||null);
   const rows=d.rows.slice(0,state.trackLimit);
   set(header+sub(name(team,"teams")+" · "+c.name,grid([stat("Гран-при с записями",d.events),stat("Победных Гран-при",d.wins),stat("Гран-при с подиумом",d.podiums),stat("Лучший финиш",rank(d.best)),stat("Лучший старт",rank(d.grid)),stat("Конфигураций",d.layouts.length)])+note("Подсчёт по этапам, а не отдельным машинам. Запись в классификации не обязательно означает старт. Результаты не смешиваются между историческими конструкторами.")+
     '<div class="intel-simple-table"><div class="intel-line intel-four intel-head"><span>Гран-при</span><span>Старт</span><span>Финиш</span><span>Пилоты*</span></div>'+rows.map(r=>'<div class="intel-line intel-four">'+raceLink(r.year,r.round,r.year+" · R"+r.round)+'<span>'+rank(r.grid)+'</span><span>'+rank(r.finish)+'</span><span>'+r.classified+'/'+r.listed+'</span></div>').join("")+'</div>'+note("* Числовые классификации / пилоты с записями.")+(d.rows.length>rows.length?button("more","Показать ещё ("+Math.min(20,d.rows.length-rows.length)+")"):""),"F1DB"));
 }
 function render(){if(!active())return;const token=++seq;if(state.mode==="race")raceView(token);else if(state.mode==="champ")champView(token);else if(state.mode==="mates")matesView(token);else if(state.mode==="career")careerView();else trackView()}
 function change(e){
   const t=e.target;if(!active())return;
   if(t.matches("[data-intel-pick]")){
     state.champPicksOpen=true;const id=t.dataset.intelPick;if(t.checked&&state.champIds.length<5)state.champIds.push(id);else if(!t.checked&&state.champIds.length>1)state.champIds=state.champIds.filter(x=>x!==id);else {t.checked=!t.checked;return}render();return;
   }
   const k=t.dataset.intelControl;if(!k||!Object.hasOwn(state,k))return;state[k]=["yearA","yearB","champYear","matesYear","careerYear","champRound"].includes(k)?Number(t.value):t.value;
   if(k==="yearA"||k==="yearB")state[k==="yearA"?"roundA":"roundB"]=roundOptions(state[k]).at(-1)?.[0];
   if(k==="champYear"||k==="champKind"){state.champIds=[];state.champRound=null;state.champPicksOpen=false}
   if(k==="matesYear"||k==="matesTeam")state.matesPair="";
   if(k==="careerKind"){state.careerId=state.careerKind==="drivers"?"lewis-hamilton":"ferrari";state.careerQuery="";state.careerYear=null}
   if(k==="careerId")state.careerYear=null;
   if(k==="trackTeam"){state.trackCircuit="";state.trackLayout="";state.trackLimit=15}
   if(k==="trackCircuit"){state.trackLayout="";state.trackLimit=15}
   if(k==="trackLayout")state.trackLimit=15;render();
 }
 function input(e){if(e.target.matches("[data-intel-search]")){state.careerQuery=e.target.value;const picker=el.querySelector('[data-intel-control="careerId"]');if(picker)picker.innerHTML=options(careerOptions(),state.careerId)}}
 function click(e){const b=e.target.closest("[data-intel-mode],[data-intel-action]");if(!b||!active())return;if(b.dataset.intelMode){state.mode=b.dataset.intelMode;render();return}
   if(b.dataset.intelAction==="swap"){[state.yearA,state.yearB]=[state.yearB,state.yearA];[state.roundA,state.roundB]=[state.roundB,state.roundA]}
   if(b.dataset.intelAction==="more")state.trackLimit+=20;render();
 }
 function toggle(e){if(e.target.matches?.(".intel-picks"))state.champPicksOpen=e.target.open}
 el.addEventListener("toggle",toggle,true);el.addEventListener("click",click);el.addEventListener("change",change);el.addEventListener("input",input);render();
 return ()=>{dead=true;seq++;el.removeEventListener("toggle",toggle,true);el.removeEventListener("click",click);el.removeEventListener("change",change);el.removeEventListener("input",input)};
}
root.RCIntelUI={mount,setTarget};
})(window);
