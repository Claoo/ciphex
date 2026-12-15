import assert from 'node:assert/strict';
import test from 'node:test';
import {finishStatus} from './finish.mjs';

const view=({frame={step:40,ended:false,winner:4},order,receipts=[],payoutConfirmed=false,complete=false}={})=>
 finishStatus({frame,order,players:4,systems:49,prizes:true,payoutConfirmed,complete,
  recorded:label=>receipts.find(r=>r.label===label&&r.status===1)});

test('only the confirmed publication opens the finish screen before player views are ready',()=>{
 const order={seat:3,confirmed:7,data:'private'};
 const receipt={label:'publish 40',hash:'receipt',status:1};
 assert.equal(view({order}),null);
 assert.equal(view({order,receipts:[{...receipt,status:0}]}),null);
 assert.equal(view({order,receipts:[{...receipt,label:'publish 39'}]}),null);
 assert.equal(view({order:{...order,confirmed:3},receipts:[receipt]}),null);
 assert.deepEqual(view({order,receipts:[receipt]}),{
  winner:3,moves:41,resultHash:'receipt',finalViewReady:false,awards:0,awardTotal:4,
  settled:false,payoutConfirmed:false,grants:0,grantTotal:5,complete:false,
 });
});

test('terminal progress follows final views, verified payouts and confirmed replay batches',()=>{
 const frame={step:41,ended:true,winner:3,move:{hash:'result'}};
 const receipts=['award 0','award 1','award 2','award 3','settle','grant 0','grant 12']
  .map(label=>({label,status:1}));
 const finish=view({frame,receipts,payoutConfirmed:true});
 assert.deepEqual(finish,{
  winner:3,moves:41,resultHash:'result',finalViewReady:true,awards:4,awardTotal:4,
  settled:true,payoutConfirmed:true,grants:2,grantTotal:5,complete:false,
 });
 assert.equal(view({frame:{...frame,winner:4}}).winner,4);
});
