const {test}=require("node:test");
const assert=require("node:assert/strict");
const {parseItems}=require("./pluggy");
const ids=["00000000-0000-4000-8000-000000000001","00000000-0000-4000-8000-000000000002","00000000-0000-4000-8000-000000000003"];
test("three unique items",()=>assert.deepEqual(parseItems(ids.join(", ")),ids));
test("reject invalid or duplicate items",()=>{assert.throws(()=>parseItems("invalid"));assert.throws(()=>parseItems([ids[0],ids[0],ids[1]].join(",")));});

const {transactions}=require("./pluggy");
test("cursor pagination and duplicate IDs",async()=>{
 const calls=[];
 const rows=await transactions("fake","a","2026-12-01",async path=>{
 calls.push(path);
 return calls.length===1?{results:[{id:"1",accountId:"a"}],next:"cursor"}:{results:[{id:"1",accountId:"a"},{id:"2",accountId:"a"}],next:null};
 });
 assert.equal(rows.length,2);assert.match(calls[1],/after=cursor/);
});
test("reject repeated cursor",async()=>{
 await assert.rejects(transactions("fake","a","2026-12-01",async()=>({results:[],next:"same"})));
});
