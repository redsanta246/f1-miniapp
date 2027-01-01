/** Race Control Telegram bot. No credentials or personal data in GitHub. */
const APP="https://redsanta246.github.io/f1-miniapp/";
const BOT="formula_one_app_bot";
const APP_ORIGIN=new URL(APP).origin;
const VERSION='3.6';
const ENDPOINT="https://api.jolpi.ca/ergast/f1/";
const MIN=60000, DAY=24*60*MIN, LATE=5*MIN;
const KINDS={FirstPractice:["fp1","Practice 1"],SecondPractice:["fp2","Practice 2"],ThirdPractice:["fp3","Practice 3"],SprintQualifying:["sq","Sprint qualifying"],SprintShootout:["sq","Sprint qualifying"],Sprint:["sprint","Sprint"],Qualifying:["qual","Qualifying"],Race:["race","Race"]};
const TEXT={
 ru:{start:"Расписание Формулы-1 и напоминания без спойлеров.\n/subscribe — включить\n/stop — отключить и удалить подписку\n/status — настройки\n/next — ближайшая сессия\n/when 15, 30 или 60 — за сколько минут\n/race — только гонки\n/all — все сессии\n/lang ru, uk, en — язык",on:"Напоминания включены ✅",off:"Напоминания выключены. Данные подписки удалены.",not:"Подписка выключена. Отправьте /subscribe, чтобы включить.",status:"Напоминания включены",all:"все сессии",race:"только гонки",lead:"за {n} мин",saved:"Настройки сохранены.",how:"Допустимые значения: /when 15, /when 30, /when 60",language:"Язык: /lang ru, /lang uk, /lang en",none:"Ближайшие сессии пока не опубликованы. Проверьте позже.",offline:"Расписание временно недоступно. Попробуйте позже.",next:"Ближайшая сессия",reminder:"Сессия скоро начнётся",late:"Время начала уже наступило",kyiv:"Киев",open:"Открыть Race Control",fp1:"Практика 1",fp2:"Практика 2",fp3:"Практика 3",sq:"Спринт-квалификация",sprint:"Спринт",qual:"Квалификация",raceName:"Гонка"},
 uk:{start:"Розклад Формули-1 та нагадування без спойлерів.\n/subscribe — увімкнути\n/stop — вимкнути та видалити підписку\n/status — налаштування\n/next — найближча сесія\n/when 15, 30 або 60 — за скільки хвилин\n/race — лише гонки\n/all — усі сесії\n/lang ru, uk, en — мова",on:"Нагадування увімкнено ✅",off:"Нагадування вимкнено. Дані підписки видалено.",not:"Підписку вимкнено. Надішліть /subscribe, щоб увімкнути.",status:"Нагадування увімкнено",all:"усі сесії",race:"лише гонки",lead:"за {n} хв",saved:"Налаштування збережено.",how:"Допустимі значення: /when 15, /when 30, /when 60",language:"Мова: /lang ru, /lang uk, /lang en",none:"Найближчі сесії ще не опубліковано. Перевірте пізніше.",offline:"Розклад тимчасово недоступний. Спробуйте пізніше.",next:"Найближча сесія",reminder:"Сесія скоро розпочнеться",late:"Час початку вже настав",kyiv:"Київ",open:"Відкрити Race Control",fp1:"Практика 1",fp2:"Практика 2",fp3:"Практика 3",sq:"Спринт-кваліфікація",sprint:"Спринт",qual:"Кваліфікація",raceName:"Гонка"},
 en:{start:"Formula 1 schedule and spoiler-free reminders.\n/subscribe — enable\n/stop — unsubscribe and delete subscription\n/status — settings\n/next — next session\n/when 15, 30 or 60 — minutes before start\n/race — races only\n/all — all sessions\n/lang ru, uk, en — language",on:"Reminders enabled ✅",off:"Reminders disabled. Your subscription data was deleted.",not:"Reminders are disabled. Send /subscribe to enable.",status:"Reminders enabled",all:"all sessions",race:"races only",lead:"{n} min before",saved:"Settings saved.",how:"Allowed values: /when 15, /when 30, /when 60",language:"Language: /lang ru, /lang uk, /lang en",none:"No upcoming sessions published yet. Check again later.",offline:"Schedule temporarily unavailable. Try again later.",next:"Next session",reminder:"Session starts soon",late:"Scheduled start time has passed",kyiv:"Kyiv",open:"Open Race Control",fp1:"Practice 1",fp2:"Practice 2",fp3:"Practice 3",sq:"Sprint qualifying",sprint:"Sprint",qual:"Qualifying",raceName:"Race"}
};
const COMMANDS=[['start','Open Race Control'],['subscribe','Enable reminders'],['status','Reminder settings'],['next','Next F1 session'],['when','Lead time: 15, 30 or 60 minutes'],['race','Only race reminders'],['all','All sessions'],['lang','Language: ru, uk or en'],['stop','Disable & delete subscription']].map(([command,description])=>({command,description}));
const idOk=id=>Number.isSafeInteger(id)&&id>0;
const langOf=x=>Object.hasOwn(TEXT,x)?x:(/^(ru|uk)(-|$)/i.test(x||'')?x.slice(0,2).toLowerCase():'en');
const reply=(text,status=200)=>new Response(text,{status,headers:{'content-type':'text/plain; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
export function sessions(races){
 const out=new Map();
 for(const r of races||[]){
  if(!/^\d{4}$/.test(String(r.season))||!/^\d+$/.test(String(r.round)))continue;
  for(const [kind,[code,name]] of Object.entries(KINDS)){
   const s=kind==='Race'?r:r[kind];
   if(!s?.date||!/^\d{4}-\d{2}-\d{2}$/.test(s.date)||!/^\d{2}:\d{2}(?::\d{2})?Z$/.test(s.time||''))continue;
   const time=Date.parse(s.date+'T'+s.time);
   if(!Number.isFinite(time)||new Date(time).toISOString().slice(0,10)!==s.date)continue;
   const key=r.season+':'+r.round+':'+code;
   if(!out.has(key))out.set(key,{key,code,name,race:String(r.raceName||'Grand Prix').slice(0,160),time});
  }
 }
 return [...out.values()].sort((a,b)=>a.time-b.time);
}
export function dueSessions(races,now=Date.now(),lead=30){return sessions(races).filter(s=>s.time-now<=lead*MIN&&s.time-now>=-LATE)}
export function webhookUrl(origin){try{const u=new URL(origin);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash&&u.pathname==='/'&&/^[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/i.test(u.hostname)?u.origin+'/telegram':''}catch{return ''}}
export async function secretFor(token){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('race-control/telegram-webhook/v1\0'+token));return [...new Uint8Array(bytes)].map(b=>b.toString(16).padStart(2,'0')).join('')}
function equal(a,b){if(typeof a!=='string'||a.length!==b.length)return false;let diff=0;for(let i=0;i<b.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0}
function tokenSet(env){return typeof env.BOT_TOKEN==='string'&&/^\d+:[A-Za-z0-9_-]{20,}$/.test(env.BOT_TOKEN)}
function sessionText(s,lang){const t=TEXT[lang],label=t[s.code==='race'?'raceName':s.code];const stamp=new Intl.DateTimeFormat(lang,{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Kyiv'}).format(new Date(s.time));return `${s.race} · ${label}\n${stamp} (${t.kyiv})`}
function status(sub,t){return sub?`${t.status} · ${t[sub.mode]} · ${t.lead.replace('{n}',sub.lead)}`:t.not}
async function api(env,method,payload={}){
 try{const res=await fetch('https://api.telegram.org/bot'+env.BOT_TOKEN+'/'+method,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(10000)});const result=await res.json();return result.ok?{ok:true,result:result.result}:{ok:false,code:result.error_code||res.status};}catch{return {ok:false,code:0}}
}
function send(env,chat,text,lang){return api(env,'sendMessage',{chat_id:chat,text,link_preview_options:{is_disabled:true},reply_markup:{inline_keyboard:[[{text:TEXT[lang].open,web_app:{url:APP}}]]}})}
// Telegram identity is verified on the server; never trust initDataUnsafe or client-supplied IDs.
const MAX_BODY=96*1024,AUTH_MAX=24*60*60;
const encoder=new TextEncoder();
async function hmac(key,data){
 const k=await crypto.subtle.importKey('raw',typeof key==='string'?encoder.encode(key):key,{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
 return crypto.subtle.sign('HMAC',k,encoder.encode(data));
}
export async function verifyInitData(raw,token,now=Date.now()){
 if(typeof raw!=='string'||raw.length>8192||!raw||typeof token!=='string')return null;
 try{
  const params=new URLSearchParams(raw),seen=new Set();
  for(const [k] of params){if(seen.has(k)||!/^\w+$/.test(k))return null;seen.add(k)}
  const hash=params.get('hash'),auth=params.get('auth_date');
  if(!/^[0-9a-f]{64}$/i.test(hash||'')||!/^\d{9,12}$/.test(auth||''))return null;
  const age=Math.floor(now/1000)-Number(auth);if(age< -60||age>AUTH_MAX)return null;
  params.delete('hash');
  const data=[...params].sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0).map(([k,v])=>k+'='+v).join('\n');
  const secret=await hmac('WebAppData',token);
  const key=await crypto.subtle.importKey('raw',secret,{name:'HMAC',hash:'SHA-256'},false,['verify']);
  const bytes=Uint8Array.from(hash.match(/../g),x=>parseInt(x,16));
  if(!await crypto.subtle.verify('HMAC',key,bytes,encoder.encode(data)))return null;
  const u=JSON.parse(params.get('user')||'null');
  if(!idOk(u?.id)||u.is_bot===true)return null;
  const name=[u.first_name,u.last_name].filter(x=>typeof x==='string').join(' ').replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,100);
  return {id:u.id,name:name||'Telegram',canWrite:u.allows_write_to_pm===true,lang:langOf(u.language_code)};
 }catch{return null}
}
const raceKey=k=>typeof k==='string'&&/^\d{4}:[1-9]\d?$/.test(k)&&Number(k.slice(0,4))>=1950&&Number(k.slice(0,4))<=2100&&Number(k.split(':')[1])<=40;
const followKey=k=>typeof k==='string'&&/^(drivers|teams):[a-z0-9-]{1,90}$/.test(k);
function listOf(value,validator,max){
 if(!Array.isArray(value)||value.length>max||value.some(k=>!validator(k)))return null;
 return [...new Set(value)].sort();
}
export function cleanProfile(p){
 if(!p||typeof p!=='object'||Array.isArray(p)||!p.prefs)return null;
 const {theme,language,haptics,spoilers}=p.prefs;
 if(!['auto','light','dark'].includes(theme)||!['ru','uk','en'].includes(language)||typeof haptics!=='boolean'||typeof spoilers!=='boolean')return null;
 const favorites=listOf(p.favorites,raceKey,1600),follows=listOf(p.follows,followKey,1300);if(!favorites||!follows)return null;
 return {prefs:{theme,language,haptics,spoilers},favorites,follows};
}
const normalizeName=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
// Draft: only subscriptions explicitly saved by a supporting client opt in.
function referenceId(r){
 const raw=String(r.Circuit?.circuitId||'').trim().toLowerCase();
 const aliases={algarve:'portimao',istanbul_park:'istanbul',madrid:'madring',las_vegas:'vegas',lusail:'losail'};
 const venue=Object.hasOwn(aliases,raw)?aliases[raw]:raw;
 const name=typeof r.raceName==='string'?r.raceName.normalize('NFC').trim().toLowerCase().replace(/\s+/g,' '):'';
 if(!name||!/^[-a-z0-9_]+$/.test(venue))return null;
 return r.season+':'+venue+':'+name;
}
function eventIndex(races){
 const rounds=new Map(),seen=new Set(),duplicates=new Set();
 for(const r of races){
  const key=r.season+':'+r.round,id=referenceId(r);
  if(seen.has(id))duplicates.add(id);
  seen.add(id);
  rounds.set(key,rounds.has(key)||r.cancelled===true||['Canceled','Cancelled'].includes(r.status)?null:id);
 }
 for(const [key,id] of rounds)if(duplicates.has(id))rounds.set(key,null);
 return rounds;
}
function cleanReminder(p){
 if(!p||!['ru','uk','en'].includes(p.lang)||![15,30,60].includes(p.lead)||!['all','race'].includes(p.mode)||typeof p.favoriteOnly!=='boolean'||typeof p.results!=='boolean')return null;
 const races=listOf(p.races,raceKey,1600);if(!races||p.favoriteOnly&&!races.length||!Array.isArray(p.people)||p.people.length>200)return null;
 const refs=p.eventRefs??[];
 if(!Array.isArray(refs)||refs.length>40||(!p.favoriteOnly&&refs.length))return null;
 const rounds=new Set(),ids=new Set();
 for(const ref of refs){
  if(!ref||typeof ref.round!=='string'||!races.includes(ref.round)||!ref.round.startsWith('2027:')||
    typeof ref.id!=='string'||!/^2027:[-a-z0-9_]{1,80}:[^\x00-\x1f\x7f]{1,160}$/u.test(ref.id)||
    rounds.has(ref.round)||ids.has(ref.id))return null;
  rounds.add(ref.round);ids.add(ref.id);
 }
 if(refs.length&&races.some(k=>k.startsWith('2027:')&&!rounds.has(k)))return null;
 const people=[];
 for(const x of p.people){
  if(!x||!followKey(x.key)||typeof x.name!=='string'||x.name.length>120||!normalizeName(x.name)||/[\u0000-\u001f\u007f]/.test(x.name))return null;
  if(!people.some(v=>v.key===x.key))people.push({key:x.key,name:x.name});
 }
 if(p.results&&!people.length)return null;
 return {eventRefs:refs.map(({round,id})=>({round,id})),lang:p.lang,lead:p.lead,mode:p.mode,favoriteOnly:p.favoriteOnly,races:p.favoriteOnly?races:[],results:p.results,people:p.results?people:[]};
}
export function resultLines(results,people){
 const driverNames=new Set(people.filter(x=>x.key.startsWith('drivers:')).map(x=>normalizeName(x.name)));
 const teamNames=new Set(people.filter(x=>x.key.startsWith('teams:')).map(x=>normalizeName(x.name)));
 const lines=[];
 for(const r of results||[]){
  const driver=[r.Driver?.givenName,r.Driver?.familyName].filter(v=>typeof v==='string').join(' ').slice(0,120),team=String(r.Constructor?.name||'').slice(0,120);
  if(!driver||!driverNames.has(normalizeName(driver))&&!teamNames.has(normalizeName(team)))continue;
  const pos=/^\d{1,2}$/.test(String(r.position))?'P'+r.position:'—',state=String(r.status||'').replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,50);
  lines.push(pos+' · '+driver+(team?' · '+team:'')+(state&&state!=='Finished'&&!/^\+\d+ Laps?$/.test(state)?' · '+state:''));
 }
 return [...new Set(lines)].slice(0,20);
}
async function boundedJSON(request){
 if(Number(request.headers.get('content-length'))>MAX_BODY||!request.body)return null;
 const reader=request.body.getReader(),decoder=new TextDecoder();let size=0,raw='';
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_BODY){await reader.cancel();return null}raw+=decoder.decode(value,{stream:true})}raw+=decoder.decode();return JSON.parse(raw)}catch{return null}
}
function cors(response){const headers=new Headers(response.headers);headers.set('access-control-allow-origin',APP_ORIGIN);headers.set('vary','Origin');return new Response(response.body,{status:response.status,headers})}
function apiError(error,status=400){return json({error},status)}
async function accountRequest(request,env,path){
 if(request.headers.get('origin')!==APP_ORIGIN)return apiError('origin_not_allowed',403);
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{'access-control-allow-origin':APP_ORIGIN,'access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'Content-Type','access-control-max-age':'600','vary':'Origin','cache-control':'no-store'}});
 if(request.method!=='POST')return cors(apiError('method_not_allowed',405));
 if(!tokenSet(env))return cors(apiError('unavailable',503));
 if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return cors(apiError('bad_request',400));
 const body=await boundedJSON(request);if(!body||typeof body!=='object'||Array.isArray(body))return cors(apiError('bad_request',400));
 const user=await verifyInitData(body.initData,env.BOT_TOKEN);if(!user)return cors(apiError('telegram_auth_invalid',401));
 let target,internal;
 if(path==='/api/profile'){
  if(!['get','save','delete'].includes(body.action))return cors(apiError('bad_action'));
  if(body.action!=='get'&&(!Number.isSafeInteger(body.revision)||body.revision<0))return cors(apiError('bad_revision'));
  const data=body.action==='save'?cleanProfile(body.data):null;if(body.action==='save'&&!data)return cors(apiError('bad_profile'));
  target=env.BOT_STATE.get(env.BOT_STATE.idFromName('race-control-profile-v1:'+user.id));
  internal={action:body.action,revision:body.revision,data};
 }else{
  if(!['get','save','disable'].includes(body.action))return cors(apiError('bad_action'));
  const data=body.action==='save'?cleanReminder(body.data):null;if(body.action==='save'&&!data)return cors(apiError('bad_reminders'));
  target=stub(env);internal={action:body.action,chat:user.id,canWrite:user.canWrite,data};
 }
 try{
  const response=await target.fetch('https://internal'+(path==='/api/profile'?'/profile':'/reminders'),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(internal)});
  const value=await response.json();return cors(json({...value,user:{id:String(user.id),name:user.name,canWrite:user.canWrite}},response.status));
 }catch{return cors(apiError('unavailable',503))}
}

export class RaceControlBot{
 constructor(ctx,env){this.env=env;this.sql=ctx.storage.sql;this.queue=Promise.resolve();this.sql.exec('CREATE TABLE IF NOT EXISTS subscriptions (chat INTEGER PRIMARY KEY, lang TEXT NOT NULL, lead INTEGER NOT NULL, mode TEXT NOT NULL)');this.sql.exec('CREATE TABLE IF NOT EXISTS deliveries (chat INTEGER NOT NULL, session TEXT NOT NULL, state TEXT NOT NULL, retry INTEGER NOT NULL, expiry INTEGER NOT NULL, PRIMARY KEY(chat,session))');this.sql.exec('CREATE TABLE IF NOT EXISTS updates (id INTEGER PRIMARY KEY, expiry INTEGER NOT NULL)');this.sql.exec('CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL)');this.sql.exec('CREATE TABLE IF NOT EXISTS notification_preferences (chat INTEGER PRIMARY KEY, favorite_only INTEGER NOT NULL, races TEXT NOT NULL, results INTEGER NOT NULL, people TEXT NOT NULL, since INTEGER NOT NULL)')}
 one(query,...args){return [...this.sql.exec(query,...args)][0]||null}
 get(key){const row=this.one('SELECT value FROM metadata WHERE key=?',key);try{return row?JSON.parse(row.value):null}catch{return null}}
 set(key,val){this.sql.exec('INSERT OR REPLACE INTO metadata(key,value) VALUES (?,?)',key,JSON.stringify(val))}
 sub(chat){return this.one('SELECT * FROM subscriptions WHERE chat=?',chat)}
 clearEventRefs(chat){this.sql.exec('DELETE FROM metadata WHERE key=?','event-filter:'+chat)}
 remove(chat){this.clearEventRefs(chat);this.sql.exec('DELETE FROM notification_preferences WHERE chat=?',chat);this.sql.exec('DELETE FROM subscriptions WHERE chat=?',chat);this.sql.exec('DELETE FROM deliveries WHERE chat=?',chat)}
 save(sub){this.sql.exec('INSERT OR REPLACE INTO subscriptions(chat,lang,lead,mode) VALUES (?,?,?,?)',sub.chat,sub.lang,sub.lead,sub.mode)}
 profileAction(body){
  const old=this.get('sync-profile')||{revision:0,data:null};
  if(body.action==='get')return json({profile:old});
  if(!Number.isSafeInteger(body.revision)||body.revision!==old.revision)return json({error:'conflict',profile:old},409);
  if(!['save','delete'].includes(body.action))return apiError('bad_action');
  const data=body.action==='save'?cleanProfile(body.data):null;if(body.action==='save'&&!data)return apiError('bad_profile');
  // Keep only a revision tombstone after deletion so an offline device cannot resurrect deleted data.
  const profile={revision:old.revision+1,data};this.set('sync-profile',profile);return json({profile});
 }
 reminderState(chat){
  const sub=this.sub(chat);if(!sub)return null;
  const p=this.one('SELECT * FROM notification_preferences WHERE chat=?',chat);
  return {lang:sub.lang,lead:sub.lead,mode:sub.mode,favoriteOnly:Boolean(p?.favorite_only),races:p?JSON.parse(p.races):[],results:Boolean(p?.results),people:p?JSON.parse(p.people):[]};
 }
 reminderAction(body,now){
  if(!idOk(body.chat))return apiError('bad_request');
  const chat=body.chat;
  if(body.action==='get')return json({eventFilters:1,reminders:this.reminderState(chat)});
  if(body.action==='disable'){this.remove(chat);return json({eventFilters:1,reminders:null})}
  if(body.action!=='save')return apiError('bad_action');
  const d=cleanReminder(body.data);if(!d)return apiError('bad_reminders');
  if(!this.sub(chat)&&!body.canWrite)return apiError('bot_permission_required',403);
  const previous=this.one('SELECT * FROM notification_preferences WHERE chat=?',chat);
  const people=JSON.stringify(d.people),since=previous?.results===1&&d.results&&previous.people===people?previous.since:now;
  this.save({chat,lang:d.lang,lead:d.lead,mode:d.mode});
  if(d.eventRefs.length)this.set('event-filter:'+chat,{rounds:JSON.stringify(d.races),ids:d.eventRefs.map(r=>r.id)});
  else this.clearEventRefs(chat);
  this.sql.exec('INSERT OR REPLACE INTO notification_preferences(chat,favorite_only,races,results,people,since) VALUES (?,?,?,?,?,?)',chat,d.favoriteOnly?1:0,JSON.stringify(d.races),d.results?1:0,people,since);
  return json({eventFilters:1,reminders:this.reminderState(chat)});
 }
 async publishedResults(s,now){
  const key='published:'+s.key,old=this.get(key);if(old&&now-old.time<(old.results?6*60:15)*MIN)return old.results;
  const [year,round]=s.key.split(':');if(!raceKey(year+':'+round))return null;
  let results=null;
  try{const response=await fetch(ENDPOINT+year+'/'+round+'/results.json?limit=100',{signal:AbortSignal.timeout(8000)});if(!response.ok)throw Error();
   const r=(await response.json()).MRData?.RaceTable?.Races?.find(x=>String(x.season)===year&&String(x.round)===round);
   if(Array.isArray(r?.Results)&&r.Results.some(x=>String(x.position)==='1'))results=r.Results.slice(0,100);
  }catch{}
  this.set(key,{time:now,results});return results;
 }
 async resultTick(races,now,budget){
  if(budget<=0||!this.one('SELECT chat FROM notification_preferences WHERE results=1 LIMIT 1'))return;
  const labels={ru:'Опубликованные результаты (избранное)',uk:'Опубліковані результати (обране)',en:'Published results (favorites)'};
  for(const s of sessions(races).filter(r=>r.code==='race'&&now-r.time>=135*MIN&&now-r.time<=2*DAY)){
   const key=s.key.replace(/:race$/,':results');
   const rows=[...this.sql.exec("SELECT s.chat,s.lang,p.people FROM subscriptions s JOIN notification_preferences p ON p.chat=s.chat LEFT JOIN deliveries d ON d.chat=s.chat AND d.session=? WHERE p.results=1 AND p.since<=? AND (d.chat IS NULL OR (d.state='retry' AND d.retry<=?)) ORDER BY s.chat LIMIT 100",key,s.time,now)];
   if(!rows.length)continue;
   const results=await this.publishedResults(s,now);if(!results)continue;
   for(const row of rows){
    const lines=resultLines(results,JSON.parse(row.people)),lang=langOf(row.lang);
    if(!lines.length){this.sql.exec('INSERT OR REPLACE INTO deliveries(chat,session,state,retry,expiry) VALUES (?,?,?,?,?)',row.chat,key,'skipped',0,now+3*DAY);continue}
    const result=await send(this.env,row.chat,'🏁 '+labels[lang]+'\n'+s.race+'\n'+lines.join('\n'),lang);budget--;
    if(result.code===403)this.remove(row.chat);
    else this.sql.exec('INSERT OR REPLACE INTO deliveries(chat,session,state,retry,expiry) VALUES (?,?,?,?,?)',row.chat,key,result.ok||result.code===400?'sent':'retry',now+5*MIN,now+3*DAY);
    if(result.code===429||budget<=0)return;
   }
  }
  // Drop expired race-result caches, and never retain personal data in results payloads.
  for(const row of this.sql.exec("SELECT key,value FROM metadata WHERE key LIKE 'published:%'")){try{if(now-JSON.parse(row.value).time>3*DAY)this.sql.exec('DELETE FROM metadata WHERE key=?',row.key)}catch{}}
 }
 async setup(now,force=false){
  const env=this.env,url=webhookUrl(env.WORKER_ORIGIN);
  if(!tokenSet(env)||!url){this.set('setup',{status:'configuration_required',checked:now});return false}
  const signature=await secretFor(env.BOT_TOKEN);
  const old=this.get('setup');
  if(!force&&old?.status==='ready'&&old.signature===signature&&old.url===url&&now-old.checked<60*MIN)return true;
  const fail=state=>{this.set('setup',{status:state,checked:now,signature,url});return false};
  const me=await api(env,'getMe');
  if(!me.ok)return fail(me.code===401?'invalid_token':'telegram_unavailable_or_invalid_token');
  if(String(me.result?.username||'').toLowerCase()!==BOT)return fail('wrong_bot');
  const info=await api(env,'getWebhookInfo');
  if(!info.ok)return fail('telegram_unavailable');
  if(info.result?.url&&info.result.url!==url)return fail('existing_webhook_not_changed');
  if(info.result?.url!==url||old?.signature!==signature||old?.url!==url){
   const registered=await api(env,'setWebhook',{url,secret_token:signature,allowed_updates:['message'],drop_pending_updates:false,max_connections:5});
   if(!registered.ok)return fail('webhook_registration_failed');
   const check=await api(env,'getWebhookInfo');if(!check.ok||check.result?.url!==url)return fail('webhook_verification_failed');
  }
  let menu=old?.menus===true&&old?.signature===signature;
  if(!menu){const commands=await api(env,'setMyCommands',{commands:COMMANDS,scope:{type:'all_private_chats'}});const existing=await api(env,'getChatMenuButton');let button=existing.ok;if(existing.ok&&['default','commands'].includes(existing.result?.type)){button=(await api(env,'setChatMenuButton',{menu_button:{type:'web_app',text:'Race Control',web_app:{url:APP}}})).ok;}menu=Boolean(commands.ok&&button)}
  this.set('setup',{status:'ready',checked:now,signature,url,menus:menu});return true;
 }
 async schedule(now){
  const year=new Date(now).getUTCFullYear();let result=[],fresh=0;
  for(const y of [year,year+1]){
   const key='schedule:'+y,old=this.get(key);
   if(old&&now-old.time<5*MIN){result.push(...old.races);fresh++;continue}
   try{const response=await fetch(ENDPOINT+y+'.json?limit=100',{signal:AbortSignal.timeout(8000)});if(!response.ok)throw Error();const data=(await response.json()).MRData?.RaceTable?.Races;if(!Array.isArray(data))throw Error();this.set(key,{time:now,races:data});result.push(...data);fresh++}catch{if(old&&now-old.time<30*MIN){result.push(...old.races);fresh++}}
  }
  return {races:result,available:fresh>0};
 }
 async handleUpdate(update,now){
  const m=update?.message;if(!idOk(update?.update_id)||!m||m.chat?.type!=='private'||!idOk(m.chat.id)||m.from?.id!==m.chat.id||typeof m.text!=='string'||m.text.length>128)return reply('OK');
  if(this.one('SELECT id FROM updates WHERE id=?',update.update_id))return reply('OK');
  const [raw,...args]=m.text.trim().split(/\s+/),parts=raw.toLowerCase().split('@');if(parts[1]&&parts[1]!==BOT)return reply('OK');const cmd=parts[0];
  const chat=m.chat.id;let sub=this.sub(chat),lang=langOf(sub?.lang||m.from.language_code),t=TEXT[lang],answer='';
  if(cmd==='/start'||cmd==='/help')answer=t.start;
  else if(cmd==='/subscribe'){if(!sub){sub={chat,lang,lead:30,mode:'all'};this.save(sub)}answer=t.on+'\n'+status(sub,t)}
  else if(cmd==='/stop'){this.remove(chat);answer=t.off}
  else if(cmd==='/status')answer=status(sub,t);
  else if(cmd==='/when'){if(!sub)answer=t.not;else if(!['15','30','60'].includes(args[0]))answer=t.how;else{this.save({...sub,lead:Number(args[0])});answer=t.saved+' '+status(this.sub(chat),t)}}
  else if(cmd==='/race'||cmd==='/all'){if(!sub)answer=t.not;else{this.save({...sub,mode:cmd.slice(1)});answer=t.saved+' '+status(this.sub(chat),t)}}
  else if(cmd==='/lang'){if(!sub)answer=t.not;else if(!Object.hasOwn(TEXT,args[0]))answer=t.language;else{lang=args[0];t=TEXT[lang];this.save({...sub,lang});answer=t.saved+' '+status(this.sub(chat),t)}}
  else if(cmd==='/next'){const data=await this.schedule(now),s=sessions(data.races).find(x=>x.time>=now);answer=s?t.next+'\n'+sessionText(s,lang):data.available?t.none:t.offline}
  else return reply('OK');
  const result=await send(this.env,chat,answer,lang);
  if(result.code===403)this.remove(chat);
  if(!result.ok&&result.code!==403&&result.code!==400)return reply('Retry',503);
  this.sql.exec('INSERT OR IGNORE INTO updates(id,expiry) VALUES (?,?)',update.update_id,now+2*DAY);return reply('OK');
 }
 async health(now){
  const configured=tokenSet(this.env)&&!!webhookUrl(this.env.WORKER_ORIGIN);
  const saved=this.get('setup'),last=this.get('last_tick');
  let status='configuration_required';
  if(configured){
   const signature=await secretFor(this.env.BOT_TOKEN);
   status=saved?.signature===signature&&saved.url===webhookUrl(this.env.WORKER_ORIGIN)?saved.status:'waiting_for_cron';
   if(status==='ready'&&now-saved.checked>75*MIN)status='verification_stale';
  }
  return {service:'Race Control bot',version:VERSION,profileSync:true,status,scheduler:!Number.isFinite(last)?'waiting':now-last>15*MIN?'stale':'running'};
 }
 async tick(now){
  this.set('last_tick',now);
  this.sql.exec('DELETE FROM updates WHERE expiry<?',now);this.sql.exec('DELETE FROM deliveries WHERE expiry<?',now);
  if(!await this.setup(now))return;
  if(!this.one('SELECT chat FROM subscriptions LIMIT 1'))return;
  const data=await this.schedule(now);if(!data.available)return;
  let budget=20;
  const index=eventIndex(data.races);
  for(const s of dueSessions(data.races,now,60)){
   const lead=Math.max(0,Math.ceil((s.time-now)/MIN));
   const round=s.key.split(':').slice(0,2).join(':'),event=index.get(round);
   const eventKey=event?'event:'+event+':'+s.code:null;
   // A moved round must not redirect an event subscription to its replacement.
   // Match and deduplicate before LIMIT so an unrelated fan cannot starve the queue.
   const rows=[...this.sql.exec(`SELECT s.*
    FROM subscriptions s LEFT JOIN notification_preferences p ON p.chat=s.chat
    LEFT JOIN metadata f ON f.key='event-filter:'||s.chat AND p.favorite_only=1 AND ? LIKE '2027:%'
      AND json_extract(f.value,'$.rounds')=p.races

    WHERE s.lead>=? AND (s.mode='all' OR ?='race')
      AND (p.chat IS NULL OR p.favorite_only=0
        OR (f.key IS NULL AND EXISTS (SELECT 1 FROM json_each(p.races) WHERE value=?))
        OR (f.key IS NOT NULL AND EXISTS (SELECT 1 FROM json_each(f.value,'$.ids') WHERE value=?)))
      AND NOT EXISTS (SELECT 1 FROM deliveries d WHERE d.chat=s.chat AND d.session IN (?,?) AND (d.state!='retry' OR d.retry>?))
    ORDER BY s.chat LIMIT ?`,round,lead,s.code,round,event||null,s.key,eventKey,now,budget)];
   for(const sub of rows){
    // Reserve both aliases synchronously before yielding. A stale batch can overlap another tick.
    if(this.one("SELECT 1 FROM deliveries WHERE chat=? AND session IN (?,?) AND (state!='retry' OR retry>?)",sub.chat,s.key,eventKey,now))continue;
    const keys=eventKey?[s.key,eventKey]:[s.key];
    const record=state=>this.sql.exec('INSERT OR REPLACE INTO deliveries(chat,session,state,retry,expiry) VALUES '+keys.map(()=>'(?,?,?,?,?)').join(','),
      ...keys.flatMap(key=>[sub.chat,key,state,now+5*MIN,now+2*DAY]));
    record('pending');
    const lang=langOf(sub.lang),t=TEXT[lang],result=await send(this.env,sub.chat,`🏁 ${s.time>now?t.reminder:t.late}\n${sessionText(s,lang)}`,lang);budget--;
    if(result.code===403)this.remove(sub.chat);
    else record(result.ok||result.code===400?'sent':result.code?'retry':'unknown');
    if(result.code===429||budget<=0)return;
   }
  }
  await this.resultTick(data.races,now,budget);
 }
 async fetch(request){
  // Serialize asynchronous operations in this object so overlapping cron/webhook calls cannot double-send.
  const operation=this.queue.then(async()=>{
   const path=new URL(request.url).pathname,now=Date.now();
   if(path==='/health')return json(await this.health(now));
   if(request.method!=='POST')return reply('Not found',404);
   if(path==='/tick'){await this.tick(now);return reply('OK')}
   if(path==='/setup'){await this.setup(now,true);return json(await this.health(now))}
   if(path==='/update'){return await this.handleUpdate(await request.json(),now)}
   if(path==='/profile')return this.profileAction(await request.json());
   if(path==='/reminders')return this.reminderAction(await request.json(),now);
   return reply('Not found',404);
  });this.queue=operation.catch(()=>{});try{return await operation}catch{return reply('Temporary failure',503)}
 }
}
function stub(env){return env.BOT_STATE.get(env.BOT_STATE.idFromName('race-control-bot-v1'))}
export default {
 async fetch(request,env){
  const path=new URL(request.url).pathname;
  if(path==='/api/profile'||path==='/api/reminders')return accountRequest(request,env,path);
  if(request.method==='GET'&&(path==='/'||path==='/health')){
   const upstream=await stub(env).fetch('https://internal/health');
   const headers=new Headers(upstream.headers);headers.set('access-control-allow-origin',APP_ORIGIN);
   return new Response(upstream.body,{status:upstream.status,headers});
  }
  // Optional owner-only setup, disabled unless a separate high-entropy secret is bound.
  if(request.method==='POST'&&path==='/setup'){
   if(typeof env.SETUP_KEY!=='string'||!/^[a-f0-9]{64}$/.test(env.SETUP_KEY)||!equal(request.headers.get('Authorization'),'Bearer '+env.SETUP_KEY))return reply('Forbidden',403);
   return stub(env).fetch('https://internal/setup',{method:'POST'});
  }
  if(request.method!=='POST'||path!=='/telegram')return reply('Not found',404);
  if(!tokenSet(env)||!webhookUrl(env.WORKER_ORIGIN))return reply('Not configured',503);
  const provided=request.headers.get('X-Telegram-Bot-Api-Secret-Token');if(!equal(provided,await secretFor(env.BOT_TOKEN)))return reply('Forbidden',403);
  if(Number(request.headers.get('content-length'))>65536)return reply('Too large',413);
  const body=await request.text();if(body.length>65536)return reply('Too large',413);
  try{JSON.parse(body)}catch{return reply('Bad request',400)}
  return stub(env).fetch('https://internal/update',{method:'POST',body,headers:{'content-type':'application/json'}});
 },
 scheduled(_event,env,ctx){ctx.waitUntil(stub(env).fetch('https://internal/tick',{method:'POST'}).then(r=>{if(!r.ok)throw Error('Reminder service temporarily unavailable')}))}
};
