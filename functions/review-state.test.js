const {test}=require("node:test");
const assert=require("node:assert/strict");
const {reviewFields,canComplete,completeReview}=require("./review-state");
const row={key:"a",description:"PIX enviado",category:"transfer - pix"};
test("completion saves category and clears review without excluding transaction",()=>{
 const saved=completeReview({},"Saúde");
 assert.deepEqual(saved,{category:"Saúde",resolution:"keep",partner:null});
 const result=reviewFields(row,saved);
 assert.equal(result.suggestedCategory,"Saúde");
 assert.equal(result.categorySaved,true);
 assert.equal(result.review,null);
 assert.equal(result.excluded,false);
});
test("category confirmation persists independently of review",()=>{
 const result=reviewFields(row,{category:"Compras"});
 assert.equal(result.categorySaved,true);
 assert.equal(result.review,"possible_transfer");
 assert.equal(reviewFields(row).categorySaved,false);
});
test("completion cannot override a confirmed reconciliation",()=>{
 for(const current of [{resolution:"card_payment"},{resolution:"internal_transfer",partner:"b"},{partner:"b"}]){
  assert.equal(canComplete(current),false);
  assert.throws(()=>completeReview(current,"Compras"));
 }
 assert.equal(canComplete({resolution:"keep"}),true);
});
