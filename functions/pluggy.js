const BASE = "https://api.pluggy.ai";
async function request(path, options = {}) {
  const res = await fetch(BASE + path, {...options, redirect:"error", signal:AbortSignal.timeout(20000)});
  if (!res.ok) throw new Error("Pluggy HTTP " + res.status);
  return res.json();
}
async function authenticate(clientId, clientSecret) {
  const result = await request("/auth", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({clientId,clientSecret})});
  if (!result.apiKey) throw new Error("Missing API key");
  return result.apiKey;
}
function parseItems(raw) {
  const ids = raw.split(",").map(x=>x.trim()).filter(Boolean);
  if (ids.length !== 3 || new Set(ids).size !== 3 || ids.some(x=>! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x))) throw new Error("Invalid item configuration");
  return ids;
}
async function accounts(key,itemId) {
  const data = await request("/accounts?"+new URLSearchParams({itemId}),{headers:{"X-API-KEY":key}});
  if (!Array.isArray(data.results)) throw new Error("Invalid accounts response");
  return data.results;
}
async function transactions(key,accountId,from,read=request) {
  const all=new Map(), seen=new Set();
  let after=null;
  for(let page=0;page<20;page++){
    const q=new URLSearchParams({accountId,dateFrom:from});
    if(after) q.set("after",after);
    const data=await read("/v2/transactions?"+q,{headers:{"X-API-KEY":key}});
    if(!Array.isArray(data.results)||!("next" in data)) throw new Error("Invalid transactions response");
    for(const t of data.results){
      if(typeof t.id!=="string"||!t.id||t.accountId!==accountId) throw new Error("Invalid transaction");
      all.set(t.id,t);
    }
    if(data.next===null) return [...all.values()];
    if(typeof data.next!=="string"||!data.next||seen.has(data.next)) throw new Error("Invalid cursor");
    seen.add(data.next);after=data.next;
  }
  throw new Error("Page limit exceeded");
}
module.exports={authenticate,parseItems,accounts,transactions};
