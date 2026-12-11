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
module.exports={authenticate,parseItems,accounts};
