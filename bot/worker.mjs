/** Race Control Telegram bot. No credentials or personal data in GitHub. */
const APP="https://redsanta246.github.io/f1-miniapp/";
const BOT="formula_one_app_bot";
const APP_ORIGIN=new URL(APP).origin;
const VERSION='3.2';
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
export class RaceControlBot{
 constructor(ctx,env){this.env=env;this.sql=ctx.storage.sql;this.queue=Promise.resolve();this.sql.exec('CREATE TABLE IF NOT EXISTS subscriptions (chat INTEGER PRIMARY KEY, lang TEXT NOT NULL, lead INTEGER NOT NULL, mode TEXT NOT NULL)');this.sql.exec('CREATE TABLE IF NOT EXISTS deliveries (chat INTEGER NOT NULL, session TEXT NOT NULL, state TEXT NOT NULL, retry INTEGER NOT NULL, expiry INTEGER NOT NULL, PRIMARY KEY(chat,session))');this.sql.exec('CREATE TABLE IF NOT EXISTS updates (id INTEGER PRIMARY KEY, expiry INTEGER NOT NULL)');this.sql.exec('CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL)')}
 one(query,...args){return [...this.sql.exec(query,...args)][0]||null}
 get(key){const row=this.one('SELECT value FROM metadata WHERE key=?',key);try{return row?JSON.parse(row.value):null}catch{return null}}
 set(key,val){this.sql.exec('INSERT OR REPLACE INTO metadata(key,value) VALUES (?,?)',key,JSON.stringify(val))}
 sub(chat){return this.one('SELECT * FROM subscriptions WHERE chat=?',chat)}
 remove(chat){this.sql.exec('DELETE FROM subscriptions WHERE chat=?',chat);this.sql.exec('DELETE FROM deliveries WHERE chat=?',chat)}
 save(sub){this.sql.exec('INSERT OR REPLACE INTO subscriptions(chat,lang,lead,mode) VALUES (?,?,?,?)',sub.chat,sub.lang,sub.lead,sub.mode)}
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
  return {service:'Race Control bot',version:VERSION,status,scheduler:!Number.isFinite(last)?'waiting':now-last>15*MIN?'stale':'running'};
 }
 async tick(now){
  this.set('last_tick',now);
  this.sql.exec('DELETE FROM updates WHERE expiry<?',now);this.sql.exec('DELETE FROM deliveries WHERE expiry<?',now);
  if(!await this.setup(now))return;
  if(!this.one('SELECT chat FROM subscriptions LIMIT 1'))return;
  const data=await this.schedule(now);if(!data.available)return;
  let budget=20;
  for(const s of dueSessions(data.races,now,60)){
   const lead=Math.max(0,Math.ceil((s.time-now)/MIN));
   const rows=[...this.sql.exec("SELECT s.* FROM subscriptions s LEFT JOIN deliveries d ON d.chat=s.chat AND d.session=? WHERE s.lead>=? AND (s.mode='all' OR ?='race') AND (d.chat IS NULL OR (d.state='retry' AND d.retry<=?)) ORDER BY s.chat LIMIT ?",s.key,lead,s.code,now,budget)];
   for(const sub of rows){
    const lang=langOf(sub.lang),t=TEXT[lang],result=await send(this.env,sub.chat,`🏁 ${s.time>now?t.reminder:t.late}\n${sessionText(s,lang)}`,lang);budget--;
    if(result.code===403){this.remove(sub.chat)}else{this.sql.exec('INSERT OR REPLACE INTO deliveries(chat,session,state,retry,expiry) VALUES (?,?,?,?,?)',sub.chat,s.key,result.ok||result.code===400?'sent':'retry',now+5*MIN,now+2*DAY)}
    if(result.code===429||budget<=0)return;
   }
  }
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
   return reply('Not found',404);
  });this.queue=operation.catch(()=>{});try{return await operation}catch{return reply('Temporary failure',503)}
 }
}
function stub(env){return env.BOT_STATE.get(env.BOT_STATE.idFromName('race-control-bot-v1'))}
export default {
 async fetch(request,env){
  const path=new URL(request.url).pathname;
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
