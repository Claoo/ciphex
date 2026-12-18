import assert from 'node:assert/strict';
import test from 'node:test';
import {matchBudget} from './admission.mjs';

const terms={config:{humans:2,npcs:6,rounds:50},fees:{gasPrice:950000n,maxFeePerGas:1854576n},
 createGas:7_915_710n,free:3,share:'14386980523854',balance:4_850_000_000_000_000n,
 held:1240,sponsored:284,treasury:3625};
// The measured Sepolia fee cap was 1,854,576 wei with a 950,000 wei effective price.
test('Octans admission uses the actual sponsor balance, not the old fixed pool share',()=>{
 assert.match(matchBudget({...terms,balance:100n}).reason,/insufficient gas balance/);
 const quote=matchBudget(terms);
 assert.equal(quote.reason,'');
 assert.equal(quote.required,'1624500000000000');
});

test('forecasts the whole match and gates sponsor balance, pending transactions and test credits',()=>{
 const room={...terms,config:{humans:1,npcs:1,rounds:5},createGas:2_952_678n,
  share:'30000000000000',fees:{gasPrice:950000n,maxFeePerGas:1854576n}};
 const quote=matchBudget(room);
 assert.equal(quote.reason,'');
 assert(BigInt(quote.required)>BigInt(room.share));
 assert.match(matchBudget({...room,treasury:0}).reason,/test tokens/);
 assert.match(matchBudget({...room,balance:0n}).reason,/gas balance/);
 assert.match(matchBudget({...room,gasAvailable:'0'}).reason,/gas balance/);
 assert.match(matchBudget({...room,free:0}).reason,/match slots/);
});

test('quotes above the former per-match ceiling are allowed and maker prepayment is not capped',()=>{
 const funded={...terms,balance:10n**18n,fees:{gasPrice:3_000_000n,maxFeePerGas:6_000_001n}};
 const quote=matchBudget(funded);
 assert.equal(quote.reason,'');assert(BigInt(quote.required)>2_000_000_000_000_000n);
 const maker=matchBudget({...funded,balance:0n,config:{...funded.config,funding:'maker'},held:0,sponsored:0,treasury:0});
 assert.equal(maker.reason,'');assert.equal(maker.available,maker.required);
});

test('Lyra low-price quote is a forecast, independent of wallet execution limits',()=>{
 const quote=matchBudget({...terms,config:{humans:1,npcs:4,rounds:50},createGas:0n,balance:10n**18n,fees:{gasPrice:31n,maxFeePerGas:63n}});
 assert.equal(quote.required,'33182400000');assert.equal(quote.available,'1000000000000000000');assert.equal(quote.reason,'');
});

test('accounts for upfront gas at the maximum fee and for shared deployments',()=>{
 const room={...terms,config:{humans:1,npcs:1,rounds:5},fees:{gasPrice:1n,maxFeePerGas:1854576n}};
 const quote=matchBudget(room);
 assert.equal(quote.required,'18350358163488');
 assert(BigInt(matchBudget({...room,createGas:0n,deploymentGas:30_000_000n}).required)>
  BigInt(matchBudget({...room,createGas:0n}).required));
});
