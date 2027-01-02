/* Offline manager: static shell and explicitly saved archive seasons. */
(function(root){
"use strict";
const CACHE="racecontrol-shell-6.4";let selected=null,busy=false,message="",shell=false,unsupported=false,slot=null,years=[],archive=null,attempt=0;
const E=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
async function shellReady(){
 try{if(!("caches" in root)||!("serviceWorker" in navigator)){unsupported=true;return false}
 return Boolean(navigator.serviceWorker.controller&&await caches.match(new URL("index.html",location.href).href,{cacheName:CACHE}))}
 catch{return false}
}
async function paint(){
 const el=slot;if(!el||!el.isConnected)return;const token=++attempt;
 let stored=[];try{stored=await archive.savedSeasons()}catch{unsupported=true}
 shell=await shellReady();
 if(token!==attempt||!el.isConnected||el!==slot)return;
 const disabled=busy||unsupported;
 el.innerHTML='<h3 class="section-title">Офлайн-архив</h3><p class="watch-note">'+(shell?"Оболочка приложения сохранена":unsupported?"Автономное хранилище может быть недоступно в этом браузере.":"Подготавливается автономная оболочка приложения")+'</p><p class="watch-note">Скачайте сезон, чтобы читать его архив, зачёты и статистику без интернета. Прямые трансляции, обновления API и синхронизация требуют сети.</p><div class="offline-actions"><select class="settings-select" id="offline-year" aria-label="Сезон для загрузки" '+(disabled?"disabled":"")+'>'+years.map(y=>'<option value="'+y+'"'+(y===selected?" selected":"")+'>'+y+(stored.includes(y)?" ✓":"")+'</option>').join("")+'</select><button type="button" class="watch-btn" data-offline-action="save" '+(disabled||stored.includes(selected)?"disabled":"")+'>'+(busy?"Загрузка…":"Сохранить сезон")+'</button></div><p class="watch-note">Сохранённые сезоны: '+stored.length+' / '+years.length+'</p>'+
 (stored.length?'<details class="archive-more"><summary>Управление сохранёнными сезонами</summary><div class="offline-list">'+stored.map(y=>'<div><strong>'+y+'</strong><button type="button" class="watch-btn" data-offline-action="remove" data-year="'+y+'" '+(disabled?"disabled":"")+'>Удалить</button></div>').join("")+'</div></details>':"")+
 (message?'<p class="watch-note" role="status">'+E(message)+'</p>':"");
}
function render(el,A,available){slot=el;archive=A;years=available.slice();if(!years.includes(selected))selected=years[0];if(!el)return;paint()}
async function start(){
 if(!("serviceWorker" in navigator)||!window.isSecureContext){unsupported=true;paint();return}
 const sw=navigator.serviceWorker;
 const ask=()=>sw.controller?.postMessage("rc-shell-version");
 sw.addEventListener("message",e=>{
   if(e.source===sw.controller&&/^racecontrol-shell-\d+(?:\.\d+)+$/.test(e.data?.shell)&&e.data.shell!==CACHE)
     window.dispatchEvent(new Event("rc-update-ready"));
 });
 sw.addEventListener("controllerchange",()=>{ask();paint()});
 try{
   const registration=await sw.register("./sw.js",{updateViaCache:"none"});
   let last=Date.now();
   function check(force){
     if(!navigator.onLine||document.hidden||registration.installing)return;
     if(!force&&Date.now()-last<300000)return;
     last=Date.now();registration.update().catch(()=>{});
   }
   window.addEventListener("online",()=>check(true));
   document.addEventListener("visibilitychange",()=>check(false));
   sw.ready.then(()=>{ask();paint()}).catch(()=>{});
   await paint();
 }catch(_){unsupported=true;paint()}
}
document.addEventListener("change",e=>{if(e.target.id==="offline-year"){selected=Number(e.target.value);message="";paint()}});
document.addEventListener("click",async e=>{
 const b=e.target.closest("[data-offline-action]");if(!b||busy||!archive)return;
 busy=true;message="";paint();
 try{if(b.dataset.offlineAction==="save"){await archive.saveSeason(selected);message="Сезон сохранён на устройстве."}else if(b.dataset.offlineAction==="remove"){await archive.removeSeason(Number(b.dataset.year));message="Сезон удалён из офлайн-хранилища. Избранное сохранено."}}
 catch(_){message="Не удалось сохранить изменения. Проверьте сеть и свободное место."}
 finally{busy=false;paint()}
});
root.RCOffline={render,start,refresh:paint};
})(window);
