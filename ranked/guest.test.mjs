import test from 'node:test';
import assert from 'node:assert/strict';
import {bindGuest,newGuestLink,newGuestSeatLink,bindGuestSeat,readGuestSlot} from './guest.mjs';
import {createRoom,guestSeatsOf,present,startMessage,update} from './rooms.mjs';

const terms={humans:1,npcs:5,rounds:15,visibility:'private',guest:true};

test('a guest lobby reserves a sponsored seat and identifies the payout recipient in the signed start',()=>{
 const room=createRoom('organizer',terms,'sponsor');
 assert.equal(room.seats[0].address,'sponsor');
 assert.equal(present(room,'spectator'),null);
 const view=present(room,'organizer');
 assert.equal(view.ready,true);
 const position=view.positions.findIndex(p=>p.canMove);
 assert.notEqual(position,-1);
 update(room,'organizer',{op:'position',position,revision:0});
 assert.equal(room.config.capitals[0],position);
 assert.match(startMessage(room,'10000','nonce'),/All payouts go to the sponsor/);
 assert.throws(()=>createRoom('organizer',terms),/sponsor is unavailable/);
 for(const change of [{humans:0},{humans:1,guests:2},{funding:'players'}]){
  assert.throws(()=>createRoom('organizer',{...terms,...change},'sponsor'),/sponsored or maker-funded|funding mode/);
 }
 const pub=createRoom('maker',{...terms,funding:'maker',visibility:'public'},'sponsor');
 assert.equal(pub.config.visibility,'public');
 assert.match(startMessage(pub,'10000','nonce'),/public Open Games board/);
});

test('mixed multiplayer rooms combine wallet players and multiple browser guest seats',()=>{
 const room=createRoom('maker',{humans:3,npcs:1,rounds:30,visibility:'public',funding:'maker',guests:2},'sponsor');
 assert.deepEqual(guestSeatsOf(room.config),[1,2]);
 assert.equal(room.config.guestMask,(1<<1)|(1<<2));
 assert.equal(room.seats[0].address,'maker');
 assert.equal(room.seats[1].address,'sponsor');
 assert.equal(room.seats[1].guest,true);
 assert.equal(room.seats[2].address,'sponsor');
 assert.equal(room.seats[2].guest,true);
 assert.equal(present(room,'maker').ready,true);

 // Multi-seat private & public link binding
 const issued1=newGuestSeatLink(null,1);
 const issued2=newGuestSeatLink(issued1.record,2);
 const bound1=bindGuestSeat(issued2.record,1,issued1.link,'browser-1',false);
 assert.equal(readGuestSlot(bound1,1).session,'browser-1');
 assert.equal(readGuestSlot(bound1,2).session,undefined);
 assert.throws(()=>bindGuestSeat(bound1,2,issued1.link,'browser-2',false),/invalid or was replaced/);
 const bound2=bindGuestSeat(bound1,2,issued2.link,'browser-2',false);
 assert.equal(readGuestSlot(bound2,2).session,'browser-2');
});

test('public Play by Link allows first browser to claim without a secret token and blocks second browser',()=>{
 const claimed=bindGuest(null,null,'browser A',true);
 assert.deepEqual(claimed,{session:'browser A'});
 assert.equal(bindGuest(claimed,null,'browser A',true),claimed);
 assert.throws(()=>bindGuest(claimed,null,'browser B',true),/already been used/);
 assert.throws(()=>bindGuest(null,null,'browser A',false),/invalid or was replaced/);
});

test('only the latest link can be redeemed and only the claiming browser can resume',()=>{
 const first=newGuestLink();
 const second=newGuestLink(first.record),otherMatch=newGuestLink();
 assert.equal(JSON.stringify(second.record).includes(second.link),false);
 assert.throws(()=>bindGuest(second.record,first.link,'browser A'),/invalid or was replaced/);
 assert.throws(()=>bindGuest(second.record,otherMatch.link,'browser A'),/invalid or was replaced/);
 const claimed=bindGuest(second.record,second.link,'browser A');
 assert.deepEqual(claimed,{session:'browser A'});
 const restarted=JSON.parse(JSON.stringify(claimed));
 assert.equal(bindGuest(restarted,null,'browser A'),restarted);
 assert.throws(()=>bindGuest(restarted,second.link,'browser B'),/already been used/);
 assert.throws(()=>newGuestLink(restarted),/already joined/);
});
