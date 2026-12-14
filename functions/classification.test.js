const {test}=require("node:test");
const assert=require("node:assert/strict");
const {classify,candidates}=require("./classification");
test("recognizes pharmacy",()=>assert.equal(classify({description:"Farmácia"}).suggestedCategory,"Saúde"));
test("PIX remains included and flagged",()=>{const c=classify({description:"PIX recebido"});assert.equal(c.review,"possible_transfer");assert.equal(c.excluded,false);});
test("card payment is only a suggestion",()=>assert.equal(classify({description:"Pagamento de fatura"}).review,"possible_card_payment"));
test("opposite posted bank entries are candidates only",()=>{const base={accountType:"BANK",currencyCode:"BRL",status:"POSTED",date:"2026-12-01",description:"PIX",amount:100};const a={...base,key:"a",accountKey:"1",type:"CREDIT"};const b={...base,key:"b",accountKey:"2",type:"DEBIT",amount:-100};assert.equal(candidates([a,b]).length,1);assert.equal(candidates([a,{...b,accountKey:"1"}]).length,0);});
