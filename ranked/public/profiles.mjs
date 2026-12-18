// Public economic profiles. Missing identifiers always retain historical semantics.
export const ADAPTIVE='ranked-v9-adaptive-1';
export const LEGACY='ranked-v9-legacy';
export const modes=Object.freeze(['blitz','standard','campaign']);
export const legacyRounds=Object.freeze([5,15,30,50]);
export function ruleset(config={}){
 const id=config.rulesetId;
 if(id==null)return config.version>=9?LEGACY:'ranked-legacy';
 if(id!==ADAPTIVE&&id!==LEGACY)throw Error('Unknown ruleset');
 if(config.version!==9)throw Error('Ruleset requires version 9');
 return id;
}
export function modeRounds(seats){
 if(!Number.isInteger(seats)||seats<2||seats>8)throw Error('Invalid seats');
 return seats<=3?[20,30,45]:seats<=5?[25,35,50]:[25,40,60];
}
export function reserveFor(config){
 const t=config.rounds;
 if(!Number.isInteger(t)||t<1||t>60)throw Error('Invalid rounds');
 if(ruleset(config)!==ADAPTIVE)return t<=15?10:20;
 const n=config.humans+config.npcs;
 modeRounds(n);
 return (t<=15?10:t<=25?15:t<=40?20:25)+(n>=6&&t>=20?5:0);
}
export function publicModes(seats,id=ADAPTIVE){
 if(id!==ADAPTIVE)return legacyRounds.map(rounds=>({mode:String(rounds),rounds}));
 return modeRounds(seats).map((rounds,i)=>({mode:modes[i],rounds}));
}
export function validateProfile(config,{publicLobby=true}={}){
 const id=ruleset(config),n=config.humans+config.npcs;
 modeRounds(n);
 const allowed=id===ADAPTIVE?modeRounds(n):legacyRounds;
 if(publicLobby?!allowed.includes(config.rounds):!Number.isInteger(config.rounds)||config.rounds<1||config.rounds>(id===ADAPTIVE?60:50))throw Error('Invalid rounds for ruleset');
 if(config.mode!=null&&id===ADAPTIVE&&modeRounds(n)[modes.indexOf(config.mode)]!==config.rounds)throw Error('Mode and rounds differ');
 return id;
}
export function selectMode(seats,mode='standard'){
 if(!modes.includes(mode))throw Error('Invalid mode');
 return {rulesetId:ADAPTIVE,mode,rounds:modeRounds(seats)[modes.indexOf(mode)]};
}
