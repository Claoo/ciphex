import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {check} from './rooms.mjs';

const digest=link=>createHash('sha256').update(link).digest();

export function newGuestLink(previous){
 check(!previous?.session,'The guest has already joined.');
 const link=randomBytes(32).toString('base64url');
 return {link,record:{digest:digest(link).toString('hex')}};
}

export function bindGuest(record,link,session){
 if(record?.session){
  check(record.session===session,'The guest link has already been used.');
  return record;
 }
 check(record?.digest&&typeof link==='string'&&/^[\w-]{43}$/.test(link)&&
  timingSafeEqual(digest(link),Buffer.from(record.digest,'hex')),'The guest link is invalid or was replaced.');
 return {session};
}
