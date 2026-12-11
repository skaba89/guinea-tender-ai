import {mkdir,writeFile,readFile,link,unlink} from 'node:fs/promises';
import {join,isAbsolute} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {sealDocument,openDocument} from './document-envelope';
// Trusted server-side storage primitive. Root must be private and operator-controlled.
// Caller must authorize the company before invoking either operation.
const segment=(id:string)=>{if(!id.trim()||id.length>200)throw Error('Invalid scope');return createHash('sha256').update(id).digest('hex')};
function location(root:string,companyId:string,documentId:string){if(!isAbsolute(root))throw Error('Absolute private root required');return join(root,segment(companyId),segment(documentId)+'.enc')}
export async function storeVaultFile(root:string,companyId:string,documentId:string,bytes:Buffer,key:Buffer){
 const target=location(root,companyId,documentId),dir=join(root,segment(companyId)),temp=join(dir,randomUUID()+'.tmp');
 const envelope=sealDocument(bytes,key,companyId,documentId);
 await mkdir(dir,{recursive:true,mode:0o700});
 await writeFile(temp,envelope,{flag:'wx',mode:0o600});
 try{await link(temp,target)}finally{await unlink(temp)}
}
export async function loadVaultFile(root:string,companyId:string,documentId:string,key:Buffer){
 return openDocument(await readFile(location(root,companyId,documentId)),key,companyId,documentId);
}
