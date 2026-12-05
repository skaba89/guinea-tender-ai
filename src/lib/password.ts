import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
const N=32768, r=8, p=3;
function derive(password:string,salt:Buffer):Promise<Buffer>{
  return new Promise((resolve,reject)=>scrypt(password,salt,64,{N,r,p,maxmem:64*1024*1024},(error,key)=>error?reject(error):resolve(key)));
}
export async function hashPassword(password:string){
  if(typeof password!=='string'||password.length<12||Buffer.byteLength(password,'utf8')>1024) throw new Error('Invalid password length');
  const salt=randomBytes(16);
  return 'scrypt-v1:'+salt.toString('hex')+':'+(await derive(password,salt)).toString('hex');
}
export async function verifyPassword(password:string,stored:string){
  if(typeof password!=='string'||Buffer.byteLength(password,'utf8')>1024||typeof stored!=='string'||!/^scrypt-v1:[a-f0-9]{32}:[a-f0-9]{128}$/.test(stored)) return false;
  const [,salt,digest]=stored.split(':');
  return timingSafeEqual(await derive(password,Buffer.from(salt,'hex')),Buffer.from(digest,'hex'));
}
