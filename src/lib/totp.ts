import { createHmac,timingSafeEqual,randomBytes } from 'node:crypto';
const ALPHABET='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function encodeBase32(bytes:Uint8Array) {
 let acc=0,bits=0,result='';
 for(const byte of bytes){acc=(acc<<8)|byte;bits+=8;while(bits>=5){bits-=5;result+=ALPHABET[(acc>>>bits)&31]}}
 if(bits)result+=ALPHABET[(acc<<(5-bits))&31];
 return result;
}
export function generateTotpSecret(){return randomBytes(20)}
export function totpCode(secret:Uint8Array,step:number,digits=6) {
 if(secret.length<20||!Number.isSafeInteger(step)||step<0||![6,8].includes(digits))throw new Error('Invalid TOTP input');
 const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(step));
 const mac=createHmac('sha1',secret).update(counter).digest();
 const offset=mac[mac.length-1]&15;
 return String((mac.readUInt32BE(offset)&0x7fffffff)%(10**digits)).padStart(digits,'0');
}
// Returns the matched counter. Caller MUST persist it atomically and reject replay.
export function matchTotpStep(secret:Uint8Array,code:string,unixSeconds:number,lastAcceptedStep:number|null){
 if(!/^\d{6}$/.test(code)||!Number.isFinite(unixSeconds)||unixSeconds<0)return null;
 const current=Math.floor(unixSeconds/30);
 for(const step of [current,current-1,current+1]){
  if(step<0||(lastAcceptedStep!==null&&step<=lastAcceptedStep))continue;
  if(timingSafeEqual(Buffer.from(totpCode(secret,step)),Buffer.from(code)))return step;
 }
 return null;
}
