const {classify}=require("./classification");
const {learningInfo}=require("./category-learning");
function reviewFields(row,decision={}){
 const c=classify(row);
 if(decision.category)c.suggestedCategory=decision.category;
 if(["keep","card_payment","internal_transfer"].includes(decision.resolution)){c.review=null;c.excluded=decision.resolution!=="keep";}
 return {key:row.key,resolution:decision.resolution||null,partner:decision.partner||null,categorySaved:!!decision.category,categorySource:decision.category?"manual":"automatic",...learningInfo(row,decision),...c};
}
function canComplete(current={}){
 return !current.partner&&(!current.resolution||current.resolution==="keep");
}
function completeReview(current,category){
 if(!canComplete(current))throw new Error("Existing reconciliation");
 return {...current,category,resolution:"keep",partner:null};
}
module.exports={reviewFields,canComplete,completeReview};
