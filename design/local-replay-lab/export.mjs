import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {simulate,choices} from './model.mjs';
const out=new URL('../../artifacts/local-replay-backend/fixtures/',import.meta.url);
await mkdir(out,{recursive:true});
const records=[];
for(let seats=2;seats<=8;seats++){
 const replay=simulate({seats,rounds:choices(seats)[1],seed:42});
 const file=replay.map.name.toLowerCase()+'.json';
 await writeFile(new URL(file,out),JSON.stringify(replay)+'\n');
 records.push({file,seats,rounds:replay.config.rounds,moves:replay.summary.moves,winner:replay.summary.winner});
}
await writeFile(new URL('index.json',out),JSON.stringify({schema:1,source:'local-clear-synthetic-v9',records},null,2)+'\n');
console.log(JSON.stringify({directory:fileURLToPath(out),records}));
