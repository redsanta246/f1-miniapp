import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import worker,{RaceControlBot,secretFor,webhookUrl,sessions,dueSessions} from '../bot/worker.mjs';
const db=new DatabaseSync(':memory:');
const env={BOT_TOKEN:'12345:fake_test_token_not_a_real_key',WORKER_ORIGIN:'https://race-control-bot.test.workers.dev'};
const sql={exec(query,...bindings){const stmt=db.prepare(query);return /^SELECT/i.test(query)?stmt.all(...bindings):(stmt.run(...bindings),[])}};
const bot=new RaceControlBot({storage:{sql}},env);
env.BOT_STATE={idFromName:x=>x,get:()=>({fetch:(url,init)=>bot.fetch(new Request(url,init))})};
const token=await secretFor(env.BOT_TOKEN);
const now=Date.UTC(2027,2,1,12),year=2027;
assert.equal(webhookUrl(env.WORKER_ORIGIN),env.WORKER_ORIGIN+'/telegram');
assert.equal(webhookUrl('https://evil.example/'),'');
assert.equal(token.length,64);
let webhook='https://unrelated.example/webhook',username='Formula_one_app_bot',menu={type:'web_app',text:'Original',web_app:{url:'https://example.com/'}},calls=[],sent=[],failChat=0,failCode=0;
const date=(t)=>new Date(t).toISOString().slice(0,10),time=(t)=>new Date(t).toISOString().slice(11,19)+'Z';
const event=(round,start,other={})=>({season:String(year),round:String(round),raceName:'Test Grand Prix',date:date(start),time:time(start),...other});
const race=event(1,now+25*60e3,{FirstPractice:{date:date(now+10*60e3),time:time(now+10*60e3)},SprintQualifying:{date:date(now+50*60e3),time:time(now+50*60e3)},SprintShootout:{date:date(now+50*60e3),time:time(now+50*60e3)}});
let fixtures=[race];
globalThis.fetch=async(url,options)=>{
 if(url.startsWith('https://api.jolpi.ca/'))return Response.json({MRData:{RaceTable:{Races:url.includes('/2027.')?fixtures:[]}}});
 assert(url.startsWith('https://api.telegram.org/bot'));const method=url.split('/').at(-1),p=JSON.parse(options.body);calls.push(method);
 if(method==='getMe')return Response.json({ok:true,result:{username}});
 if(method==='getWebhookInfo')return Response.json({ok:true,result:{url:webhook}});
 if(method==='setWebhook'){assert.equal(p.secret_token,token);assert.equal(p.drop_pending_updates,false);webhook=p.url;return Response.json({ok:true,result:true})}
 if(method==='getChatMenuButton')return Response.json({ok:true,result:menu});
 if(method==='setChatMenuButton'){menu=p.menu_button;return Response.json({ok:true,result:true})}
 if(method==='setMyCommands')return Response.json({ok:true,result:true});
 if(method==='sendMessage'){if(p.chat_id===failChat)return Response.json({ok:false,error_code:failCode},{status:failCode||500});sent.push(p);return Response.json({ok:true,result:{message_id:sent.length}})}
 throw Error('Unexpected request '+method)
};
assert.equal(sessions([race]).length,3);assert.equal(dueSessions([race],now,15).length,1);assert.equal(dueSessions([race],now,30).length,2);assert.equal(dueSessions([race],now,60).length,3);
assert.equal(sessions([{...race,date:'2027-02-30',FirstPractice:null,SprintQualifying:null,SprintShootout:null}]).length,0);
assert.equal(await bot.setup(now),false);assert.equal(bot.get('setup').status,'existing_webhook_not_changed');assert(!calls.includes('setWebhook'));
webhook='';username='wrong_bot';assert.equal(await bot.setup(now),false);assert.equal(bot.get('setup').status,'wrong_bot');assert(!calls.includes('setWebhook'));
username='Formula_one_app_bot';assert.equal(await bot.setup(now),true);assert.equal(webhook,env.WORKER_ORIGIN+'/telegram');assert.equal(menu.text,'Original');assert(!calls.includes('setChatMenuButton'));
const health=await worker.fetch(new Request(env.WORKER_ORIGIN+'/health'),env);assert.equal(health.headers.get('access-control-allow-origin'),'https://redsanta246.github.io');const healthData=await health.json();assert.equal(healthData.status,'ready');assert.equal(healthData.scheduler,'waiting');assert.equal(healthData.version,'3.2');assert(!JSON.stringify(healthData).includes(env.BOT_TOKEN));
assert.equal((await bot.health(now+76*60e3)).status,'verification_stale');
const original=env.BOT_TOKEN;env.BOT_TOKEN='12345:other_fake_test_token_just_for_tests';assert.equal((await bot.health(now)).status,'waiting_for_cron');env.BOT_TOKEN=original;
const savedSetup=bot.get('setup');bot.set('setup',{status:'configuration_required',checked:now});assert.equal((await bot.health(now)).status,'waiting_for_cron');bot.set('setup',savedSetup);
assert.equal((await worker.fetch(new Request(env.WORKER_ORIGIN+'/setup',{method:'POST'}),env)).status,403);
env.SETUP_KEY='a'.repeat(64);assert.equal((await worker.fetch(new Request(env.WORKER_ORIGIN+'/setup',{method:'POST',headers:{Authorization:'Bearer wrong'}}),env)).status,403);
assert.equal((await (await worker.fetch(new Request(env.WORKER_ORIGIN+'/setup',{method:'POST',headers:{Authorization:'Bearer '+env.SETUP_KEY}}),env)).json()).status,'ready');delete env.SETUP_KEY;
assert.equal((await worker.fetch(new Request(env.WORKER_ORIGIN+'/setup',{method:'POST',headers:{Authorization:'Bearer '+'a'.repeat(64)}}),env)).status,403);

const bad=await worker.fetch(new Request(webhook,{method:'POST',body:'{}'}),env);assert.equal(bad.status,403);
const invalid=await worker.fetch(new Request(webhook,{method:'POST',headers:{'X-Telegram-Bot-Api-Secret-Token':token},body:'bad'}),env);assert.equal(invalid.status,400);
let seq=1;
const update=(chat,text,lang='ru',type='private')=>({update_id:seq++,message:{chat:{id:chat,type},from:{id:chat,language_code:lang},text}});
const command=(chat,text,lang='ru',type='private')=>bot.handleUpdate(update(chat,text,lang,type),now);
assert.equal((await command(1,'/start reminders')).status,200);assert.equal(bot.sub(1),null);assert(sent.at(-1).text.includes('/subscribe'));
await command(2,'/subscribe','uk','group');assert.equal(bot.sub(2),null);
await command(1,'/subscribe');assert.equal(bot.sub(1).lead,30);
await command(2,'/subscribe','uk');await command(2,'/race');await command(2,'/when 60');assert.equal(bot.sub(2).mode,'race');assert.equal(bot.sub(2).lead,60);
await command(3,'/subscribe','en');await command(3,'/when 15');
await command(1,'/lang uk');assert.equal(bot.sub(1).lang,'uk');await command(1,'/when 99');assert.equal(bot.sub(1).lead,30);
const dupe=update(1,'/status');await bot.handleUpdate(dupe,now);const before=sent.length;await bot.handleUpdate(dupe,now);assert.equal(sent.length,before);
await command(1,'/next');assert(sent.at(-1).text.includes('Практика 1'));
sent=[];await bot.tick(now);assert.equal((await bot.health(now)).scheduler,'running');assert.equal((await bot.health(now+16*60e3)).scheduler,'stale');assert.equal(sent.filter(x=>x.chat_id===1).length,2);assert.equal(sent.filter(x=>x.chat_id===2).length,1);assert.equal(sent.filter(x=>x.chat_id===3).length,1);assert(sent.find(x=>x.chat_id===2).text.includes('Гонка'));
await bot.tick(now);assert.equal(sent.length,4);
await command(1,'/stop');assert.equal(bot.sub(1),null);assert.equal(bot.one('SELECT chat FROM deliveries WHERE chat=?',1),null);
await command(4,'/subscribe','en');failChat=4;failCode=403;await bot.tick(now+60e3);assert.equal(bot.sub(4),null);
await command(5,'/subscribe','en');failChat=5;failCode=500;await bot.tick(now+60e3);assert.equal(bot.one('SELECT state FROM deliveries WHERE chat=?',5).state,'retry');failChat=0;const count=sent.length;await bot.tick(now+6*60e3);assert(sent.length>count);assert.equal(bot.one('SELECT state FROM deliveries WHERE chat=?',5).state,'sent');
assert.equal((await worker.fetch(new Request(env.WORKER_ORIGIN+'/tick',{method:'POST'}),env)).status,404);
console.log('PASS: secure webhook registration, existing-webhook preservation, wrong bot rejected, private explicit opt-in, language, filters, lead time, next session, deduplication, retry, blocked-chat cleanup, unsubscribe, no public cron trigger');
