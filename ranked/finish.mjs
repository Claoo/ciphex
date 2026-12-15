export function finishStatus({frame,order,recorded,players,systems,prizes,payoutConfirmed,complete}){
 if(!frame)return null;
 const published=!frame.ended&&(order?.confirmed&4)!==0?recorded('publish '+frame.step):null;
 if(!frame.ended&&!published)return null;
 const grantTotal=Math.ceil(systems/12);
 let grants=0,awards=0;
 for(let offset=0;offset<systems;offset+=12)if(recorded('grant '+offset))grants++;
 if(prizes)for(let seat=0;seat<players;seat++)if(recorded('award '+seat))awards++;
 return {
  winner:published?order.seat:frame.winner,
  moves:frame.step+(published?1:0),
  resultHash:published?.hash??frame.move?.hash,
  finalViewReady:frame.ended,
  awards,awardTotal:prizes?players:0,
  settled:Boolean(recorded('settle')),
  payoutConfirmed,grants,grantTotal,complete,
 };
}
