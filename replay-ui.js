/* Race Control — lazy historical race analysis, mobile-first. */
(function(root){
"use strict";
const C=root.RCReplay, PREFIX="racecontrol_replay_v1_", CACHE_LIMIT=6;
const cache=new Map(), esc=s=>String(s??"").replace(/[&<>"']/g,x=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[x]));
const colors=["#e62d43","#32c9e6"], DAY=86400000;
const key=r=>PREFIX+r.season+"_"+r.round+"_"+r.date;
let lastRequest=0,blockedUntil=0;
function read(r){try{const data=cache.get(key(r))||JSON.parse(localStorage.getItem(key(r))||"null");return data?.version===1&&Array.isArray(data.rows)&&Array.isArray(data.results)&&Array.isArray(data.pits)&&Number.isFinite(data.time)?data:null}catch{return null}}
function save(r,data){const k=key(r);cache.set(k,data);while(cache.size>CACHE_LIMIT)cache.delete(cache.keys().next().value);try{localStorage.setItem(k,JSON.stringify(data));const keys=Object.keys(localStorage).filter(k=>k.startsWith(PREFIX));keys.sort((a,b)=>(JSON.parse(localStorage.getItem(b))?.time||0)-(JSON.parse(localStorage.getItem(a))?.time||0)).slice(CACHE_LIMIT).forEach(k=>localStorage.removeItem(k))}catch{}}
function clear(){cache.clear();try{Object.keys(localStorage).filter(k=>k.startsWith(PREFIX)).forEach(k=>localStorage.removeItem(k))}catch{}}
function delay(ms,signal){return new Promise((resolve,reject)=>{if(signal.aborted){reject(new DOMException("Aborted","AbortError"));return}const done=()=>{signal.removeEventListener("abort",stop);resolve()},stop=()=>{clearTimeout(t);reject(new DOMException("Aborted","AbortError"))},t=setTimeout(done,ms);signal.addEventListener("abort",stop,{once:true})})}
async function request(r,field,offset,signal){
 if(Date.now()<blockedUntil)throw Error("rate_limit");
 await delay(Math.max(0,420-(Date.now()-lastRequest)),signal);
 const controller=new AbortController(),abort=()=>controller.abort(),t=setTimeout(abort,12000);
 signal.addEventListener("abort",abort,{once:true});if(signal.aborted)abort();
 try{
  lastRequest=Date.now();
  const url="https://api.jolpi.ca/ergast/f1/"+encodeURIComponent(r.season)+"/"+encodeURIComponent(r.round)+"/"+field+".json?limit="+C.LIMIT+"&offset="+offset;
  const res=await fetch(url,{signal:controller.signal,headers:{Accept:"application/json"},credentials:"omit"});
  if(res.status===429){const retry=res.headers.get("Retry-After"),seconds=Number(retry);blockedUntil=Date.now()+Math.max(60,Number.isFinite(seconds)?seconds:0,Date.parse(retry)>Date.now()?(Date.parse(retry)-Date.now())/1000:0)*1000;throw Error("rate_limit")}
  if(!res.ok)throw Error("network");return await res.json();
 }finally{clearTimeout(t);signal.removeEventListener("abort",abort)}
}
function chart(series,{maxLap,yMin,yMax,kind,selected,caption,marks=[]}){
 const W=330,H=192,x0=42,x1=319,y0=12,y1=159,span=Math.max(1,yMax-yMin),x=n=>x0+(Math.max(1,n)-1)/Math.max(1,maxLap-1)*(x1-x0),y=n=>kind==="position"?y0+(n-yMin)/span*(y1-y0):y1-(n-yMin)/span*(y1-y0);
 let body="";
 for(let i=0;i<=4;i++){const val=kind==="position"?Math.round(yMin+span*i/4):yMin+span*i/4;let label=kind==="position"?Math.round(val):kind==="delta"?(val/1000).toFixed(1)+"s":(val/1000).toFixed(0)+"s";body+='<line x1="'+x0+'" y1="'+y(val)+'" x2="'+x1+'" y2="'+y(val)+'" class="replay-grid"/><text x="'+(x0-5)+'" y="'+(y(val)+3)+'" text-anchor="end">'+esc(label)+'</text>'}
 for(const n of [...new Set([1,Math.max(1,Math.round(maxLap/2)),maxLap])])body+='<text x="'+x(n)+'" y="177" text-anchor="middle">'+n+'</text>';
 if(selected)body+='<line x1="'+x(selected)+'" x2="'+x(selected)+'" y1="'+y0+'" y2="'+y1+'" class="replay-cursor"/>';
 if(kind==="delta"&&yMin<=0&&yMax>=0)body+='<line x1="'+x0+'" x2="'+x1+'" y1="'+y(0)+'" y2="'+y(0)+'" class="replay-cursor"/>';
 series.forEach((s,i)=>{for(const seg of C.splitSeries(s,p=>p.value)){const col=colors[i%2];if(seg.length===1)body+='<circle cx="'+x(seg[0].lap)+'" cy="'+y(seg[0].value)+'" r="2.6" fill="'+col+'"/>';else body+='<polyline fill="none" stroke="'+col+'" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="'+seg.map(p=>x(p.lap).toFixed(1)+","+y(p.value).toFixed(1)).join(" ")+'"/>'}});
 for(const m of marks)if(m.lap<=maxLap)body+='<circle cx="'+x(m.lap)+'" cy="'+y1+'" r="3.5" fill="'+colors[m.index]+'" stroke="var(--bg-card)" stroke-width="1.2"/>';
 return '<svg class="replay-chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+esc(caption)+'">'+body+'</svg>';
}
function mount(el,race,options){
 if(!C)return ()=>{};
 const year=Number(race.season),canReplay=year>=1996,archive=options.archive;
 let alive=true,controller=null,playTimer=null,model=null,classification=[],pits=[],pitSource="",summaryLoaded=false,summaryError=false,mode="summary",message="",loading=false,progress="",cursor=0,speed=800,ids=[],selected=["",""],exclude=false,metric="time",cachedAt=null,networkResults=false,seenInView=false;
 let io=null,pitSort="finish",pitDriver="all";
 const active=()=>alive&&el.isConnected&&options.allowed();
 const label=d=>d?.name||d?.driver||"—";
 const delta=v=>v==null?"—":v===0?"0":(v>0?"+":"−")+Math.abs(v);
 const sec=v=>v==null?"—":(v>0?"+":v<0?"−":"")+(Math.abs(v)/1000).toFixed(3)+" s";
 const details=d=>esc(d?.team||"");
 function stop(){if(playTimer){clearInterval(playTimer);playTimer=null}}
 function metadata(driver){return classification.find(d=>d.driver===driver)||{driver,name:driver.replace(/_/g," ")}}
 function labelDriver(driver){return label(metadata(driver))}
 function summaryHtml(){
   if(!summaryLoaded)return '<p class="watch-note">Загружаем классификацию…</p>';
   if(!classification.length)return '<p class="watch-note">'+(summaryError?"Классификация временно недоступна.":"Классификация не опубликована.")+'</p>';
   const ranked=classification.filter(x=>x.gain!==null).sort((a,b)=>b.gain-a.gain),best=ranked.find(x=>x.gain>0);
   const fastest=classification.filter(x=>x.fastest!==null).sort((a,b)=>a.fastest-b.fastest)[0],maxLap=Math.max(0,...classification.map(d=>d.laps||0));
   const stats='<div class="replay-summary-stats"><div><small>В классификации</small><b>'+classification.length+'</b></div><div><small>Макс. кругов</small><b>'+(maxLap||"—")+'</b></div><div><small>Пит-стопы</small><b>'+(pits.length||"—")+'</b></div></div>'+(fastest?'<div class="replay-fastest"><div><small>Лучший опубликованный круг</small><strong>'+esc(fastest.name)+'</strong></div><b>'+C.format(fastest.fastest)+'</b></div>':"");
   return stats+(best?'<div class="replay-highlight"><div><small>Лучший прогресс от старта</small><strong>'+esc(best.name)+'</strong><span>'+esc(best.team)+'</span></div><b>'+delta(best.gain)+'</b></div>':"")+
   '<div class="replay-table"><div class="replay-table-head"><span>Пилот</span><span>Старт</span><span>Финиш</span><span>±</span></div>'+classification.map(d=>'<div class="replay-table-row"><div><strong>'+esc(d.name)+'</strong><small>'+details(d)+'</small></div><span>'+esc(d.grid??"—")+'</span><span>'+esc(d.finish??"—")+'</span><b class="'+(d.gain>0?"replay-gain":d.gain<0?"replay-loss":"")+'">'+esc(delta(d.gain))+'</b></div>').join("")+'</div><p class="watch-note">Разница стартовой и итоговой позиции; не число обгонов. Пит-лейн и отсутствующие позиции: —.</p>';
 }
 function stopChart(stats){
   const peak=Math.max(...stats.laps.map(row=>row.drivers.length));
   const peaks=stats.laps.filter(row=>row.drivers.length===peak);
   const width=300/stats.maxLap,bar=Math.min(18,width*.75);
   const bars=stats.laps.map(({lap,drivers})=>{
     const height=62*drivers.length/peak;
     return '<rect x="'+((lap-.5)*width-bar/2)+'" y="'+(64-height)+'" width="'+bar+'" height="'+height+'" rx="1" fill="var(--plot-'+(drivers.length===peak?1:2)+')"/>';
   }).join("");
   const rows=stats.laps.map(({lap,drivers})=>'<tr><th scope="row">'+lap+'</th><td>'+drivers.length+'</td><td>'+drivers.map(d=>esc(labelDriver(d))).join(", ")+'</td></tr>').join("");
   return '<div class="stop-plot"><div><strong>Остановки по кругам</strong><span><span>Пик за круг</span> · '+peak+'</span></div>'+
     (peaks.length===1?'<div class="stop-peak"><span>Круг</span> '+peaks[0].lap+'</div>':'')+
     '<svg viewBox="0 0 300 67" role="img" aria-label="Остановки по кругам"><path d="M0 2H300M0 33H300M0 65H300" stroke="var(--border-strong)" stroke-dasharray="3 3"/>'+bars+'</svg>'+
     '<div><span>1</span><span>Круг</span><span>'+stats.maxLap+'</span></div></div>'+
     '<details class="plot-data"><summary>Круги с остановками</summary><div tabindex="0"><table><caption>'+esc(pitSource)+'</caption><thead><tr><th scope="col">Круг</th><th scope="col">Записей</th><th scope="col">Пилоты</th></tr></thead><tbody>'+rows+'</tbody></table></div></details>'+
     '<p class="watch-note">Только опубликованные остановки. Пропуски возможны. Составы шин неизвестны.</p>';
 }
 function pitsHtml(){
   if(!summaryLoaded&&!model)return '<p class="watch-note">Загружаем данные пит-стопов…</p>';
   if(!pits.length)return '<p class="watch-note">Нет опубликованных данных пит-стопов для этого этапа.</p>';
   const stats=C.pitStrategy(pits,classification,model),max=stats.maxLap,fastest=stats.fastest;
   const duration=x=>Number.isFinite(x)?(x/1000).toFixed(3)+" s":"—";
   const options=[["finish","По финишу"],["stops","По числу остановок"],["best","По минимальной длительности"]];
   const order=stats.rows.slice().sort((a,b)=>(pitSort==="stops"?b.stops.length-a.stops.length:pitSort==="best"?(a.best??Infinity)-(b.best??Infinity):(a.finish??Infinity)-(b.finish??Infinity))||labelDriver(a.driver).localeCompare(labelDriver(b.driver)));
   if(pitDriver!=="all"&&!order.some(d=>d.driver===pitDriver))pitDriver="all";
   const visible=order.filter(d=>pitDriver==="all"||d.driver===pitDriver);
   return '<div class="section-head"><h4 class="section-title">Стратегия остановок</h4><span class="section-meta">'+esc(pitSource)+'</span></div>'+
   '<div class="replay-pit-summary"><div><small>Записи остановок</small><strong>'+stats.count+'</strong></div><div><small>Пилоты с записями</small><strong>'+stats.drivers+'</strong></div><div><small>Кругов в данных</small><strong>'+max+'</strong></div><div><small>Минимальная длительность</small><strong>'+duration(fastest?.ms)+'</strong>'+(fastest?'<small>'+esc(labelDriver(fastest.driver))+'</small>':"")+'</div></div>'+
   stopChart(stats)+'<div class="replay-pit-toolbar"><label>Сортировка<select class="settings-select" data-replay-pit-sort>'+options.map(([k,n])=>'<option value="'+k+'"'+(pitSort===k?" selected":"")+'>'+n+'</option>').join("")+'</select></label><label>Пилот<select class="settings-select" data-replay-pit-driver><option value="all">Все пилоты</option>'+stats.rows.slice().sort((a,b)=>labelDriver(a.driver).localeCompare(labelDriver(b.driver))).map(d=>'<option value="'+esc(d.driver)+'"'+(pitDriver===d.driver?" selected":"")+'>'+esc(labelDriver(d.driver))+'</option>').join("")+'</select></label></div>'+
   '<div class="replay-pit-axis"><span>0</span><span>'+Math.round(max/2)+' кр.</span><span>'+max+' кр.</span></div><div class="replay-pit-list">'+visible.map(d=>{
     const pp=d.stops;
     return '<div class="replay-pit-row"><div class="replay-pit-name"><strong>'+esc(labelDriver(d.driver))+'</strong><span>'+pp.length+' · стоп.</span></div><div class="replay-pit-track" aria-hidden="true">'+d.intervals.map(i=>'<span class="pit-interval" style="left:'+(i.start/max*100).toFixed(2)+'%;width:'+((i.end-i.start)/max*100).toFixed(2)+'%"></span>').join("")+pp.map(p=>'<i style="left:'+(p.lap/max*100).toFixed(2)+'%"></i>').join("")+'</div><div class="replay-pit-values">'+pp.map(p=>'<span>'+p.lap+' кр. · '+duration(p.ms)+'</span>').join("")+'</div>'+
       '<div class="replay-pit-chips">'+d.intervals.map(i=>'<span><b>'+(i.end-i.start)+'</b> кр. · '+i.start+'–'+i.end+'</span>').join("")+'</div>'+
       '<p class="replay-pit-total">Длительность записей: '+duration(d.total)+(d.timed!==pp.length?' · неполные данные':'')+'</p></div>'
   }).join("")+'</div><p class="watch-note">Красные отметки — опубликованные остановки. Серые отрезки показывают интервалы между известными записями, а не подтверждённые отрезки на одном комплекте шин. Составы шин и время работы механиков не определяются. Пилоты без записей не считаются пилотами с нулём остановок.</p>';
 }
 function selectControls(){
   return '<div class="replay-drivers">'+[0,1].map(i=>'<label><span style="color:'+colors[i]+'">'+(i===0?"A":"B")+'</span><select class="settings-select" data-replay-driver="'+i+'" aria-label="'+(i===0?"Первый пилот":"Второй пилот")+'">'+ids.map(d=>'<option value="'+esc(d)+'"'+(selected[i]===d?" selected":"")+'>'+esc(labelDriver(d))+'</option>').join("")+'</select></label>').join("")+'</div>';
 }
 function posHtml(){
   if(!model?.laps.length)return unavailable();
   const lap=model.laps[cursor],current=C.lapChanges(model,lap,pits),max=model.laps[model.laps.length-1];
   const all=selected.map(id=>[...(model.byDriver.get(id)?.values()||[])].sort((a,b)=>a.lap-b.lap).map(t=>({lap:t.lap,value:t.position})));
   const yMax=Math.max(5,...Array.from(model.byDriver.values(),g=>Math.max(...Array.from(g.values(),t=>t.position))));
   return '<div class="replay-live"><div><span class="section-meta">Круг</span><strong data-replay-lap-label>'+lap+' / '+max+'</strong></div><div class="replay-live-lead"><span class="section-meta">Лидер по данным круга</span><strong>'+esc(current.find(t=>t.position===1)?labelDriver(current.find(t=>t.position===1).driver):"—")+'</strong></div></div>'+
   '<div class="replay-controls"><button type="button" class="watch-btn" data-replay-action="prev" '+(cursor===0?"disabled":"")+'>‹</button><button type="button" class="hero-action secondary" data-replay-action="play" '+(model.laps.length<=1?"disabled":"")+'>'+(playTimer?"Пауза":"Воспроизвести")+'</button><button type="button" class="watch-btn" data-replay-action="next" '+(cursor===model.laps.length-1?"disabled":"")+'>›</button><select class="settings-select" data-replay-speed aria-label="Скорость воспроизведения">'+[[1600,"0.5×"],[800,"1×"],[400,"2×"],[200,"4×"]].map(([ms,t])=>'<option value="'+ms+'"'+(ms===speed?" selected":"")+'>'+t+'</option>').join("")+'</select></div>'+
   '<input class="replay-range" type="range" min="0" max="'+(model.laps.length-1)+'" value="'+cursor+'" data-replay-range aria-label="Круг гонки">'+
   '<div class="replay-dashboard"><div class="replay-position-panel"><div class="section-head"><h4 class="replay-subtitle">Позиции на круге</h4><span class="section-meta">Δ · к пред. кругу</span></div><div class="replay-order">'+current.map(t=>'<div class="replay-order-row"'+(selected.includes(t.driver)?' style="--driver-accent:'+colors[selected.indexOf(t.driver)]+'"':"")+'><b>P'+t.position+'</b><div><strong>'+esc(labelDriver(t.driver))+'</strong><small>'+details(metadata(t.driver))+(t.pit?' · <span class="replay-pit-tag">PIT</span>':'')+'</small></div><span>'+C.format(t.ms)+'</span><span class="replay-lap-change '+(t.change>0?"replay-gain":t.change<0?"replay-loss":"")+'" aria-label="Изменение позиции к предыдущему кругу">'+esc(delta(t.change))+'</span></div>').join("")+'</div></div>'+
   '<div class="replay-chart-panel"><h4 class="replay-subtitle">Изменение позиций</h4>'+selectControls()+chart(all,{maxLap:max,yMin:1,yMax,kind:"position",selected:lap,caption:"Изменение позиций выбранных пилотов"})+'</div></div>'+
   '<p class="watch-note">Позиции при завершении соответствующего круга, не синхронные GPS-координаты. Δ — изменение к предыдущему кругу, не число обгонов. Отсутствующие записи не означают сход.</p>';
 }
 function paceHtml(){
   if(!model?.laps.length)return unavailable();
   const max=model.laps[model.laps.length-1],p=C.pace(model,selected[0],selected[1],pits,exclude);
   const first=p.first.map(t=>({lap:t.lap,value:t.ms})),second=p.second.map(t=>({lap:t.lap,value:t.ms})),d=p.paired.map(t=>({lap:t.lap,value:t.delta}));
   const vals=(metric==="delta"?d:[...first,...second]).map(t=>t.value);
   const low=vals.length?Math.min(...vals):0,high=vals.length?Math.max(...vals):1000,scale=Math.max(1000,(high-low)*0.07),yMin=metric==="delta"?Math.min(0,low-scale):Math.max(0,low-scale),yMax=metric==="delta"?Math.max(0,high+scale):high+scale;
   return selectControls()+'<div class="replay-metrics">'+[p.a,p.b].map((v,i)=>'<div style="--driver-accent:'+colors[i]+'"><span>'+esc(labelDriver(selected[i]))+'</span><small>Лучший круг</small><strong>'+C.format(v.best)+'</strong><small>Медиана · '+v.count+' кр.</small><b>'+C.format(v.median)+'</b></div>').join("")+'</div><div class="replay-highlight replay-delta"><div><small>Медиана разницы A − B</small><span>'+p.paired.length+' общих кругов</span></div><b>'+sec(p.delta)+'</b></div>'+
   '<div class="replay-metric-toggle"><button class="filter-btn'+(metric==="time"?" active":"")+'" data-replay-metric="time" aria-pressed="'+(metric==="time")+'">Время круга</button><button class="filter-btn'+(metric==="delta"?" active":"")+'" data-replay-metric="delta" aria-pressed="'+(metric==="delta")+'">Разница</button></div>'+
   '<label class="replay-check"><input type="checkbox" data-replay-exclude '+(exclude?"checked":"")+' '+(!pits.length?"disabled":"")+'> Исключить круги пит-стопа и следующий круг</label>'+
   (vals.length?chart(metric==="delta"?[d]:[first,second],{maxLap:max,yMin,yMax,kind:metric,caption:"Сравнение времени кругов",marks:metric==="time"?pits.filter(t=>selected.includes(t.driver)).map(t=>({...t,index:selected.indexOf(t.driver)})):[]}):'<p class="watch-note">Нет общих записей для сравнения.</p>')+
   '<p class="watch-note">Медиана по доступным кругам. Safety Car, топливо и шины не учитываются. Отрицательная разница — A быстрее B на этом круге.</p>';
 }
 function unavailable(){return '<p class="watch-note">'+(canReplay?"Загрузите покруговые данные, чтобы открыть этот анализ.":"Покруговые данные Jolpica доступны с 1996 года.")+'</p>'}
 function render(){
   if(!active())return;
   const tabs=[["summary","Старт → финиш"],["replay","Race Replay"],["pace","Темп"],["pits","Пит-стопы"]];
   el.innerHTML='<div class="card replay-card"><div class="section-head"><h3 class="section-title">Анализ гонки</h3><span class="section-meta">F1DB · Jolpica</span></div><div class="replay-tabs" role="group" aria-label="Раздел анализа">'+tabs.map(([k,n])=>'<button type="button" class="filter-btn'+(mode===k?" active":"")+'" data-replay-tab="'+k+'" aria-pressed="'+(mode===k)+'">'+n+'</button>').join("")+'</div>'+
   (canReplay&&!model?.laps.length?'<div class="replay-load"><p class="watch-note">'+(loading?esc(progress||"Загружаем опубликованные данные…"):"Покруговая классификация и время прохождения кругов. Загружается только по запросу.")+'</p><button type="button" class="hero-action secondary" data-replay-action="'+(loading?"cancel":"load")+'">'+(loading?"Отменить загрузку":"Загрузить Race Replay")+'</button></div>':"")+
   (cachedAt?'<div class="replay-source"><small>'+model.count+' записей · '+(Date.now()-cachedAt>30*DAY?"Сохранённые данные":"Jolpica")+'</small><button type="button" class="watch-btn" data-replay-action="'+(loading?"cancel":"reload")+'">'+(loading?"Отменить":"Обновить")+'</button></div>':"")+
   (message?'<p class="watch-note replay-message" role="status">'+esc(message)+'</p>':"")+
   '<div data-replay-content>'+ (mode==="summary"?summaryHtml():mode==="pits"?pitsHtml():mode==="replay"?posHtml():paceHtml())+'</div></div>';
 }
 function refreshContent(){
   if(!active())return;const target=el.querySelector("[data-replay-content]");if(!target)return;
   const order=target.querySelector(".replay-order"),scroll=order?.scrollTop||0,focus=document.activeElement;
   const attr=focus&&target.contains(focus)?["data-replay-action","data-replay-driver","data-replay-metric","data-replay-speed","data-replay-exclude","data-replay-range","data-replay-pit-sort","data-replay-pit-driver"].find(k=>focus.hasAttribute(k)):null;
   const value=attr?focus.getAttribute(attr):null;
   target.innerHTML=mode==="replay"?posHtml():mode==="pace"?paceHtml():mode==="pits"?pitsHtml():summaryHtml();
   const next=target.querySelector(".replay-order");if(next)next.scrollTop=scroll;
   if(attr){const candidate=[...target.querySelectorAll("["+attr+"]")].find(n=>n.getAttribute(attr)===value);candidate?.focus({preventScroll:true})}
 }
 function accept(data){
   const parsed=C.timings(data.rows);if(!parsed.count)return false;
   model=parsed;cachedAt=data.time;const meta=C.classification(data.results);
   if(meta.length){classification=meta;networkResults=true}
   // Jolpica IDs differ from F1DB; archived pit IDs are reconciled via actual driver names, never guessed.
   const map=new Map();
   if(meta.length&&archive){for(const q of data.results){const aid=archive.identify(q.Driver,"drivers");if(aid)map.set(aid,q.Driver.driverId)}}
   if(data.pits.length){pits=C.pitRows(data.pits);pitSource="Jolpica"}
   else if(pitSource==="F1DB"&&meta.length){pits=pits.filter(p=>map.has(p.driver)).map(p=>({...p,driver:map.get(p.driver)}));pitSource="F1DB → Jolpica";}
   ids=[...parsed.byDriver.keys()].sort((a,b)=>(metadata(a).finish||99)-(metadata(b).finish||99)||labelDriver(a).localeCompare(labelDriver(b)));
   selected=ids.slice(0,2);if(selected.length===1)selected.push(selected[0]);cursor=0;summaryLoaded=true;return true;
 }
 async function initial(){
   try{
     let res=[],archivePits=[];
     if(archive?.event(race)){
       const s=await archive.season(race.season);res=archive.results(race,s);
       archivePits=(s.rounds[race.round]?.pit||[]).map(row=>{const p=archive.decode("pit",row);return {driverId:p.driverId,lap:p.lap,stop:p.stop,duration:p.time}});
     }else{res=await options.results()}
     if(!active())return;
     if(!networkResults)classification=C.classification(res);
     if(archivePits.length&&!pits.length&&!networkResults){pits=C.pitRows(archivePits);pitSource="F1DB"}
   }catch{summaryError=true}
   if(!active())return;
   summaryLoaded=true;
   const cached=read(race);if(cached&&!model)try{accept(cached)}catch{}
   render();
 }
 async function load(force=false){
   if(loading||!active()||!canReplay)return;stop();message="";loading=true;controller=new AbortController();const signal=controller.signal;
   try{
     const cached=read(race);if(!force&&cached&&accept(cached)){mode="replay";return}
     progress="Загружаем опубликованные данные…";render();
     const get=(field,property,onProgress)=>C.collect(race,property,(offset,s)=>request(race,field,offset,s),{signal,onProgress});
     const rows=await get("laps","Laps",(n,total)=>{if(active()&&!signal.aborted){progress="Круги: "+n+" / "+total;const label=el.querySelector(".replay-load .watch-note");if(label)label.textContent=progress}});
     if(!rows.length){message="Покруговые данные ещё не опубликованы или отсутствуют.";return}
     if(!C.timings(rows).count)throw Error("invalid_page");
     let results=[],stops=[];
     try{results=await get("results","Results")}catch(err){if(signal.aborted)throw err;message="Имена пилотов могут быть недоступны; показаны идентификаторы источника."}
     if(year>=2011)try{stops=await get("pitstops","PitStops")}catch(err){if(signal.aborted)throw err;message+=(message?" ":"")+"Данные пит-стопов временно недоступны."}
     if(!active()||signal.aborted)return;
     const data={version:1,time:Date.now(),rows,results,pits:stops};
     if(!accept(data))throw Error("invalid_page");save(race,data);mode="replay";
   }catch(err){if(active()&&!signal.aborted)message=err.message==="rate_limit"?"Лимит запросов Jolpica. Попробуйте позже.":"Не удалось загрузить полные данные кругов. Повторите попытку."}
   finally{if(controller?.signal===signal){loading=false;controller=null;progress="";render()}}
 }
 function start(){
   if(!model||!active()||model.laps.length<2)return;
   if(cursor>=model.laps.length-1)cursor=0;
   // A tab change can scroll the panel back before the observer delivers its batch.
   const rect=el.getBoundingClientRect();
   seenInView=rect.bottom>0&&rect.top<innerHeight&&rect.left<innerWidth&&rect.right>0;
   stop();playTimer=setInterval(()=>{if(!active()||document.hidden||!seenInView){stop();refreshContent();return}
     if(cursor<model.laps.length-1)cursor++;
     if(cursor>=model.laps.length-1)stop();
     refreshContent();
   },speed);refreshContent();
 }
 function click(e){
   const b=e.target.closest("[data-replay-tab],[data-replay-action],[data-replay-metric]");if(!b||!active())return;
   if(b.dataset.replayTab){stop();mode=b.dataset.replayTab;render();return}
   if(b.dataset.replayMetric){metric=b.dataset.replayMetric;refreshContent();return}
   const action=b.dataset.replayAction;
   if(action==="load"||action==="reload"){load(action==="reload");return}
   if(action==="cancel"){controller?.abort();message="Загрузка отменена.";render();return}
   if(!model)return;
   if(action==="play"){if(playTimer){stop();refreshContent()}else start();return}
   stop();if(action==="prev")cursor=Math.max(0,cursor-1);if(action==="next")cursor=Math.min(model.laps.length-1,cursor+1);refreshContent();
 }
 function change(e){
   const t=e.target;
   if(t.matches("[data-replay-driver]")){const i=Number(t.dataset.replayDriver);if(ids.includes(t.value)){if(selected[1-i]===t.value)selected[1-i]=selected[i];selected[i]=t.value;refreshContent()}}
   if(t.matches("[data-replay-speed]")){speed=Number(t.value);if(playTimer)start()}
   if(t.matches("[data-replay-exclude]")){exclude=t.checked;refreshContent()}
   if(t.matches("[data-replay-pit-sort]")){pitSort=t.value;refreshContent()}
   if(t.matches("[data-replay-pit-driver]")){pitDriver=t.value;refreshContent()}
 }
 function input(e){
   const t=e.target;if(!t.matches("[data-replay-range]")||!model)return;
   stop();cursor=Math.max(0,Math.min(model.laps.length-1,Number(t.value)));const lap=model.laps[cursor];
   const label=el.querySelector("[data-replay-lap-label]");if(label)label.textContent=lap+" / "+model.laps[model.laps.length-1];
 }
 function scrub(e){if(e.target.matches("[data-replay-range]"))refreshContent()}
 function hidden(){if(document.hidden&&playTimer){stop();refreshContent()}}
 el.addEventListener("click",click);el.addEventListener("change",change);el.addEventListener("input",input);el.addEventListener("change",scrub);document.addEventListener("visibilitychange",hidden);
 // A single frame may contain both exit and re-entry. Use the newest panel state.
 if(typeof IntersectionObserver==="function"){io=new IntersectionObserver(es=>{seenInView=es[es.length-1]?.isIntersecting===true;if(!seenInView&&playTimer){stop();refreshContent()}},{threshold:0});io.observe(el)}else seenInView=true;
 render();initial();
 return ()=>{alive=false;stop();controller?.abort();io?.disconnect();el.removeEventListener("click",click);el.removeEventListener("change",change);el.removeEventListener("input",input);el.removeEventListener("change",scrub);document.removeEventListener("visibilitychange",hidden)};
}
root.RCReplayUI={mount,clear};
})(window);
