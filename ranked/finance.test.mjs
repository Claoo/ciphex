import assert from 'node:assert/strict';
import test from 'node:test';
import {finalStandings,seatFinances} from './public/finance.mjs';

const economy={entry:32.5,rate:0.5};

test('Triangulum closing positions and payouts are reported separately',()=>{
 const players=[
  {reserve:0,balances:{4:41},types:7999},
  {reserve:11,balances:{2:27},types:8191},
  {reserve:20,balances:{20:11},types:7675},
 ];
 const result=players.map(view=>seatFinances(economy,view,true));
 assert.deepEqual(result.map(x=>[x.invested,x.position,x.profit,x.paid]),[
  [32.5,20.5,-12,0],[32.5,19,-13.5,0],[32.5,15.5,-17,0],
 ]);
});

test('withdrawal eligibility does not change game P/L',()=>{
 const view={reserve:30,balances:{2:40},types:0};
 assert.deepEqual(seatFinances(economy,view,true),{
  invested:32.5,position:35,profit:2.5,paid:0,withdrawable:0,
 });
 assert.equal(seatFinances(economy,{...view,types:7168},true).withdrawable,35);
});

test('eliminated reserve and missing private views are distinguished from paid withdrawals',()=>{
 const view={reserve:30,balances:{},types:7168};
 assert.equal(seatFinances(economy,view,false).profit,-32.5);
 assert.equal(seatFinances(economy,{...view,paid:40},false).profit,7.5);
 assert.equal(seatFinances(economy,undefined,true).profit,null);
});

test('Orion game winner and standings by game money can differ',()=>{
 const frame={
  winner:5,alive:0b111101,
  views:[[38,2],[0,2],[51,20],[18,11],[17,2],[41,20]].map(([troops,reserve])=>({balances:{0:troops},reserve})),
 };
 const rows=finalStandings(economy,frame,6);
 assert.deepEqual(rows.map(({seat,place,total})=>[seat,place,total]),[
  [2,1,35.5],[5,2,30.5],[0,3,20],[3,4,14.5],[4,5,9.5],[1,6,0],
 ]);
 assert.equal(rows[1].status,'Winner');
 assert.deepEqual(rows.slice(0,2).map(row=>[row.profit,row.paid]),[[3,0],[-2,0]]);
});

test('settled prize and earlier withdrawals add value while U recovery is counted once',()=>{
 const frame={winner:1,alive:0b011,views:[
  {reserve:0,balances:{4:40}},
  {reserve:6,balances:{2:4},paid:2},
  {reserve:24,balances:{}},
 ]};
 const awards={payouts:[{paid:20,protected:20,prize:0},{paid:50,protected:5,prize:45},{paid:12,protected:12,prize:0}]};
 const rows=finalStandings(economy,frame,3,awards);
 assert.deepEqual(rows.map(({seat,position,paid,total})=>[seat,position,paid,total]),[
  [1,5,52,52],[0,20,20,20],[2,0,12,12],
 ]);
});

test('equal totals share a place and an unavailable closing view is unranked',()=>{
 const frame={winner:4,alive:0b1111,views:[
  {reserve:10,balances:{}},{reserve:10,balances:{}},{reserve:0,balances:{}},
 ]};
 assert.deepEqual(finalStandings(economy,frame,4).map(({place,total})=>[place,total]),[
  [1,5],[1,5],[3,0],[null,null],
 ]);
});

test('v9 seatFinances separates total position from linked protectedPosition and withdrawable',()=>{
 const map={
  n:2,homes:[0,4],linkedSupply:true,
  links:[
   [1,-1,-1,-1,-1,-1],
   [2,-1,-1,0,-1,-1],
   [3,-1,-1,1,-1,-1],
   [4,-1,-1,2,-1,-1],
   [3,-1,-1,-1,-1,-1],
  ],
 };
 const owners=[0,0,1,0,1];
 const view={reserve:10,balances:{0:6,1:4,3:12},types:7168};
 const fin=seatFinances(economy,view,true,{board:map,owners,seat:0});
 assert.deepEqual(fin,{
  invested:32.5,
  position:16,
  protectedPosition:10,
  profit:-16.5,
  paid:0,
  withdrawable:10,
 });
 assert.equal(seatFinances(economy,{...view,types:1023},true,{board:map,owners,seat:0}).withdrawable,0);
});

test('v9 finalStandings applies Q1:B noDrawRefund, Q2:A winner loot, and never inflates non-U losers',()=>{
 const map={
  n:3,homes:[0,3,5],linkedSupply:true,
  links:[
   [1,-1,-1,-1,-1,-1],
   [2,-1,-1,0,-1,-1],
   [3,-1,-1,1,-1,-1],
   [4,-1,-1,2,-1,-1],
   [5,-1,-1,3,-1,-1],
   [4,-1,-1,-1,-1,-1],
  ],
 };
 const owners=[0,0,1,1,0,2];
 const frame={
  winner:1,alive:0b011,owners,
  views:[
   {reserve:10,balances:{0:8,1:4,4:14},types:1023},
   {reserve:4,balances:{2:6,3:6},types:8191},
   {reserve:20,balances:{},types:0,paid:12},
  ],
 };
 const settlement={
  payouts:[
   {protected:0,prize:0,loot:0,stakeRefund:0,paid:0},
   {protected:8,prize:45,loot:18,stakeRefund:0,paid:71},
   {protected:0,prize:0,loot:0,stakeRefund:0,paid:0},
  ],
 };
 const rows=finalStandings(economy,frame,3,settlement,{version:9,board:map});
 assert.deepEqual(rows.map(({seat,place,position,protectedPosition,loot,stakeRefund,total,paid})=>[
  seat,place,position,protectedPosition,loot,stakeRefund,total,paid,
 ]),[
  [1,1,8,8,18,0,71,71],
  [2,2,0,0,0,0,12,12],
  [0,3,18,11,0,0,0,0],
 ]);
});
