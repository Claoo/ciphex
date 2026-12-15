// Earlier checkpoints saved rendered Romanian descriptions. Translate them
// when serving a frame so the original journal remains intact.
const legacyReasons=[
 [/^Atacă ([A-Z]\d+)( din mai multe sisteme)? pentru că (.+)\.$/,(_match,target,multiple,reason)=>{
  const clause={
   'capitala poate aduce fragmentele G/S ale adversarului':'the capital may yield the opponent’s G/S fragments',
   'aici poate găsi fragmente noi':'it may contain new fragments',
   'deschide o rută spre alte sisteme':'it opens a route to other systems',
  }[reason];
  return clause?'Attacks '+target+(multiple?' from multiple systems':'')+' because '+clause+'.':null;
 }],
 [/^(Mută trupe spre|Întărește) ([A-Z]\d+) pentru a pregăti atacul asupra ([A-Z]\d+)\.$/,
  (_match,action,system,target)=>(action==='Mută trupe spre'?'Transfers troops to ':'Reinforces ')+system+' to prepare an attack on '+target+'.'],
 [/^A ales ([A-Z]\d+) după Defence (\d+) și sprijinul vecinilor proprii\.$/,
  (_match,target,defence)=>'Targeted '+target+' based on Defence '+defence+' and support from nearby systems.'],
 [/^Întărește frontiera pentru următorul atac\.$/,'Reinforces the frontier for the next attack.'],
 [/^Nu are un atac suficient sau o întărire utilă\.$/,'Passes. There is no viable attack or useful reinforcement.'],
 [/^Nu are o țintă accesibilă sau o întărire utilă\. Așteaptă schimbarea frontierei\.$/,'Passes while waiting for the frontier to change.'],
];

export function englishReason(reason){
 if(!reason)return reason;
 for(const [pattern,translation] of legacyReasons){
  const match=reason.match(pattern);
  if(match)return typeof translation==='string'?translation:translation(...match);
 }
 return reason;
}
