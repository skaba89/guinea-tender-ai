import { createCipheriv,createDecipheriv,randomBytes } from 'node:crypto';
function keyCheck(key:Buffer){if(key.length!==32)throw new Error('Invalid MFA encryption key')}
function context(userId:string){if(!userId.trim())throw new Error('Missing user identity');return Buffer.from('tender360:mfa:v1:'+userId)}
export function sealMfaSecret(secret:Uint8Array,key:Buffer,userId:string){
 keyCheck(key);if(secret.length!==20)throw new Error('Invalid MFA secret');
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
 cipher.setAAD(context(userId));
 const encrypted=Buffer.concat([cipher.update(secret),cipher.final()]);
 return ['v1',iv.toString('hex'),cipher.getAuthTag().toString('hex'),encrypted.toString('hex')].join(':');
}
export function openMfaSecret(value:string,key:Buffer,userId:string){
 keyCheck(key);
 if(!/^v1:[a-f0-9]{24}:[a-f0-9]{32}:[a-f0-9]{40}$/.test(value))throw new Error('Invalid MFA envelope');
 const [,iv,tag,data]=value.split(':');
 const decipher=createDecipheriv('aes-256-gcm',key,Buffer.from(iv,'hex'));
 decipher.setAAD(context(userId));decipher.setAuthTag(Buffer.from(tag,'hex'));
 return Buffer.concat([decipher.update(Buffer.from(data,'hex')),decipher.final()]);
}
