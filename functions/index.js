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
