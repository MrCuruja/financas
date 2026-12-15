// Both callable and scheduled imports share a ten-minute lock, longer than their 540s timeout.
function importIsCoolingDown(state,now){
 const last=state?.lastImportAttemptMs;
 return Number.isFinite(last)&&now-last<600000;
}
module.exports={importIsCoolingDown};
