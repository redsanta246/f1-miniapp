/* Translate UI chrome only, preserving names, user-entered URLs and original DOM text.
   New dynamic nodes are translated on mutation; switching languages is reversible. */
(function(global){
  const rows=(global.RC_LOCALES||[]).slice().sort((a,b)=>b[0].length-a[0].length);
  const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
  const translations=new Map(rows.map(r=>[r[0].toLocaleLowerCase("ru"),r]));
  const regex=rows.length?new RegExp("(?<![А-Яа-яЁёІіЇїЄєҐґ])("+rows.map(r=>esc(r[0])).join("|")+")(?![А-Яа-яЁёІіЇїЄєҐґ])","giu"):null;
  let language="ru",observer=null;
  const cache=new WeakMap();
  function translate(s){
    if(language==="ru"||!regex)return s;
    return s.replace(regex,m=>{
      const r=translations.get(m.toLocaleLowerCase("ru"));
      if(!r)return m;
      const out=r[language==="uk"?1:2];
      return m.length>2&&m===m.toLocaleUpperCase("ru")&&m!==m.toLocaleLowerCase("ru")?out.toUpperCase():out;
    });
  }
  function handle(node){
    if(node.nodeType===3){
      const p=node.parentElement;
      if(!p||p.closest("script,style,textarea,[contenteditable],.row-title .profile-link"))return;
      const last=cache.get(node),current=node.nodeValue;
      const source=last&&last.value===current?last.source:current;
      const value=translate(source);cache.set(node,{source,value});
      if(value!==current)node.nodeValue=value;
      return;
    }
    if(node.nodeType!==1)return;
    if(node.matches("script,style,textarea,[contenteditable]"))return;
    for(const attr of ["aria-label","title","placeholder","alt"]){
      if(!node.hasAttribute(attr))continue;
      let state=cache.get(node)||{},v=node.getAttribute(attr),last=state[attr],source=last&&last.value===v?last.source:v,value=translate(source);
      state[attr]={source,value};cache.set(node,state);if(value!==v)node.setAttribute(attr,value);
    }
    for(const child of node.childNodes)handle(child);
  }
  function set(lang){
    language=["ru","uk","en"].includes(lang)?lang:"ru";
    document.documentElement.lang=language;
    if(!document.body)return;
    if(observer)observer.disconnect();
    handle(document.body);
    observer=new MutationObserver(records=>{
      observer.disconnect();
      for(const r of records){if(r.type==="characterData")handle(r.target);else if(r.type==="attributes")handle(r.target);else for(const n of r.addedNodes)handle(n)}
      observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:["aria-label","title","placeholder","alt"]});
    });
    observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:["aria-label","title","placeholder","alt"]});
  }
  global.RCLocale={set,translate,locale:()=>language==="uk"?"uk-UA":language==="en"?"en-GB":"ru-RU"};
})(window);
