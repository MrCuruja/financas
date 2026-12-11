const {test}=require("node:test");
const assert=require("node:assert/strict");
const {parseItems}=require("./pluggy");
const ids=["00000000-0000-4000-8000-000000000001","00000000-0000-4000-8000-000000000002","00000000-0000-4000-8000-000000000003"];
test("three unique items",()=>assert.deepEqual(parseItems(ids.join(", ")),ids));
test("reject invalid or duplicate items",()=>{assert.throws(()=>parseItems("invalid"));assert.throws(()=>parseItems([ids[0],ids[0],ids[1]].join(",")));});
