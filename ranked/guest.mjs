import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {check} from './rooms.mjs';

const digest=link=>createHash('sha256').update(link).digest();

export function newGuestLink(previous){
 check(!previous?.session,'The guest has already joined.');
 const link=randomBytes(32).toString('base64url');
 return {link,record:{digest:digest(link).toString('hex')}};
}

export function bindGuest(record,link,session,publicGuest=false){
 if(record?.session){
  check(record.session===session,'The guest link has already been used.');
  return record;
 }
 if(publicGuest&&!link)return {session};
 check(record?.digest&&typeof link==='string'&&/^[\w-]{43}$/.test(link)&&
  timingSafeEqual(digest(link),Buffer.from(record.digest,'hex')),'The guest link is invalid or was replaced.');
 return {session};
}

// Multi-seat helpers (v8 mixed multiplayer) preserving full backward compatibility
// with legacy single-seat v7 guest.json ({ digest } or { session }).
export function readGuestSlot(record,seat=0){
 if(!record)return null;
 if(record.slots)return record.slots[String(seat)]??null;
 return seat===0?record:null;
}

export function setGuestSlot(record,seat,slotRecord){
 if(seat===0&&!record?.slots)return slotRecord;
 const base=record?.slots?{...record.slots}:(record?{'0':record}:{});
 return {slots:{...base,[String(seat)]:slotRecord}};
}

export function newGuestSeatLink(record,seat=0){
 const prev=readGuestSlot(record,seat);
 const {link,record:nextSlot}=newGuestLink(prev);
 return {link,record:setGuestSlot(record,seat,nextSlot)};
}

export function bindGuestSeat(record,seat,link,session,publicGuest=false){
 const prev=readGuestSlot(record,seat);
 const nextSlot=bindGuest(prev,link,session,publicGuest);
 return nextSlot===prev?record:setGuestSlot(record,seat,nextSlot);
}
