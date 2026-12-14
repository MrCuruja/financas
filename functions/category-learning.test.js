const {test}=require("node:test");
const assert=require("node:assert/strict");
const {reviewFields}=require("./review-state");
const {learningKey,learn,applyLearning}=require("./category-learning");
const row={key:"a",description:"PIX ENVIADO Farmácia Exemplo",category:"transfer - pix",accountType:"BANK",type:"DEBIT"};
const fields=(r,d)=>reviewFields(r,d);
test("learns confirmed category for matching normalized description, without clearing PIX review",()=>{
 const a=fields(row,{category:"Saúde",resolution:"keep"});
 const b=fields({...row,key:"b",description:"  pix enviado FARMACIA   EXEMPLO "});
 const result=applyLearning(b,learn([a,b]));
 assert.equal(result.suggestedCategory,"Saúde");
 assert.equal(result.categorySource,"learned");
 assert.equal(result.categorySaved,false);
 assert.equal(result.review,"possible_transfer");
 assert.equal(result.excluded,false);
});
test("unresolved transfer cannot teach and manual choices always prevail",()=>{
 const a=fields(row,{category:"Saúde"});
 assert.equal(learn([a]).size,0);
 const b=fields(row,{category:"Saúde",resolution:"keep"});
 const c=fields({...row,key:"c"},{category:"Compras"});
 assert.equal(applyLearning(c,learn([b])).suggestedCategory,"Compras");
});
test("conflicting or generic confirmed choices block a pattern",()=>{
 const a=fields(row,{category:"Saúde",resolution:"keep"});
 const b=fields({...row,key:"b"},{category:"Compras",resolution:"keep"});
 const c=fields({...row,key:"c"},{category:"Transferências e PIX",resolution:"keep"});
 assert.equal(learn([a,b]).size,0);
 assert.equal(learn([a,c]).size,0);
});
test("does not generalize across direction, account type or different descriptions",()=>{
 assert.notEqual(learningKey(row),learningKey({...row,accountType:"CREDIT"}));
 assert.equal(learningKey({...row,type:"CREDIT"}),null);
 assert.notEqual(learningKey(row),learningKey({...row,description:"PIX ENVIADO OUTRA FARMACIA"}));
 assert.equal(learningKey({...row,description:"PIX ENVIADO"}),null);
});
test("card payments, own transfers and excluded reviews do not teach",()=>{
 assert.equal(learningKey({...row,category:"credit card payment"}),null);
 assert.equal(learningKey({...row,category:"same person transfer"}),null);
 assert.equal(learn([fields(row,{category:"Saúde",resolution:"internal_transfer",partner:"b"})]).size,0);
 assert.equal(learn([fields(row,{category:"Saúde",resolution:"card_payment"})]).size,0);
});
