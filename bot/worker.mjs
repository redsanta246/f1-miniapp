/**
 * Optional Telegram reminder service for Cloudflare Workers.
 * Secrets are never part of the Mini App or Git repository.
 * Bind RC_SUBSCRIPTIONS (KV), set BOT_TOKEN and WEBHOOK_SECRET.
 * Commands in private chat only: /start, /subscribe, /stop, /status.
 * Scheduled handler sends one notification per user/session if due.
 */
const TYPES={FirstPractice:"Practice 1",SecondPractice:"Practice 2",ThirdPractice:"Practice 3",SprintQualifying:"Sprint qualifying",SprintShootout:"Sprint qualifying",Sprint:"Sprint",Qualifying:"Qualifying"};
const ENDPOINT="https://api.jolpi.ca/ergast/f1/";
const WINDOW=30*60*1000, LATE=5*60*1000;
const idOk=id=>Number.isSafeInteger(id)&&id>0;
export function dueSessions(races,now=Date.now()){
  const seen=new Set(),out=[];
  for(const r of races){
    if(!/^\d{4}$/.test(String(r.season))||!/^\d+$/.test(String(r.round)))continue;
    for(const [kind,name] of [...Object.entries(TYPES),["Race","Race"]]){
      const session=kind==="Race"?r:r[kind];
      if(!session?.date||!/^\d{4}-\d{2}-\d{2}$/.test(session.date)||!/^\d{2}:\d{2}(?::\d{2})?Z$/.test(session.time||""))continue;
      const time=Date.parse(session.date+"T"+session.time), delta=time-now;
      if(!Number.isFinite(time)||delta>WINDOW||delta< -LATE)continue;
      const key=r.season+":"+r.round+":"+time+":"+name;
      if(seen.has(key))continue;seen.add(key);
      out.push({key,name,race:String(r.raceName||"Grand Prix"),time});
    }
  }
  return out.sort((a,b)=>a.time-b.time);
}
const reply=(text,status=200)=>new Response(text,{status,headers:{"content-type":"text/plain; charset=utf-8"}});
async function telegram(env,chat,text){
  const result=await fetch("https://api.telegram.org/bot"+env.BOT_TOKEN+"/sendMessage",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({chat_id:chat,text,disable_web_page_preview:true})});
  if(result.status===403)return "blocked";
  return result.ok&&((await result.json()).ok)?"ok":"retry";
}
function config(env){return Boolean(env.BOT_TOKEN&&env.WEBHOOK_SECRET&&env.RC_SUBSCRIPTIONS)}
async function webhook(request,env){
  if(!config(env))return reply("Not configured",503);
  if(request.method!=="POST"||new URL(request.url).pathname!=="/telegram")return reply("Not found",404);
  if(request.headers.get("X-Telegram-Bot-Api-Secret-Token")!==env.WEBHOOK_SECRET)return reply("Forbidden",403);
  let update;try{update=await request.json()}catch(_){return reply("Bad request",400)}
  const m=update.message;
  if(!m||m.chat?.type!=="private"||!idOk(m.chat.id)||m.from?.id!==m.chat.id||typeof m.text!=="string")return reply("OK");
  const chat=m.chat.id,key="sub:"+chat,cmd=m.text.split(/\s+/)[0].split("@")[0].toLowerCase();
  if(cmd==="/start"){
    await telegram(env,chat,"Race Control 🏁\n/subscribe — enable reminders 30 minutes before a session\n/stop — unsubscribe and remove your chat ID\n/status — check your subscription. Notifications may be delayed by scheduling.");
  }else if(cmd==="/subscribe"){
    await env.RC_SUBSCRIPTIONS.put(key,"1");
    await telegram(env,chat,"Subscribed to Formula 1 session reminders. /stop to unsubscribe.");
  }else if(cmd==="/stop"){
    await env.RC_SUBSCRIPTIONS.delete(key);
    await telegram(env,chat,"Unsubscribed. Your subscription chat ID was removed.");
  }else if(cmd==="/status"){
    await telegram(env,chat,(await env.RC_SUBSCRIPTIONS.get(key))?"Reminders enabled. /stop to unsubscribe.":"Reminders disabled. /subscribe to enable.");
  }
  return reply("OK");
}
async function scheduled(env,now){
  if(!config(env))return;
  const year=new Date(now).getUTCFullYear();
  const results=await Promise.allSettled([year,year+1].map(async y=>{
    const response=await fetch(ENDPOINT+y+".json?limit=100");if(!response.ok)throw new Error("Schedule unavailable");
    return (await response.json()).MRData?.RaceTable?.Races||[];
  }));
  const races=results.flatMap(r=>r.status==="fulfilled"?r.value:[]);
  const due=dueSessions(races,now);if(!due.length)return;
  let cursor;
  do {
    const list=await env.RC_SUBSCRIPTIONS.list({prefix:"sub:",limit:100,cursor});
    for(const sub of list.keys){
      const chat=Number(sub.name.slice(4));if(!idOk(chat)||!await env.RC_SUBSCRIPTIONS.get(sub.name))continue;
      for(const session of due){
        const sent="sent:"+chat+":"+session.key;
        if(await env.RC_SUBSCRIPTIONS.get(sent))continue;
        const stamp=new Intl.DateTimeFormat("en-GB",{dateStyle:"medium",timeStyle:"short",timeZone:"Europe/Kyiv"}).format(new Date(session.time));
        const result=await telegram(env,chat,"🏁 "+session.race+" · "+session.name+"\n"+stamp+" (Kyiv)\nRace Control");
        if(result==="ok")await env.RC_SUBSCRIPTIONS.put(sent,"1",{expirationTtl:86400});
        if(result==="blocked"){await env.RC_SUBSCRIPTIONS.delete(sub.name);break}
      }
    }
    cursor=list.list_complete?undefined:list.cursor;
  }while(cursor);
}
export default {fetch:webhook,scheduled(event,env,ctx){ctx.waitUntil(scheduled(env,event.scheduledTime||Date.now()))}};
