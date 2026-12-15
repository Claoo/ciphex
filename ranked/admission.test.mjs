import assert from 'node:assert/strict';
import test from 'node:test';
import {matchBudget} from './admission.mjs';

const terms={config:{humans:2,npcs:6,rounds:50},fees:{gasPrice:950000n,maxFeePerGas:1854576n},
 createGas:7_915_710n,free:3,share:'14386980523854',balance:4_850_000_000_000_000n,
 held:1240,sponsored:284,treasury:3625};
// The measured Sepolia fee cap was 1,854,576 wei with a 950,000 wei effective price.
test('rejects Octans with the previous sponsor budget and offers a full-round quote after refill',()=>{
 assert.match(matchBudget(terms).reason,/insufficient gas budget/);
 const quote=matchBudget({...terms,share:'681053647190520'});
 assert.equal(quote.reason,'');
 assert.equal(quote.required,'1624500000000000');
});

test('reserves the whole amount across free slots and gates sponsor balance and test credits',()=>{
 const room={...terms,config:{humans:1,npcs:1,rounds:5},createGas:2_952_678n,
  share:'30000000000000',fees:{gasPrice:950000n,maxFeePerGas:1854576n}};
 const quote=matchBudget(room);
 assert.equal(quote.reason,'');
 assert(BigInt(quote.required)>BigInt(room.share));
 assert.match(matchBudget({...room,treasury:0}).reason,/test tokens/);
 assert.match(matchBudget({...room,balance:0n}).reason,/gas budget/);
 assert.match(matchBudget({...room,free:0}).reason,/match slots/);
});

test('accounts for upfront gas at the maximum fee and for shared deployments',()=>{
 const room={...terms,config:{humans:1,npcs:1,rounds:5},fees:{gasPrice:1n,maxFeePerGas:1854576n}};
 const quote=matchBudget(room);
 assert.equal(quote.required,'18350358163488');
 assert(BigInt(matchBudget({...room,createGas:0n,deploymentGas:30_000_000n}).required)>
  BigInt(matchBudget({...room,createGas:0n}).required));
});
