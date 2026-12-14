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
exports.importBankTransactions=onCall({region:"us-central1",secrets:[clientId,clientSecret,itemIds,owner],maxInstances:1,minInstances:0,concurrency:1,timeoutSeconds:540},async req=>{
  if(!req.auth||req.auth.uid!==owner.value().trim()) throw new HttpsError("permission-denied","Acesso restrito");
  const db=getFirestore(), ref=db.collection("finance_v2").doc(req.auth.uid);
  const now=Date.now();
  await db.runTransaction(async tx=>{
    const snap=await tx.get(ref);
    if(now-(snap.data()?.lastImportAttemptMs||0)<600000) throw new HttpsError("resource-exhausted","Aguarde dez minutos");
    tx.set(ref,{lastImportAttemptMs:now,importStatus:"running"},{merge:true});
  });
  let count=0,accountCount=0;
  try {
    const key=await authenticate(clientId.value().trim(),clientSecret.value().trim());
    const items=parseItems(itemIds.value());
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
        await ref.collection("accounts").doc(accountKey).set({name:typeof a.name==="string"?a.name.slice(0,150):"",type:a.type,subtype:a.subtype||null,balance:Number.isFinite(a.balance)?a.balance:null,currencyCode:a.currencyCode||null,updatedAtMs:Date.now()},{merge:true});
        count+=rows.length;accountCount++;
      }
    }
    await ref.set({importStatus:"complete",lastImportCompletedMs:Date.now(),lastImportCount:count},{merge:true});
    return {accounts:accountCount,transactions:count,from:START};
  }catch(e){
    await ref.set({importStatus:"failed"},{merge:true});
    throw new HttpsError("unavailable","Importação incompleta. Alguns registros podem ter sido salvos; repita após dez minutos.");
  }
});
