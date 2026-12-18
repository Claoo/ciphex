export function recoveryDecision({busy,finished,pause,stage,setupReady,unresolved,agreed}){
 if(finished)return {canRetry:false,reason:'Match is already finished.'};
 if(busy)return {canRetry:false,reason:'The worker is running; a duplicate retry is not allowed.'};
 if(unresolved||agreed)return {canRetry:false,reason:'Unresolved transaction or cancellation requires manual review.'};
 if(setupReady)return {canRetry:true,reason:'Resume the existing recoverable setup operation.'};
 if(pause&&/funds|gas|budget|estimate/i.test(pause)&&!/state differs|mismatch|revert|review/i.test(pause)&&/^(act \d+|publish \d+|order|input|seed \d+|proof|private|create|shield)$/.test(stage))return {canRetry:true,reason:'Recheck funding and the existing operation. Existing nonce and transaction guards remain active.'};
 return {canRetry:false,reason:pause?'This pause requires manual diagnosis; no automatic recovery is approved.':'The match is not paused. Waiting for a player is not a blocked transaction.'};
}
