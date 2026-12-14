// Classification suggestions only; never silently exclude a transaction.
const norm = s => String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const rules=[
 ["Supermercado",/\b(supermercado|atacadao|assai|mercantil|hortifruti)\b/],
 ["Alimentação",/\b(ifood|restaurante|lanchonete|padaria|pizzaria)\b/],
 ["Transporte",/\b(uber|99app|posto de combustivel|estacionamento)\b/],
 ["Saúde",/\b(farmacia|drogaria|drogasil|drogaraia|laboratorio|hospital)\b/],
 ["Assinaturas",/\b(netflix|spotify|youtube premium|icloud|google one)\b/],
 ["Moradia",/\b(condominio|aluguel|energia eletrica|saneamento)\b/]
];
const categoryMap=new Map(Object.entries({
 "credit card payment":"Pagamentos de faturas","online shopping":"Compras","shopping":"Compras","electronics":"Compras","taxi and ride-hailing":"Transporte","gas stations":"Transporte","automotive":"Transporte","transfer - pix":"Transferências e PIX","same person transfer":"Transferências e PIX","groceries":"Supermercado","services":"Serviços","digital services":"Assinaturas","eating out":"Alimentação","tax on financial operations":"Tarifas e impostos financeiros","telecommunications":"Telecomunicações","pharmacy":"Saúde"
}));
function classify(t){
 const desc=norm(t.description), cat=norm(t.category);
 const text=desc+" "+cat;
 let review=null;
 if(cat==="credit card payment"||/pagamento.{0,20}fatura|pagamento.{0,20}cartao|fatura.{0,20}pagamento/.test(text)) review="possible_card_payment";
 else if(cat==="same person transfer"||cat==="transfer - pix"||/transferencia|\bpix\b|\bted\b/.test(text)) review="possible_transfer";
 const matched=rules.find(([,rx])=>rx.test(text));
 return {suggestedCategory:categoryMap.get(cat)||matched?.[0]||"A classificar",review,excluded:false};
}
function candidates(rows){
 const result=[];
 const eligible=rows.filter(r=>r.accountType==="BANK"&&r.currencyCode==="BRL"&&Number.isFinite(r.amount)&&r.amount!==0&&["CREDIT","DEBIT"].includes(r.type)&&r.status==="POSTED"&&Number.isFinite(Date.parse(r.date)));
 const groups=new Map();
 for(const row of eligible){
   const key=Math.round(Math.abs(row.amount)*100);
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(row);
 }
 for(const group of groups.values()){
   if(group.length>40)continue;
   for(let i=0;i<group.length;i++)for(let j=i+1;j<group.length;j++){
     const a=group[i],b=group[j];
     if(a.accountKey===b.accountKey||a.type===b.type||Math.abs(Date.parse(a.date)-Date.parse(b.date))>86400000)continue;
     if(classify(a).review!=="possible_transfer"||classify(b).review!=="possible_transfer")continue;
     result.push({left:a.key,right:b.key,kind:"possible_internal_transfer",amountCents:Math.round(Math.abs(a.amount)*100)});
   }
 }
 return result;
}
module.exports={classify,candidates};
