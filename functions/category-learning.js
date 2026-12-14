const {classify}=require("./classification");
const {createHash}=require("node:crypto");
const norm=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/\s+/g," ");
const ignoredCategories=new Set(["Transferências e PIX","Pagamentos de faturas","A classificar","Outros","Outras receitas","Salário"]);
function learningKey(row){
 if(row.type!=="DEBIT"||!["BANK","CREDIT"].includes(row.accountType))return null;
 const description=norm(row.description),cat=norm(row.category);
 if(description.length<4||!/[a-z]/.test(description)||/^(pix|pix enviado|pix recebido|transferencia|transferencia enviada|transferencia recebida|ted|debito|compra|pagamento|saque|tarifa)$/.test(description))return null;
 if(cat==="same person transfer"||classify(row).review==="possible_card_payment")return null;
 return createHash("sha256").update(JSON.stringify([row.accountType,row.type,description])).digest("hex");
}
function learningInfo(row,decision={}){
 const key=learningKey(row);
 const base=classify(row);
 const manual=typeof decision.category==="string"&&!!decision.category;
 const eligible=!!key&&manual&&(!base.review||decision.resolution==="keep")&&!["card_payment","internal_transfer"].includes(decision.resolution);
 return {learningKey:key,baseCategory:base.suggestedCategory,teaches:eligible,learnableCategory:eligible&&!ignoredCategories.has(decision.category)};
}
// Unanimity: a generic category or conflicting choice blocks a rule.
function learn(rows){
 const votes=new Map();
 for(const row of rows){
  if(!row.learningKey||!row.teaches)continue;
  const k=row.learningKey,cat=row.suggestedCategory;
  if(!votes.has(k))votes.set(k,new Set());
  votes.get(k).add(row.learnableCategory?cat:null);
 }
 const result=new Map();
 for(const [key,cats] of votes)if(cats.size===1&&!cats.has(null))result.set(key,[...cats][0]);
 return result;
}
function applyLearning(row,rules){
 if(row.categorySaved)return {...row,categorySource:"manual"};
 const category=row.learningKey&&rules.get(row.learningKey);
 return {...row,suggestedCategory:category||row.baseCategory,categorySource:category?"learned":"automatic"};
}
module.exports={learningKey,learningInfo,learn,applyLearning};
