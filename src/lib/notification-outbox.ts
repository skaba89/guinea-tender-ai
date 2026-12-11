import {chmod,mkdir,readFile,readdir,rename,rm,writeFile} from 'node:fs/promises';
import {dirname,isAbsolute,relative,join} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {assessNotificationRetry} from './notification-delivery-policy';
// Local file outbox. Records intent and sandbox attempts only. Never contacts a provider.

const channels=['email','whatsapp'] as const;
const templates=['deadline_reminder','new_opportunity','document_expiring'] as const;
const statuses=['pending','sandbox_recorded','failed_permanent'] as const;
const attemptStatuses=['sandbox_recorded','retry_scheduled','failed_permanent'] as const;
const recordKeys=['attempts','audit','channel','companyId','createdAt','dedupeKey','deliveryAuthorized','destinationHash','destinationHint','destinationId','id','retryDelaySeconds','status','template','updatedAt','userId'] as const;

export type NotificationChannel=typeof channels[number];
export type NotificationTemplate=typeof templates[number];
export type NotificationStatus=typeof statuses[number];
export type NotificationAudit={id:string;at:string;status:typeof attemptStatuses[number];attemptCount:number};
export type NotificationRecord={
 id:string;companyId:string;userId:string;channel:NotificationChannel;template:NotificationTemplate;dedupeKey:string;
 destinationHash:string|null;destinationHint:string|null;destinationId:string|null;status:NotificationStatus;
 attempts:number;retryDelaySeconds:number|null;deliveryAuthorized:false;createdAt:string;updatedAt:string;audit:NotificationAudit[];
};
export type EnqueueRefusal='consent_required'|'opted_out'|'invalid_channel'|'invalid_template'|'invalid_destination'|'invalid_scope';
export type EnqueueResult={ok:true;created:boolean;record:NotificationRecord}|{ok:false;reason:EnqueueRefusal};
export type SandboxFailure={status:number|null;retryAfterSeconds?:number};
type PreferenceFile={userId:string;optedOut:Record<NotificationChannel,boolean>};

export class NotificationOutboxError extends Error{
 constructor(readonly status:400|404|409|500,message:string){super(message);this.name='NotificationOutboxError'}
}

function digest(value:string){return createHash('sha256').update(value).digest('hex')}
function errno(error:unknown){return error&&typeof error==='object'&&'code' in error?String((error as {code:unknown}).code):''}
function assertRoot(root:string){if(typeof root!=='string'||!isAbsolute(root))throw new NotificationOutboxError(500,'Absolute private root required');return root}
function isInside(root:string,target:string){const rel=relative(root,target);return rel!==''&&!rel.startsWith('..')&&!isAbsolute(rel)}
function isId(value:unknown):value is string{return typeof value==='string'&&value.length>0&&value.length<=200&&value.trim()===value}
function isChannel(value:unknown):value is NotificationChannel{return typeof value==='string'&&(channels as readonly string[]).includes(value)}
function isTemplate(value:unknown):value is NotificationTemplate{return typeof value==='string'&&(templates as readonly string[]).includes(value)}
function isIso(value:unknown):value is string{return typeof value==='string'&&Number.isFinite(Date.parse(value))}
function stamp(now?:Date){const date=now??new Date();if(Number.isNaN(date.getTime()))throw new NotificationOutboxError(400,'Invalid notification');return date.toISOString()}
function companyDir(root:string,companyId:string){return join(assertRoot(root),digest(companyId))}
function notificationPath(root:string,companyId:string,channel:string,template:string,dedupeKey:string){return join(companyDir(root,companyId),digest([companyId,channel,template,dedupeKey].join('\0'))+'.json')}
function preferencePath(root:string,companyId:string,userId:string){return join(companyDir(root,companyId),'prefs',digest(userId)+'.json')}

async function prepare(root:string,path:string){
 const base=assertRoot(root),dir=dirname(path);
 await mkdir(dir,{recursive:true,mode:0o700});
 let current=dir;
 while(isInside(base,current)){await chmod(current,0o700);current=dirname(current)}
}
async function writeExclusive(root:string,path:string,body:unknown){
 await prepare(root,path);
 await writeFile(path,JSON.stringify(body),{flag:'wx',mode:0o600});
 await chmod(path,0o600);
}
async function replacePrivate(root:string,path:string,body:unknown){
 await prepare(root,path);
 const tmp=join(dirname(path),`.${randomUUID()}.tmp`);
 try{await writeFile(tmp,JSON.stringify(body),{flag:'wx',mode:0o600});await chmod(tmp,0o600);await rename(tmp,path);await chmod(path,0o600)}
 catch(error){await rm(tmp,{force:true});throw error}
}

function parsePreference(text:string,userId:string):PreferenceFile{
 let value:unknown;try{value=JSON.parse(text)}catch{throw new NotificationOutboxError(500,'Invalid outbox preference')}
 if(!value||typeof value!=='object'||Array.isArray(value))throw new NotificationOutboxError(500,'Invalid outbox preference');
 const row=value as Record<string,unknown>;
 if(Object.keys(row).sort().join()!=='optedOut,userId'||row.userId!==userId||!row.optedOut||typeof row.optedOut!=='object'||Array.isArray(row.optedOut))throw new NotificationOutboxError(500,'Invalid outbox preference');
 const opted=row.optedOut as Record<string,unknown>;
 if(Object.keys(opted).sort().join()!=='email,whatsapp'||typeof opted.email!=='boolean'||typeof opted.whatsapp!=='boolean')throw new NotificationOutboxError(500,'Invalid outbox preference');
 return {userId,optedOut:{email:opted.email,whatsapp:opted.whatsapp}};
}
function parseAudit(value:unknown,attempts:number):NotificationAudit[]{
 if(!Array.isArray(value)||value.length!==attempts)throw new NotificationOutboxError(500,'Invalid outbox record');
 return value.map((entry,index)=>{
  if(!entry||typeof entry!=='object'||Array.isArray(entry))throw new NotificationOutboxError(500,'Invalid outbox record');
  const row=entry as Record<string,unknown>;
  if(Object.keys(row).sort().join()!=='at,attemptCount,id,status'||!isId(row.id)||!isIso(row.at)||typeof row.status!=='string'||!(attemptStatuses as readonly string[]).includes(row.status)||row.attemptCount!==index+1)throw new NotificationOutboxError(500,'Invalid outbox record');
  return {id:row.id,at:row.at,status:row.status as NotificationAudit['status'],attemptCount:row.attemptCount};
 });
}
function parseRecord(text:string):NotificationRecord{
 let value:unknown;try{value=JSON.parse(text)}catch{throw new NotificationOutboxError(500,'Invalid outbox record')}
 if(!value||typeof value!=='object'||Array.isArray(value))throw new NotificationOutboxError(500,'Invalid outbox record');
 const row=value as Record<string,unknown>;
 if(Object.keys(row).sort().join()!==recordKeys.join())throw new NotificationOutboxError(500,'Invalid outbox record');
 const attempts=row.attempts;
 if(!isId(row.id)||!isId(row.companyId)||!isId(row.userId)||!isChannel(row.channel)||!isTemplate(row.template)||!isId(row.dedupeKey))throw new NotificationOutboxError(500,'Invalid outbox record');
 if(row.deliveryAuthorized!==false||(row.status!=='pending'&&row.status!=='sandbox_recorded'&&row.status!=='failed_permanent'))throw new NotificationOutboxError(500,'Invalid outbox record');
 if(typeof attempts!=='number'||!Number.isInteger(attempts)||attempts<0||attempts>5)throw new NotificationOutboxError(500,'Invalid outbox record');
 if((row.status==='pending'&&attempts>4)||(row.status!=='pending'&&attempts<1))throw new NotificationOutboxError(500,'Invalid outbox record');
 const hash=row.destinationHash,hint=row.destinationHint,destinationId=row.destinationId;
 if(!((hash===null&&hint===null)||(typeof hash==='string'&&/^[0-9a-f]{64}$/.test(hash)&&typeof hint==='string'&&hint.length===4&&hint.trim()===hint)))throw new NotificationOutboxError(500,'Invalid outbox record');
 if(!(destinationId===null||isId(destinationId))||(hash===null&&destinationId===null))throw new NotificationOutboxError(500,'Invalid outbox record');
 if(!(row.retryDelaySeconds===null||(typeof row.retryDelaySeconds==='number'&&Number.isInteger(row.retryDelaySeconds)&&row.retryDelaySeconds>=0&&row.retryDelaySeconds<=86400)))throw new NotificationOutboxError(500,'Invalid outbox record');
 if(!isIso(row.createdAt)||!isIso(row.updatedAt))throw new NotificationOutboxError(500,'Invalid outbox record');
 const audit=parseAudit(row.audit,attempts);
 return {id:row.id,companyId:row.companyId,userId:row.userId,channel:row.channel,template:row.template,dedupeKey:row.dedupeKey,destinationHash:hash,destinationHint:hint,destinationId,status:row.status,attempts,retryDelaySeconds:row.retryDelaySeconds,deliveryAuthorized:false,createdAt:row.createdAt,updatedAt:row.updatedAt,audit};
}

function redact(destination:string|undefined,destinationId:string|undefined):{ok:true;hash:string|null;hint:string|null;destinationId:string|null}|{ok:false;reason:'invalid_destination'}{
 if(destination===undefined&&destinationId===undefined)return {ok:false,reason:'invalid_destination'};
 let hash:string|null=null,hint:string|null=null,id:string|null=null;
 if(destination!==undefined){
  if(typeof destination!=='string'||destination.length<8||destination.length>320||destination.trim()!==destination||/[\u0000-\u001f]/.test(destination))return {ok:false,reason:'invalid_destination'};
  hint=destination.slice(-4);
  if(hint===destination)return {ok:false,reason:'invalid_destination'};
  hash=digest(destination);
 }
 if(destinationId!==undefined){if(!isId(destinationId))return {ok:false,reason:'invalid_destination'};id=destinationId}
 return {ok:true,hash,hint,destinationId:id};
}
async function readOptOut(root:string,companyId:string,userId:string,channel:NotificationChannel){
 try{return parsePreference(await readFile(preferencePath(root,companyId,userId),'utf8'),userId).optedOut[channel]}
 catch(error){if(errno(error)==='ENOENT')return false;throw error}
}
async function readNames(root:string,companyId:string){
 try{return await readdir(companyDir(root,companyId))}catch(error){if(errno(error)==='ENOENT')return [];throw error}
}

export async function setNotificationPreference(root:string,input:{companyId:string;userId:string;channel:NotificationChannel;optedOut:boolean}){
 if(!isId(input.companyId)||!isId(input.userId)||!isChannel(input.channel)||typeof input.optedOut!=='boolean')throw new NotificationOutboxError(400,'Invalid preference');
 const path=preferencePath(root,input.companyId,input.userId);
 let current:PreferenceFile={userId:input.userId,optedOut:{email:false,whatsapp:false}};
 try{current=parsePreference(await readFile(path,'utf8'),input.userId)}catch(error){if(errno(error)!=='ENOENT')throw error}
 current.optedOut[input.channel]=input.optedOut;
 await replacePrivate(root,path,current);
}
export async function enqueueNotification(root:string,input:{companyId:string;userId:string;channel:string;template:string;dedupeKey:string;consent:boolean;destination?:string;destinationId?:string;now?:Date}):Promise<EnqueueResult>{
 if(!isId(input.companyId)||!isId(input.userId)||!isId(input.dedupeKey))return {ok:false,reason:'invalid_scope'};
 if(!isChannel(input.channel))return {ok:false,reason:'invalid_channel'};
 if(!isTemplate(input.template))return {ok:false,reason:'invalid_template'};
 if(input.consent!==true)return {ok:false,reason:'consent_required'};
 if(await readOptOut(root,input.companyId,input.userId,input.channel))return {ok:false,reason:'opted_out'};
 const destination=redact(input.destination,input.destinationId);if(!destination.ok)return destination;
 const path=notificationPath(root,input.companyId,input.channel,input.template,input.dedupeKey);
 try{return {ok:true,created:false,record:parseRecord(await readFile(path,'utf8'))}}catch(error){if(errno(error)!=='ENOENT')throw error}
 const now=stamp(input.now);
 const record:NotificationRecord={id:randomUUID(),companyId:input.companyId,userId:input.userId,channel:input.channel,template:input.template,dedupeKey:input.dedupeKey,destinationHash:destination.hash,destinationHint:destination.hint,destinationId:destination.destinationId,status:'pending',attempts:0,retryDelaySeconds:null,deliveryAuthorized:false,createdAt:now,updatedAt:now,audit:[]};
 try{await writeExclusive(root,path,record);return {ok:true,created:true,record}}
 catch(error){if(errno(error)!=='EEXIST')throw error;return {ok:true,created:false,record:parseRecord(await readFile(path,'utf8'))}}
}
export async function listNotifications(root:string,companyId:string){
 if(!isId(companyId))throw new NotificationOutboxError(400,'Invalid notification');
 const names=await readNames(root,companyId),records:NotificationRecord[]=[];
 for(const name of names){if(!name.endsWith('.json'))continue;records.push(parseRecord(await readFile(join(companyDir(root,companyId),name),'utf8')))}
 return records.sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.id.localeCompare(b.id));
}
async function findNotification(root:string,companyId:string,notificationId:string){
 for(const name of await readNames(root,companyId)){
  if(!name.endsWith('.json'))continue;
  const path=join(companyDir(root,companyId),name),record=parseRecord(await readFile(path,'utf8'));
  if(record.id===notificationId)return {path,record};
 }
 return null;
}
export async function dispatchNotification(root:string,input:{companyId:string;notificationId:string;now?:Date;injectedFailure?:SandboxFailure}){
 if(!isId(input.companyId)||!isId(input.notificationId))throw new NotificationOutboxError(400,'Invalid notification');
 const found=await findNotification(root,input.companyId,input.notificationId);
 if(!found)throw new NotificationOutboxError(404,'Notification not found');
 if(found.record.status!=='pending')return found.record;
 const attemptCount=found.record.attempts+1;
 if(attemptCount>5)throw new NotificationOutboxError(409,'Attempt limit reached');
 const failure=input.injectedFailure??null;
 const policy=assessNotificationRetry(attemptCount,failure?failure.status:200,failure?.retryAfterSeconds);
 const at=stamp(input.now);
 const retrying=failure!==null&&policy.retry;
 const status:NotificationStatus=!failure?'sandbox_recorded':retrying?'pending':'failed_permanent';
 const auditStatus:NotificationAudit['status']=status==='pending'?'retry_scheduled':status;
 const next:NotificationRecord={...found.record,status,attempts:attemptCount,retryDelaySeconds:retrying?policy.delaySeconds:null,deliveryAuthorized:policy.deliveryAuthorized,updatedAt:at,audit:[...found.record.audit,{id:randomUUID(),at,status:auditStatus,attemptCount}]};
 await replacePrivate(root,found.path,next);
 return next;
}
