const {onCall,HttpsError} = require("firebase-functions/v2/https");
const {defineSecret} = require("firebase-functions/params");
const {initializeApp} = require("firebase-admin/app");
const {getFirestore} = require("firebase-admin/firestore");
const {authenticate,parseItems,accounts} = require("./pluggy");
initializeApp();
const clientId=defineSecret("PLUGGY_CLIENT_ID");
const clientSecret=defineSecret("PLUGGY_CLIENT_SECRET");
const itemIds=defineSecret("PLUGGY_ITEM_IDS");
const owner=defineSecret("FINANCE_OWNER_UID");
exports.checkBankConnections=onCall({region:"us-central1",secrets:[clientId,clientSecret,itemIds,owner],maxInstances:1,minInstances:0,timeoutSeconds:120},async req=>{
  if(!req.auth || req.auth.uid!==owner.value().trim()) throw new HttpsError("permission-denied","Acesso restrito");
  const db=getFirestore(), ref=db.collection("finance_v2").doc(req.auth.uid);
  const now=Date.now();
  await db.runTransaction(async tx=>{
    const snap=await tx.get(ref);
    if(now-(snap.data()?.lastCheckAttemptMs||0)<60000) throw new HttpsError("resource-exhausted","Aguarde um minuto");
    tx.set(ref,{lastCheckAttemptMs:now},{merge:true});
  });
  try {
    const key=await authenticate(clientId.value().trim(),clientSecret.value().trim());
    const items=parseItems(itemIds.value());
    const result=[];
    for(const id of items){
      const list=await accounts(key,id);
      result.push({bankAccounts:list.filter(a=>a.type==="BANK").length,creditAccounts:list.filter(a=>a.type==="CREDIT").length,total:list.length});
    }
    return {connections:result.length,accounts:result};
  } catch(e) {
    throw new HttpsError("unavailable","Nao foi possivel validar as conexoes bancarias.");
  }
});

const {transactions}=require("./pluggy");
const {createHash}=require("node:crypto");
const docKey=(...parts)=>createHash("sha256").update(JSON.stringify(parts)).digest("hex");
const START="2026-12-01";
const {onSchedule}=require("firebase-functions/v2/scheduler");
const {logger}=require("firebase-functions");
const {importIsCoolingDown}=require("./sync-policy");
const importOptions={region:"us-central1",secrets:[clientId,clientSecret,itemIds,owner],maxInstances:1,minInstances:0,concurrency:1,timeoutSeconds:540};
async function refreshConnection(key,id,passport=false){
  function readPassport(item){
    const stamp=Date.parse(item.lastUpdatedAt);
    const ok=item.status==="UPDATED"&&item.executionStatus==="SUCCESS"&&Number.isFinite(stamp);
    const message=ok?"coleta diária, sem atualização sob demanda":
      item.executionStatus==="PARTIAL_SUCCESS"?"coleta parcial":
      item.status==="UPDATING"?"coleta em andamento":
      ["LOGIN_ERROR","WAITING_USER_INPUT"].includes(item.status)?"verifique o acesso no Passport":"coleta não confirmada";
    return {passport:true,connectionMs:ok?stamp:null,syncNote:"Pluggy Passport • "+message};
  }
  const url="https://api.pluggy.ai/items/"+encodeURIComponent(id);
  const reasons=new Map(Object.entries({
    SANDBOX_CLIENT_ITEM_UPDATE_NOT_ALLOWED:"Plano permite atualizar apenas contas de teste",
    CLIENT_PLAN_REAL_CONNECTORS_NOT_ALLOWED:"Plano sem acesso a bancos reais",
    INVALID_PARAMETERS:"Parâmetros inválidos",
    PARAMETERS_NOT_PROVIDED:"Conexão exige autenticação",
    LAST_EXECUTION_HAD_LOGIN_ERROR:"Revise o acesso na Pluggy",
    CONNECTOR_REQUIRED_PARAMETER_VALIDATION_ERROR:"Renove a autenticação na Pluggy",
    TOO_MANY_CONSECUTIVE_LOGIN_FAILURES:"Aguarde antes de autenticar novamente",
    TOO_MANY_CONSECUTIVE_ERRORS:"Consulte o suporte da Pluggy",
    CLIENT_IS_UPDATING_BEFORE_ALLOWED_FREQUENCY:"Aguarde o intervalo definido pela Pluggy",
    ITEM_ALREADY_UPDATING:"Atualização em andamento",
    ITEM_IS_ALREADY_UPDATING:"Outra conexão em atualização"
  }));
  async function call(method,phase){
    const res=await fetch(url,{method,headers:{"X-API-KEY":key,...(method==="PATCH"?{"Content-Type":"application/json"}:{})},
      body:method==="PATCH"?"{}":undefined,redirect:"error",signal:AbortSignal.timeout(15000)});
    if(!res.ok){
      const body=await res.json().catch(()=>null);
      const code=body?.codeDescription;
      if(method==="PATCH" && code==="MEU_PLUGGY_ITEM_UPDATE_NOT_ALLOWED") return null;
      if(method==="PATCH"&&code==="ITEM_ALREADY_UPDATING") return {status:"UPDATING"};
      const reason=reasons.has(code)?reasons.get(code)+" ("+code+")":"Consulte a conexão no painel da Pluggy"+(typeof code==="string"&&/^[A-Z]+(?:_[A-Z]+){2,12}$/.test(code)&&code.length<=90?" ("+code+")":"");
      throw Object.assign(Error("Refresh unavailable"),{note:phase+" • HTTP "+res.status+" • "+reason});
    }
    return res.json();
  }
  try{
    const before=await call("GET","Consulta inicial");
    if(passport || /^meu\s*pluggy$/i.test(before.connector?.name||"")) return readPassport(before);
    let state=before.status==="UPDATING"?before:await call("PATCH","Pedido de atualização");
    if(state===null) return readPassport(before);
    const until=Date.now()+90000;
    while(state.status==="UPDATING" && Date.now()<until){
      await new Promise(resolve=>setTimeout(resolve,5000));
      state=await call("GET","Verificação após pedido");
    }
    const stamp=Date.parse(state.lastUpdatedAt);
    if(state.executionStatus==="PARTIAL_SUCCESS") return {syncNote:"Coleta parcial na Pluggy"};
    if(state.status==="UPDATING") return {syncNote:"Sincronização ainda em andamento"};
    if(["WAITING_USER_INPUT","LOGIN_ERROR"].includes(state.status)) return {syncNote:"Verifique a autenticação da conexão"};
    if(state.status==="UPDATED" && state.executionStatus==="SUCCESS" && Number.isFinite(stamp) && stamp>(Date.parse(before.lastUpdatedAt)||0)) return {connectionMs:stamp,syncNote:"Sincronização concluída"};
    return {syncNote:"Sem confirmação de nova coleta"};
  }catch(e){
    return {syncNote:e.note||"Sem resposta da Pluggy"};
  }
}
async function runBankImport(uid,source){
  const db=getFirestore(), ref=db.collection("finance_v2").doc(uid);
  const now=Date.now();
  const knownPassport=await db.runTransaction(async tx=>{
    const snap=await tx.get(ref);
    if(importIsCoolingDown(snap.data(),now)) throw new HttpsError("resource-exhausted","Aguarde dez minutos");
    tx.set(ref,{lastImportAttemptMs:now,importStatus:"running",lastImportAttemptSource:source},{merge:true});
    return new Set(snap.data()?.passportConnections||[]);
  });
  let count=0,accountCount=0;
  try {
    const key=await authenticate(clientId.value().trim(),clientSecret.value().trim());
    const items=parseItems(itemIds.value());
    const stamps=new Map(await Promise.all(items.map(async id=>[id,await refreshConnection(key,id,knownPassport.has(docKey(id)))])));
    const passportConnections=items.filter(id=>knownPassport.has(docKey(id))||stamps.get(id).passport).map(id=>docKey(id));
    for(const item of items){
      for(const a of await accounts(key,item)){
        if(!["BANK","CREDIT"].includes(a.type)||typeof a.id!=="string") continue;
        const accountKey=docKey(item,a.id);
        const list=await transactions(key,a.id,START);
        const rows=list.map(t=>{
          if(typeof t.date!=="string"||!Number.isFinite(t.amount)) throw new Error("Invalid transaction data");
          return {id:t.id,accountKey,accountType:a.type,date:t.date,amount:t.amount,currencyCode:t.currencyCode||null,description:typeof t.description==="string"?t.description.slice(0,500):"",type:t.type||null,status:t.status||null,category:t.category||null,operationType:t.operationType||null,billId:t.creditCardMetadata?.billId||null};
        }).filter(t=>t.date.slice(0,10)>=START);
        for(let i=0;i<rows.length;i+=400){
          const batch=db.batch();
          for(const row of rows.slice(i,i+400)) batch.set(ref.collection("transactions").doc(docKey(accountKey,row.id)),row,{merge:true});
          await batch.commit();
        }
        await ref.collection("accounts").doc(accountKey).set({name:typeof a.name==="string"?a.name.slice(0,150):"",type:a.type,subtype:a.subtype||null,connectionMs:stamps.get(item).connectionMs??null,syncNote:stamps.get(item).syncNote,providerMs:Date.parse(a.updatedAt)||null,receivedDays:[...new Set(rows.map(r=>r.date.slice(0,10)))].sort(),balance:Number.isFinite(a.balance)?a.balance:null,currencyCode:a.currencyCode||null,updatedAtMs:Date.now()},{merge:true});
        count+=rows.length;accountCount++;
      }
    }
    await ref.set({passportConnections,importStatus:"complete",lastImportCompletedMs:Date.now(),lastImportCount:count,lastImportSource:source},{merge:true});
    return {accounts:accountCount,transactions:count,from:START};
  }catch(e){
    await ref.set({importStatus:"failed"},{merge:true});
    throw new HttpsError("unavailable","Importação incompleta. Alguns registros podem ter sido salvos; repita após dez minutos.");
  }
}
exports.importBankTransactions=onCall(importOptions,async req=>{
  if(!req.auth||req.auth.uid!==owner.value().trim()) throw new HttpsError("permission-denied","Acesso restrito");
  return runBankImport(req.auth.uid,"manual");
});
exports.syncBankTransactionsDaily=onSchedule({...importOptions,schedule:"0 6 * * *",timeZone:"America/Maceio",retryCount:0},async ()=>{
  const uid=owner.value().trim();
  if(!uid||uid.includes("/")) throw new Error("Invalid configured owner");
  try {
    const result=await runBankImport(uid,"scheduled");
    logger.info("Daily bank import completed",{accounts:result.accounts,transactions:result.transactions});
  }catch(e){
    if(e instanceof HttpsError&&e.code==="resource-exhausted"){
      logger.info("Daily bank import skipped: shared import cooldown");
      return;
    }
    logger.error("Daily bank import failed");
    throw new Error("Daily bank import failed");
  }
});

const {classify,candidates}=require("./classification");
exports.reviewBankTransactions=onCall({region:"us-central1",secrets:[owner],maxInstances:1,minInstances:0,concurrency:1,timeoutSeconds:120},async req=>{
 if(!req.auth||req.auth.uid!==owner.value().trim()) throw new HttpsError("permission-denied","Acesso restrito");
 const db=getFirestore(),ref=db.collection("finance_v2").doc(req.auth.uid);
 const now=Date.now();
 await db.runTransaction(async tx=>{
   const snap=await tx.get(ref);
   if(snap.data()?.importStatus!=="complete") throw new HttpsError("failed-precondition","Conclua a importação primeiro.");
   if(now-(snap.data()?.lastReviewAttemptMs||0)<60000) throw new HttpsError("resource-exhausted","Aguarde um minuto.");
   tx.set(ref,{lastReviewAttemptMs:now},{merge:true});
 });
 const snap=await ref.collection("transactions").limit(2001).get();
 if(snap.size>2000) throw new HttpsError("resource-exhausted","Limite da revisão inicial atingido.");
 const rows=snap.docs.map(d=>({...d.data(),key:d.id}));
 const pairs=candidates(rows);
 const decisions=await ref.collection("reviews").limit(2001).get();
 if(decisions.size>2000) throw new HttpsError("resource-exhausted","Limite de revisões atingido.");
 const decisionMap=new Map(decisions.docs.map(d=>[d.id,d.data()]));
 const accountSnap=await ref.collection("accounts").limit(101).get();
 if(accountSnap.size>100) throw new HttpsError("resource-exhausted","Limite de contas atingido.");
 const accountRows=accountSnap.docs.map(d=>{const a=d.data();return {key:d.id,name:a.name,type:a.type,connectionMs:a.connectionMs??null,syncNote:a.syncNote??null,providerMs:a.providerMs??null,receivedDays:a.receivedDays??[],balance:a.balance??null,currencyCode:a.currencyCode??null};});
 const categories=new Map();
 const prepared=rows.map(r=>{
   const c=reviewFields(r,decisionMap.get(r.key));
   return {key:r.key,date:r.date,description:r.description,amount:r.amount,currencyCode:r.currencyCode,accountType:r.accountType,accountKey:r.accountKey,type:r.type,status:r.status,...c};
 });
 const rules=learn(prepared);
 const reviewRows=prepared.map(r=>applyLearning(r,rules));
 let reviewCount=0;
 for(const r of reviewRows){
   categories.set(r.suggestedCategory,(categories.get(r.suggestedCategory)||0)+1);
   if(r.review)reviewCount++;
 }
 const end=await ref.get();
 if(end.data()?.importStatus!=="complete"||end.data()?.lastImportAttemptMs>=now) throw new HttpsError("aborted","Importação simultânea; repita a revisão.");
 return {accounts:accountRows,lastImportCompletedMs:end.data()?.lastImportCompletedMs??null,lastImportSource:end.data()?.lastImportSource??null,count:rows.length,reviewCount,learningRuleCount:rules.size,learnedCount:reviewRows.filter(r=>r.categorySource==="learned").length,categories:[...categories].map(([name,count])=>({name,count})),pairs:pairs.slice(0,100),pairCount:pairs.length,rows:reviewRows};
});

const {reviewFields,canComplete,completeReview}=require("./review-state");
const {learn,applyLearning}=require("./category-learning");
const allowedCategories=new Set(["Compras","Transporte","Saúde","Supermercado","Alimentação","Serviços","Assinaturas","Moradia","Transferências e PIX","Pagamentos de faturas","Tarifas e impostos financeiros","Telecomunicações","Salário","Outras receitas","Educação","Lazer","Outros","A classificar"]);
exports.saveTransactionReview=onCall({region:"us-central1",secrets:[owner],maxInstances:1,minInstances:0,concurrency:1,timeoutSeconds:30},async req=>{
 if(!req.auth||req.auth.uid!==owner.value().trim()) throw new HttpsError("permission-denied","Acesso restrito");
 const {key,action,category,partner}=req.data||{};
 const validKey=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
 if(!validKey(key)||!["category","complete","keep","card_payment","pair","reset"].includes(action)) throw new HttpsError("invalid-argument","Revisão inválida.");
 if(["category","complete"].includes(action)&&!allowedCategories.has(category)) throw new HttpsError("invalid-argument","Categoria inválida.");
 if(action==="pair"&&(!validKey(partner)||partner===key)) throw new HttpsError("invalid-argument","Par inválido.");
 const db=getFirestore(),ref=db.collection("finance_v2").doc(req.auth.uid),reviews=ref.collection("reviews"),transactions=ref.collection("transactions");
 const updates=await db.runTransaction(async tx=>{
   const root=await tx.get(ref);
   if(root.data()?.importStatus!=="complete") throw new HttpsError("failed-precondition","Aguarde a importação.");
   const source=await tx.get(transactions.doc(key)),saved=await tx.get(reviews.doc(key));
   if(!source.exists) throw new HttpsError("not-found","Movimentação não encontrada.");
   const current=saved.data()||{}, row={...source.data(),key};
   let other=null,otherSaved=null;
   if(action==="pair"){
     other=await tx.get(transactions.doc(partner));otherSaved=await tx.get(reviews.doc(partner));
     if(!other.exists||!candidates([row,{...other.data(),key:partner}]).length) throw new HttpsError("failed-precondition","Par não corresponde à sugestão.");
     if(current.resolution||otherSaved.data()?.resolution) throw new HttpsError("failed-precondition","Desfaça a revisão anterior antes de conciliar.");
   }
   if(action==="reset"&&current.partner){
     otherSaved=await tx.get(reviews.doc(current.partner));
     other=await tx.get(transactions.doc(current.partner));
     if(!other.exists||otherSaved.data()?.partner!==key) throw new HttpsError("failed-precondition","Par inconsistente.");
   }
   const updatedAtMs=Date.now();
   const changes=[];
   const write=(id,original,next)=>{
     tx.set(reviews.doc(id),{...next,updatedAtMs});
     changes.push(reviewFields({...original,key:id},next));
   };
   if(action==="category") write(key,row,{...current,category});
   else if(action==="complete"){
     if(!canComplete(current)) throw new HttpsError("failed-precondition","Desfaça a conciliação anterior primeiro.");
     write(key,row,completeReview(current,category));
   }
   else if(action==="pair"){
     write(key,row,{...current,resolution:"internal_transfer",partner});
     write(partner,other.data(),{...otherSaved.data(),resolution:"internal_transfer",partner:key});
   }else if(action==="reset"){
     // Undo reconciliation without losing a manually chosen category.
     write(key,row,{...current,resolution:null,partner:null});
     if(current.partner)write(current.partner,other.data(),{...otherSaved.data(),resolution:null,partner:null});
   }else{
     if(current.partner) throw new HttpsError("failed-precondition","Desfaça o par primeiro.");
     if(action==="card_payment"&&classify(row).review!=="possible_card_payment") throw new HttpsError("failed-precondition","Movimentação não sinalizada como fatura.");
     write(key,row,{...current,resolution:action,partner:null});
   }
   return changes;
 });
 return {ok:true,updates};
});
