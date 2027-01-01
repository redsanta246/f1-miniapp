// Dependency-free regression tests for the real production functions.
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
const src=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].at(-1)[1];
const tracks=JSON.parse(fs.readFileSync(path.join(__dirname,"../tracks.json"),"utf8"));
const elements=new Map(), storage=new Map();
function element(){return {innerHTML:"",textContent:"",value:"",style:{setProperty(){},removeProperty(){}},classList:{toggle(){},add(){},remove(){}},setAttribute(){},addEventListener(){},querySelector(){return element()},insertAdjacentHTML(_,html){this.innerHTML=html+this.innerHTML}}}
const document={getElementById(k){if(!elements.has(k))elements.set(k,element());return elements.get(k)},querySelectorAll(){return []},querySelector(){return null},addEventListener(){},documentElement:{dataset:{},style:{setProperty(){},removeProperty(){}}},readyState:"loading"};
const localStorage=new Proxy({getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}, {ownKeys:t=>[...Reflect.ownKeys(t),...storage.keys()],getOwnPropertyDescriptor:()=>({enumerable:true,configurable:true})});
const window={TRACKS:tracks,addEventListener(){},scrollTo(){}},context={document,window,localStorage,console,Intl,Date,URL,Map,Set,Math,TextEncoder,AbortController,Promise,setInterval:()=>1,clearInterval(){},setTimeout:()=>1,clearTimeout(){},getComputedStyle(){return {getPropertyValue:()=>"#0b0e13"}},matchMedia:()=>({matches:false})};
vm.createContext(context);
const rewritten=src.replace(/      \/\/ Initial load[\s\S]*?\}\)\(\);\s*$/, `globalThis.exposed={scheduleRows,raceSessions,validUrl,formatKyivDateTime,parseRaceDate,isRacePast,renderNextPanel,renderCalendarPanel,renderStandingsPanel,renderWatch,renderSessions,renderDetailResultsHtml,apiData,apiUrl,state,watchKey,watchSeasonKey,storeValue,rememberRace,renderCalendarItems,buildTrack3DGeometry,fitTrackCamera,orbitScaleLimit,getTrackDataForCircuit,renderWikiSectionHtml,calendarText,nextSession,toggleFavorite,favorites,prefs,spoilersHidden,renderSessionClassification};})();`);
assert.notEqual(rewritten,src);
vm.runInContext(rewritten,context);
const a=context.exposed,season=new Date().getUTCFullYear(),race=(round,circuitId,name,date)=>({season:String(season),round:String(round),raceName:name,date,time:"14:00:00Z",Circuit:{circuitId,circuitName:name+" Circuit",Location:{country:"Test"}}});
const future=race(2,"miami","Miami test","2099-04-09"),past=race(1,"monaco","Monaco test","2000-04-09");future.Qualifying={date:"2099-04-08",time:"12:00:00Z"};
const result=Array.from({length:22},(_,i)=>({position:String(i+1),Driver:{givenName:"Test",familyName:String(i+1)},Constructor:{name:"Team",constructorId:"ferrari"},points:String(25-i),laps:"50",status:"Finished"}));
const payload={MRData:{RaceTable:{Races:[past,future]}}};
(async()=>{
 // The app and reminder worker must agree on UTC starts, including sprint aliases.
 const {sessions,dueSessions}=await import("../bot/worker.mjs");
 const fixture={season:"2027",round:"7",raceName:"Fixture",Circuit:{circuitId:"istanbul_park"},
   date:"2027-07-11",time:"14:00:00Z",FirstPractice:{date:"2027-07-09",time:"09:00Z"},
   Qualifying:{date:"2027-07-10"},SprintQualifying:{date:"2027-07-09",time:"12:00Z"},
   SprintShootout:{date:"2027-07-09",time:"12:00Z"}};
 const [clean]=a.scheduleRows([fixture]);
 assert.equal(clean.venue,"istanbul");
 const starts=Array.from(a.raceSessions(clean)).filter(x=>x.parsed.hasTime).map(x=>x.parsed.date.getTime());
 assert.deepEqual(starts,sessions([fixture]).map(x=>x.time));
 assert.equal(starts.length,3);
 const when=Date.parse("2027-07-11T13:30:00Z");
 assert.equal(dueSessions([fixture],when,30).length,1);
 const moved={...fixture,time:"16:00:00Z"};
 assert.equal(dueSessions([moved],when,30).length,0);
 assert.equal(dueSessions([moved],when+7200000,30).length,1);
 assert.equal(a.scheduleRows([fixture,{...fixture,round:"9",Circuit:{circuitId:"istanbul"}}]).length,0);
 assert.equal(a.scheduleRows([{...fixture,date:"2027-02-30"},{...fixture,season:"2026"},null]).length,0);
 for(const time of [null,"14:00","00:61Z","24:00Z","14:00+02:00"]){
   const [r]=a.scheduleRows([{...fixture,time}]);
   assert.equal(r.time,null);
   assert(!a.calendarText(r,Date.UTC(2027,0,1)).includes("DTSTART:20270711"));
 }
 assert.equal(a.formatKyivDateTime("2027-03-28","00:30:00Z").timeText,"02:30 (Киев)");
 assert.equal(a.formatKyivDateTime("2027-03-28","01:30:00Z").timeText,"04:30 (Киев)");
 assert.equal(a.formatKyivDateTime("2027-10-31","01:30:00Z").timeText,"03:30 (Киев)");
 assert.equal(a.validUrl("javascript:alert(1)"),"");assert.equal(a.validUrl("https://user:pass@x.test"),"");assert.equal(a.validUrl("https://example.test/path"),"https://example.test/path");
 assert.equal(a.formatKyivDateTime("2026-07-01","12:00:00Z").timeText,"15:00 (Киев)");assert.equal(a.formatKyivDateTime("2026-01-01","12:00:00Z").timeText,"14:00 (Киев)");
 assert.equal(a.formatKyivDateTime("2026-07-01",null).hasTime,false);
 assert.equal(a.isRacePast(past),true);assert.equal(a.isRacePast(future),false);
 assert.equal(a.nextSession(future).name,"Квалификация");
 const calendar=a.calendarText(future);
 assert.match(calendar,/BEGIN:VCALENDAR/);assert.equal((calendar.match(/BEGIN:VEVENT/g)||[]).length,2);
 assert.match(calendar,/DTSTART:20990408T120000Z/);assert.match(calendar,/TRIGGER:-PT30M/);
 assert.equal(a.calendarText(past),"");
 const special=a.calendarText({...future,raceName:"Гонка, круг; "+("Я".repeat(80))+"\nX:bad"});
 assert.match(special,/Гонка\\, круг\\;/);assert(!special.includes("\r\nX:bad"));
 assert(special.split("\r\n").every(line=>Buffer.byteLength(line)<=75));
 for(const [id,t] of Object.entries(tracks)){assert.equal(t.closed,true,id);assert(t.points.every(p=>p.every(x=>Number.isFinite(x)&&x>=0&&x<=1)),id);assert(a.buildTrack3DGeometry(t),id)}
 const dem=a.buildTrack3DGeometry(tracks.americas);
 assert.equal(dem.count,520);
 assert.equal(dem.cz.indexOf(Math.max(...dem.cz)),74);
 assert(Math.abs(Math.max(...dem.cz)*1825-30.8)<.01);
 assert(Math.abs((dem.cz[74]-dem.cz[0])*1825-27.2)<.01);
 for(let i=0;i<dem.count;i++)assert(Math.abs(dem.cz[i]-dem.cz[(i+1)%dem.count])*1825<2.2);
 const dunes=a.buildTrack3DGeometry(tracks.zandvoort);
 assert.equal(dunes.count,520);
 assert.equal(dunes.cz.indexOf(Math.max(...dunes.cz)),149);
 assert(Math.abs(Math.max(...dunes.cz)*973.49-8.79)<.005);
 assert(Math.abs(dunes.cz[453]*973.49-3.31)<.005);
 for(let i=0;i<520;i++)assert(Math.abs(dunes.cz[i]-dunes.cz[(i+1)%520])*973.49<.85);
 const original=tracks.zandvoort.points[0][0];
 tracks.zandvoort.points[0][0]+=.001;
 assert(a.buildTrack3DGeometry(tracks.zandvoort).cz.every(z=>z===0));
 tracks.zandvoort.points[0][0]=original;
 // Fit all archived and live geometries at ordinary zoom across camera angles and mobile sizes.
 const historic={window:{}};vm.runInNewContext(fs.readFileSync(path.join(__dirname,"../archive-tracks.js"),"utf8"),historic);
 const all=[...Object.entries(tracks),...Object.entries(historic.window.F1_HISTORICAL.layouts)];assert.equal(all.length,186);
 for(const [id,t] of all){const geom=a.buildTrack3DGeometry(t);assert(geom,id);if(!["americas","zandvoort"].includes(id))assert(geom.cz.every(z=>z===0),id);for(const [w,h] of [[240,268],[320,500],[600,260]])for(const pitch of [0,.6,1.25])for(let i=0;i<8;i++){const yaw=i*Math.PI/4,f=a.fitTrackCamera(geom,Math.sin(yaw),Math.cos(yaw),Math.sin(pitch),Math.cos(pitch),w,h);assert(f.scale>0&&Number.isFinite(f.scale),id);assert(f.cx+f.minX*f.scale>=9&&f.cx+f.maxX*f.scale<=w-9,id);assert(f.cy+f.minY*f.scale>=9&&f.cy+f.maxY*f.scale<=h-9,id)}}
 // One revolution at the default pitch must fit, with no visible zoom pumping.
 for(const [id,t] of all){
   const model=a.buildTrack3DGeometry(t),pitch=55*Math.PI/180;
   const cap=a.orbitScaleLimit(model,290,268,pitch,2.65);
   assert(Number.isFinite(cap)&&cap>0,id);
   for(let step=0;step<48;step++){
     const angle=step*Math.PI/24;
     const fit=a.fitTrackCamera(model,Math.sin(angle),Math.cos(angle),Math.sin(pitch),Math.cos(pitch),290,268);
     assert(Math.min(fit.scale,cap)>=cap*.97,id);
   }
 }
 for(const id of ["miami","red_bull_ring","monaco","madring"]){let t=tracks[id];assert(t&&Math.abs(t.length_km/t.reference_km-1)<.03,id)}
 a.renderNextPanel({nextRace:future,lastRace:{...past,Results:result},records:[]});
 assert.match(elements.get("panel-next").innerHTML,/Miami test/);assert.match(elements.get("panel-next").innerHTML,/cd-days/);assert.match(elements.get("panel-next").innerHTML,/Квалификация/);
 a.renderNextPanel({nextRace:null,lastRace:past,records:[]});assert.match(elements.get("panel-next").innerHTML,/Межсезонье/);
 a.state.cache.calendar={payload,time:Date.now(),year:season};a.renderCalendarPanel(a.state.cache.calendar);assert.match(elements.get("calendar-items").innerHTML,/Miami test/);
 assert.equal(a.toggleFavorite(season+":2"),true);
 a.state.calendarFilter="favorites";a.renderCalendarItems();assert.match(elements.get("calendar-items").innerHTML,/Miami test/);assert.doesNotMatch(elements.get("calendar-items").innerHTML,/Monaco test/);
 a.state.calendarFilter="all";assert.equal(a.toggleFavorite(season+":2"),false);
 a.state.calendarQuery="монако";a.renderCalendarItems();assert.match(elements.get("calendar-items").innerHTML,/Monaco test/);assert.doesNotMatch(elements.get("calendar-items").innerHTML,/Miami test/);
 a.storeValue(a.watchSeasonKey(future),"https://example.test/stream");assert.match(a.renderWatch(past),/example.test\/stream/);
 a.storeValue(a.watchKey(future),"https://another.test/live");assert.match(a.renderWatch(future),/another.test\/live/);assert.doesNotMatch(a.renderWatch(past),/another.test/);
 const driverRecord={time:Date.now(),payload:{MRData:{StandingsTable:{StandingsLists:[{DriverStandings:result.map(x=>({...x,Constructors:[x.Constructor],wins:"1"})),season:String(season)}]}}}};
 const teams=Array.from({length:11},(_,i)=>({position:String(i+1),Constructor:{name:"Team "+i},points:"10",wins:"0"}));
 const constructorRecord={time:Date.now(),payload:{MRData:{StandingsTable:{StandingsLists:[{ConstructorStandings:teams}]}}}};
 a.renderStandingsPanel({driverRecord,constructorRecord});assert.equal((elements.get("panel-standings").innerHTML.match(/class="standing-row/g)||[]).length,22);
 a.state.standingsMode="teams";a.renderStandingsPanel({driverRecord,constructorRecord});assert.equal((elements.get("panel-standings").innerHTML.match(/class="standing-row/g)||[]).length,11);
 const detail=a.renderDetailResultsHtml(past,{data:{Results:result},record:{time:Date.now()}},null);
 assert.equal((detail.match(/class="result-row/g)||[]).length,22);
 a.prefs.spoilers=true;
 assert.match(a.renderDetailResultsHtml(past,{data:{Results:result}},null),/Результаты скрыты/);
 assert.doesNotMatch(a.renderDetailResultsHtml(past,{data:{Results:result}},null),/class="result-row/);
 a.state.revealed.add(season+":1");assert.match(a.renderDetailResultsHtml(past,{data:{Results:result}},null),/class="result-row/);
 a.prefs.spoilers=false;
 const qualifying={time:Date.now(),payload:{MRData:{RaceTable:{Races:[{QualifyingResults:[{position:"1",Driver:{givenName:"Test",familyName:"Driver"},Constructor:{name:"Team"},Q1:"1:22.111",Q2:"1:21.111",Q3:"1:20.111"}]}]}}}};
 assert.match(a.renderSessionClassification(qualifying,"qualifying"),/1:20.111/);
 assert.match(a.renderSessionClassification({time:Date.now(),payload:{MRData:{RaceTable:{Races:[]}}}},"sprint"),/отсутствуют/);assert.match(a.renderWikiSectionHtml(future,{loading:false,data:null}),/GeoJSON/);
 let calls=0;context.fetch=async()=>{calls++;return {ok:true,json:async()=>payload}};
 const url=a.apiUrl(season,"");const first=await a.apiData(url);assert.equal(first.stale,false);await a.apiData(url);assert.equal(calls,1);
 context.fetch=async()=>{throw new TypeError("offline")};const cached=await a.apiData(url,true);assert.equal(cached.stale,true);assert.equal(cached.payload.MRData.RaceTable.Races.length,2);
 console.log("PASS: URL validation, Kyiv summer/winter, 26 closed 3D geometries, verified four repairs, race/weekend UI, filters incl. Cyrillic, watch scope, 22 drivers & results, 11 teams, cached offline fallback, next session countdown, calendar export, favorites, spoiler prevention.");
})().catch(e=>{console.error(e);process.exitCode=1});
