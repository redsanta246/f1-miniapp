// Local rehearsal only. No database path, external input or network transport.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {RaceControlBot,sessions} from '../bot/worker.mjs';
const db=new DatabaseSync(':memory:');
const sql={exec(query,...args){
 const q=db.prepare(query);
 if(/^SELECT/i.test(query))return q.all(...args);
 q.run(...args);return [];
}};
const sent=[];
globalThis.fetch=async(url,opts)=>{
 assert.match(String(url),/\/sendMessage$/);
 sent.push(JSON.parse(opts.body));
 return Response.json({ok:true,result:{message_id:sent.length}});
};
const env={BOT_TOKEN:'12345:synthetic_fixture_only_not_a_key'};
const bot=new RaceControlBot({storage:{sql}},env);
bot.setup=async()=>true;
const now=Date.UTC(2027,2,1,12);
const key='2027:fixture:fixture west';
const original='2027:9',moved='2027:11';
const event=(round,name='Fixture West')=>({season:'2027',round:String(round),raceName:name,
 Circuit:{circuitId:'fixture'},date:'2027-03-01',time:'12:15:00Z'});
const agenda=[event(9,'Fixture East'),event(11)];
bot.schedule=async()=>({available:true,races:agenda});
const pref={lang:'en',lead:30,mode:'race',favoriteOnly:true,races:[original],people:[],results:false};
const save=(chat,data)=>assert.equal(bot.reminderAction({chat,action:'save',canWrite:true,data},now).status,200);
const disable=chat=>assert.equal(bot.reminderAction({chat,action:'disable'},now).status,200);
const snapshot=()=>['subscriptions','notification_preferences','metadata','deliveries'].map(
 table=>sql.exec('SELECT * FROM '+table+' ORDER BY 1,2'));

// The historical binding is explicitly provided by the fixture. Neither
// a round number nor the current schedule proves the original intent.
function rehearse(schedule,confirmed,rollback=false,interrupt=false){
 const blocked=new Set(),plans=[];
 const current=schedule.filter(r=>r.raceName==='Fixture West'&&r.Circuit.circuitId==='fixture'&&r.season==='2027');
 if(current.length!==1)blocked.add('missing-or-repeated');
 else if(current[0].cancelled||current[0].status||sessions(current).length!==1||
   current[0].round!=='11'||schedule.filter(r=>r.round==='11').length!==1)blocked.add('unsafe-schedule');
 for(const sub of sql.exec('SELECT * FROM subscriptions')){
  const p=bot.reminderState(sub.chat);
  const ref=bot.get('event-filter:'+sub.chat);
  if(!p.favoriteOnly||p.results||p.mode!=='race'||p.races.length!==1||
     ![original,moved].includes(p.races[0])){blocked.add('unsupported-filter');continue}
  if(confirmed.get(sub.chat)!==key){blocked.add('unverified-binding');continue}
  if(ref&&(ref.rounds!==JSON.stringify(p.races)||ref.ids?.length!==1||ref.ids[0]!==key)){
   blocked.add('conflicting-reference');continue;
  }
  const aliases=[original+':race','event:'+key+':race',moved+':race'];
  const markers=sql.exec('SELECT * FROM deliveries WHERE chat=?',sub.chat);
  if(markers.some(m=>m.state!=='sent'||m.expiry<=now||!aliases.includes(m.session))||
     new Set(markers.map(m=>m.expiry)).size>1){blocked.add('unresolved-delivery');continue}
  plans.push({chat:sub.chat,p,aliases,marker:markers[0]});
 }
 if(blocked.size)return {applied:0,blocked:[...blocked].sort()};
 db.exec('BEGIN IMMEDIATE');
 try{
  for(const {chat,p,aliases,marker} of plans){
   // Simulate an explicitly confirmed re-save with numeric rollback support.
   save(chat,{...p,races:[moved],eventRefs:rollback?[]:[{round:moved,id:key}]});
   if(marker)for(const alias of aliases)sql.exec('INSERT OR IGNORE INTO deliveries VALUES (?,?,?,?,?)',
    chat,alias,marker.state,marker.retry,marker.expiry);
   if(interrupt)throw Error('fixture interruption');
  }
  db.exec('COMMIT');
 }catch(e){db.exec('ROLLBACK');throw e}
 return {applied:plans.length,blocked:[]};
}
const proof=new Map([[701,key],[702,key]]);
save(701,pref);save(702,pref);
sql.exec('INSERT INTO deliveries VALUES (?,?,?,?,?)',701,original+':race','sent',0,now+86400000);
const before=snapshot();
for(const [rows,bindings,reason] of [
 [agenda,new Map([[701,key]]),'unverified-binding'],
 [[event(9)],proof,'unsafe-schedule'],
 [[event(11),event(12)],proof,'missing-or-repeated'],
 [[event(11),event(11,'Fixture East')],proof,'unsafe-schedule'],
 [[{...event(11),cancelled:true}],proof,'unsafe-schedule'],
 [[{...event(11),time:null}],proof,'unsafe-schedule'],
 [[],proof,'missing-or-repeated']
]){
 const report=rehearse(rows,bindings);
 assert.deepEqual(report,{applied:0,blocked:[reason]});
 assert.deepEqual(snapshot(),before);
 console.log('HOLD',report);
}
for(const state of ['unknown','pending','retry']){
 sql.exec('UPDATE deliveries SET state=?',state);
 const prior=snapshot();
 assert.deepEqual(rehearse(agenda,proof).blocked,['unresolved-delivery']);
 assert.deepEqual(snapshot(),prior);
}
sql.exec("UPDATE deliveries SET state='sent'");
assert.throws(()=>rehearse(agenda,proof,false,true),/interruption/);
assert.deepEqual(snapshot(),before);
assert.equal(rehearse(agenda,proof).applied,2);
const migrated=snapshot();
rehearse(agenda,proof);
assert.deepEqual(snapshot(),migrated);
assert.deepEqual(migrated[0],before[0]);
await Promise.all([bot.tick(now),bot.tick(now)]);
assert.deepEqual(sent.map(x=>x.chat_id),[702]);
assert.match(sent[0].text,/Fixture West/);
assert.equal(rehearse(agenda,proof,true).applied,2);
const reverted=snapshot();
assert.deepEqual(reverted[0],before[0]);
rehearse(agenda,proof,true);
assert.deepEqual(snapshot(),reverted);
if(process.env.BASELINE_WORKER){
 const {RaceControlBot:Baseline}=await import(process.env.BASELINE_WORKER);
 const old=new Baseline({storage:{sql}},env);
 old.setup=bot.setup;old.schedule=bot.schedule;
 await old.tick(now);
 assert.equal(sent.length,1);
 console.log('PASS: numeric worker after rollback');
}
disable(702);disable(702);
rehearse(agenda,proof);
await bot.tick(now);
assert.equal(sent.length,1);
assert.equal(bot.reminderState(702),null);
assert.ok(!bot.get('event-filter:702'));
disable(701);
console.log('PASS: confirmed move, atomic abort, idempotent replay, opt-out and alias bridge');

// UTC determines eligibility. Kyiv civil time is presentation only.
for(const [day,utc,local] of [
 ['03-28','00:55','02:55'],['03-28','01:05','04:05'],
 ['10-31','00:15','03:15'],['10-31','01:15','03:15'],
 ['07-10','22:10','01:10']
]){
 const r={...event(11),date:'2027-'+day,time:utc+':00Z'};
 const start=Date.parse(r.date+'T'+r.time);
 bot.schedule=async()=>({available:true,races:[r]});
 save(703,{...pref,lang:'uk',lead:15,races:[moved],eventRefs:[{round:moved,id:key}]});
 const count=sent.length;
 await bot.tick(start-15*60000-1);
 assert.equal(sent.length,count);
 await bot.tick(start-15*60000);
 await bot.tick(start-14*60000);
 assert.equal(sent.length,count+1);
 assert.ok(sent.at(-1).text.includes(local),sent.at(-1).text);
 if(day==='07-10')assert.match(sent.at(-1).text,/11 лип/);
 disable(703);
 await bot.tick(start-13*60000);
 assert.equal(sent.length,count+1);
}
db.close();
console.log('PASS: Kyiv spring gap, repeated autumn hour, midnight, UTC lead boundary');
