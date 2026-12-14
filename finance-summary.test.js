const {test}=require("node:test");
const assert=require("node:assert/strict");
const {summarize}=require("./finance-summary");
const b={date:"2026-12-12",currencyCode:"BRL",status:"POSTED",suggestedCategory:"Transporte"};
const make=(accountType,type,amount,extra={})=>({...b,accountType,type,amount,...extra});
const summary=rows=>summarize(rows,"2026-12","2026-12-14");
test("bank debit and positive card debit both count as expenses",()=>{
 const r=summary([make("BANK","DEBIT",-15.99),make("CREDIT","DEBIT",10.06),make("BANK","CREDIT",100)]);
 assert.equal(r.expenses,2605);assert.equal(r.income,10000);assert.equal(r.result,7395);assert.deepEqual(r.categories,[{name:"Transporte",cents:2605}]);
});
test("card credits, review, future installments and pending charges stay separate",()=>{
 const r=summary([make("CREDIT","CREDIT",-50),make("BANK","DEBIT",-20,{review:"possible_transfer"}),make("CREDIT","DEBIT",52.6,{date:"2026-12-20"}),make("CREDIT","DEBIT",10,{status:"PENDING"}),make("BANK","DEBIT",-80,{excluded:true})]);
 assert.equal(r.expenses,0);assert.equal(r.income,0);assert.equal(r.cardCredits,5000);assert.equal(r.reviewAmount,2000);assert.equal(r.futureCard,5260);assert.equal(r.pendingCard,1000);assert.equal(r.excludedCount,1);
});
test("other months, foreign currencies and unsettled bank entries do not enter totals",()=>{
 const r=summary([make("BANK","DEBIT",-100,{date:"2027-01-02"}),make("BANK","DEBIT",-20,{currencyCode:"USD"}),make("BANK","DEBIT",-30,{status:"PENDING"})]);
 assert.equal(r.expenses,0);assert.equal(r.otherCount,2);assert.equal(r.otherAmount,3000);
});
