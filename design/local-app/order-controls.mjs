// Each source keeps one unit. Friendly destinations share a capacity of ten.
export function sourceLimit(source,parts,kind,targetUnits){
 const others=Object.entries(parts).reduce((sum,[id,n])=>sum+(Number(id)===source.id?0:Number(n)||0),0);
 return Math.max(0,Math.min(source.max,kind===1?Infinity:10-targetUnits-others));
}
export function adjustPart(source,parts,kind,targetUnits,action){
 const max=sourceLimit(source,parts,kind,targetUnits),current=Number(parts[source.id])||0;
 const value=action==='zero'?0:action==='max'?max:current+(action==='plus'?1:-1);
 return {...parts,[source.id]:Math.max(0,Math.min(max,value))};
}
