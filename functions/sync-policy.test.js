const {test}=require("node:test");
const assert=require("node:assert/strict");
const {importIsCoolingDown}=require("./sync-policy");
test("first import is permitted",()=>assert.equal(importIsCoolingDown({},1000),false));
test("manual and scheduled attempts share cooldown regardless of outcome",()=>{
 for(const source of ["manual","scheduled"])for(const status of ["running","complete","failed"]){
 const state={lastImportAttemptMs:1000,lastImportAttemptSource:source,importStatus:status};
 assert.equal(importIsCoolingDown(state,600999),true);
 assert.equal(importIsCoolingDown(state,601000),false);
 }
});
test("cooldown outlasts configured execution timeout",()=>assert.equal(importIsCoolingDown({lastImportAttemptMs:1000},541000),true));
