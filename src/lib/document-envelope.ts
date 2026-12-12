import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
// Bounds memory. Deposits are limited to 10 MB by the vault; a complete dossier can be larger.
const MAX_BYTES=64*1024*1024;
const aad=(companyId:string,documentId:string)=>{if(!companyId.trim()||!documentId.trim()||companyId.length>200||documentId.length>200)throw Error('Invalid scope');return Buffer.from(JSON.stringify(['tender360-document-v1',companyId,documentId]))};
export function sealDocument(bytes:Buffer,key:Buffer,companyId:string,documentId:string){
 if(key.length!==32||!bytes.length||bytes.length>MAX_BYTES)throw Error('Invalid document envelope');
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(aad(companyId,documentId));
 const encrypted=Buffer.concat([cipher.update(bytes),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),encrypted]);
}
export function openDocument(envelope:Buffer,key:Buffer,companyId:string,documentId:string){
 if(key.length!==32||envelope.length<=28||envelope.length>MAX_BYTES+28)throw Error('Invalid document envelope');
 const cipher=createDecipheriv('aes-256-gcm',key,envelope.subarray(0,12));cipher.setAAD(aad(companyId,documentId));cipher.setAuthTag(envelope.subarray(12,28));
 return Buffer.concat([cipher.update(envelope.subarray(28)),cipher.final()]);
}
