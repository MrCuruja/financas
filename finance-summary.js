(function(root){
"use strict";
function summarize(rows,month,today){
 const out={income:0,bankExpenses:0,cardExpenses:0,pendingCard:0,cardCredits:0,reviewCount:0,reviewAmount:0,otherCount:0,otherAmount:0,excludedCount:0,futureCount:0,futureCard:0,categories:[]};
 const cats=new Map();
 for(const r of rows){
  if(typeof r.date!=="string"||!r.date.startsWith(month+"-"))continue;
  const amount=Number.isFinite(r.amount)&&r.currencyCode==="BRL"?Math.round(Math.abs(r.amount)*100):null;
  if(r.date.slice(0,10)>today){
   out.futureCount++;
   if(amount!==null&&!r.excluded&&r.accountType==="CREDIT"&&r.type==="DEBIT")out.futureCard+=amount;
   continue;
  }
  if(r.excluded){out.excludedCount++;continue;}
  if(r.review){out.reviewCount++;if(amount!==null)out.reviewAmount+=amount;continue;}
  if(amount===null||!["BANK","CREDIT"].includes(r.accountType)||!["CREDIT","DEBIT"].includes(r.type)){
   out.otherCount++;if(amount!==null)out.otherAmount+=amount;continue;
  }
  if(r.accountType==="CREDIT"&&r.type==="CREDIT"){out.cardCredits+=amount;continue;}
  if(r.status!=="POSTED"){
   if(r.accountType==="CREDIT"&&r.type==="DEBIT"&&r.status==="PENDING")out.pendingCard+=amount;
   else {out.otherCount++;out.otherAmount+=amount;}
   continue;
  }
  if(r.accountType==="BANK"&&r.type==="CREDIT"){out.income+=amount;continue;}
  if(r.accountType==="BANK")out.bankExpenses+=amount;else out.cardExpenses+=amount;
  const category=r.suggestedCategory||"A classificar";
  cats.set(category,(cats.get(category)||0)+amount);
 }
 out.expenses=out.bankExpenses+out.cardExpenses;
 out.result=out.income-out.expenses;
 out.categories=[...cats].map(([name,cents])=>({name,cents})).sort((a,b)=>b.cents-a.cents);
 return out;
}
const api={summarize};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.FinanceSummary=api;
})(globalThis);
