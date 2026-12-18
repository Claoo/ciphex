import {mkdir,open,writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {simulate,choices} from '../design/local-replay-lab/model.mjs';
const out=new URL('../artifacts/backend-implementation/study/',import.meta.url);
await mkdir(out,{recursive:true});
const raw=await open(new URL('games.ndjson',out),'w'),groups=[];
const wilson=(wins,n)=>{const z=1.96,p=wins/n,d=1+z*z/n,a=(p+z*z/(2*n))/d,b=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;return [a-b,a+b];};
try{
 for(const profile of ['adaptive','legacy'])for(let seats=2;seats<=8;seats++)for(const rounds of profile==='adaptive'?choices(seats):[30]){
  let wins=0,moves=0,reserveSpent=0;const seatWins=Array(seats).fill(0);
  for(let seed=0;seed<100;seed++){
   const r=simulate({seats,rounds,seed,first:seed%seats,profile});
   const final=r.frames.at(-1),record={config:r.config,...r.summary,reserveRemaining:final.reserves.reduce((a,b)=>a+b,0)};
   const c=record.counts;
   if(c.reserveSpent+c.reserveAbsorbed+c.reserveWithdrawn+c.reserveForfeited+record.reserveRemaining!==seats*r.config.reserve)throw Error('Reserve ledger mismatch');
   await raw.write(JSON.stringify(record)+'\n');moves+=record.moves;reserveSpent+=c.reserveSpent;
   if(record.winner>=0){wins++;seatWins[record.winner]++;}
  }
  groups.push({profile,seats,rounds,games:100,wins,winRate:wins/100,wilson95:wilson(wins,100),seatWins,meanMoves:moves/100,meanReserveSpent:reserveSpent/100});
  console.log(JSON.stringify(groups.at(-1)));
 }
}finally{await raw.close();}
const sources={};for(const file of ['design/local-replay-lab/model.mjs','ranked/tactics.mjs','ranked/public/profiles.mjs','ranked/public/maps.mjs','ranked/public/rules.mjs'])sources[file]=createHash('sha256').update(await readFile(new URL('../'+file,import.meta.url))).digest('hex');
await writeFile(new URL('summary.json',out),JSON.stringify({schema:1,source:'clear-synthetic-not-FHE',seeds:[0,99],games:groups.length*100,sources,groups},null,2));
