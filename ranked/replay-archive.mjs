// Called only after settlement grant + observer decryption, never for a live API.
const integer=v=>Number.isSafeInteger(v)&&v>=0;
export function reconstructObserver(map,frames,final,{version=9}={}){
 if(!frames.length)return [];
 const size=map.cells.length;
 if(final.balances.length!==size||final.fragments.length!==size)throw Error('Incomplete observer state');
 let balances=final.balances.map(v=>integer(v)?v:null);
 const result=frames.map(()=>({balances:null,fragments:null}));
 for(let k=frames.length-1;k>=0;k--){
  result[k].balances=balances.slice();
  if(!k)break;
  const f=frames[k],prev=frames[k-1],p=f.move;
  if(!p) {balances=Array(size).fill(null);continue;}
  const own=prev.views?.[p.seat],after=f.views?.[p.seat];
  if(p.kind===4){
   for(let j=0;j<size;j++)if(prev.owners[j]===p.seat)balances[j]=integer(own?.balances?.[j])?own.balances[j]:null;
   continue;
  }
  if(!p.kind||!(p.result&1))continue;
  const src=(p.sources??[]).filter(j=>j!==255);
  let spent=null;
  if(p.kind===1&&!(p.result&2))spent=1;
  else if(p.kind===3&&integer(own?.reserve)&&integer(after?.reserve))spent=own.reserve-after.reserve;
  else if(src.every(j=>integer(own?.balances?.[j])&&integer(after?.balances?.[j])))spent=src.reduce((sum,j)=>sum+own.balances[j]-after.balances[j],0);
  for(const j of src)balances[j]=integer(own?.balances?.[j])?own.balances[j]:null;
  const owner=prev.owners[p.target],known=owner<map.n?prev.views?.[owner]?.balances?.[p.target]:undefined;
  if(integer(known))balances[p.target]=known;
  else balances[p.target]=integer(balances[p.target])&&integer(spent)&&balances[p.target]>=spent?balances[p.target]-spent:null;
 }
 if(version<9){
  // Keep the historical format; v9 inheritance logic must not reinterpret v7/v8.
  for(const f of result)f.fragments=final.fragments.slice();
  return result;
 }
 let fragments=final.fragments.map(v=>integer(v)&&v<=8191?v:null);
 for(const home of map.homes)fragments[home]=0;
 result[0].fragments=fragments.slice();
 for(let k=1;k<frames.length;k++){
  const p=frames[k].move,prev=frames[k-1];
  if(p?.kind===1&&(p.result&2)){
   const victim=prev.owners[p.target];
   if(victim<map.n&&map.homes[victim]===p.target&&(prev.alive&(1<<victim))){
    const known=prev.views?.[victim]?.types;
    fragments[p.target]=integer(known)&&integer(fragments[p.target])?fragments[p.target]|(known&1023):null;
   }
  }
  result[k].fragments=fragments.slice();
 }
 // Incomplete or incompatible history must not manufacture historical values.
 for(let j=0;j<size;j++)if(fragments[j]!==final.fragments[j])for(const f of result)f.fragments[j]=null;
 // The final decrypted snapshot remains authoritative even if history is incomplete.
 result.at(-1).fragments=final.fragments.map(v=>integer(v)&&v<=8191?v:null);
 return result;
}
