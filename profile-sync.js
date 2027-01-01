/* Race Control 3.6 — deterministic three-way merge, shared by browser and tests. */
(function(root){
  const list=(v,pattern)=>[...new Set((Array.isArray(v)?v:[]).filter(x=>typeof x==="string"&&pattern.test(x)))].sort();
  function normalize(value={}){
    const p=value.prefs||{};
    return {prefs:{theme:["auto","dark","light"].includes(p.theme)?p.theme:"auto",language:["ru","uk","en"].includes(p.language)?p.language:"ru",haptics:p.haptics!==false,spoilers:p.spoilers===true},favorites:list(value.favorites,/^\d{4}:[1-9]\d?$/),follows:list(value.follows,/^(drivers|teams):[a-z0-9-]{1,90}$/)};
  }
  function merge3(base,local,remote){
    base=normalize(base);local=normalize(local);remote=normalize(remote);
    const prefs=Object.fromEntries(Object.keys(base.prefs).map(k=>[k,local.prefs[k]===base.prefs[k]?remote.prefs[k]:local.prefs[k]]));
    const memberships=k=>{const b=new Set(base[k]),l=new Set(local[k]),r=new Set(remote[k]);return [...new Set([...b,...l,...r])].filter(x=>l.has(x)!==b.has(x)?l.has(x):r.has(x)).sort()};
    return {prefs,favorites:memberships("favorites"),follows:memberships("follows")};
  }
  function union(local,remote){local=normalize(local);remote=normalize(remote);return normalize({prefs:remote.prefs,favorites:[...local.favorites,...remote.favorites],follows:[...local.follows,...remote.follows]})}
  const api={normalize,merge3,union,same:(a,b)=>JSON.stringify(normalize(a))===JSON.stringify(normalize(b))};
  if(typeof module!=="undefined")module.exports=api;else root.RCProfileSync=api;
})(typeof globalThis!=="undefined"?globalThis:this);
