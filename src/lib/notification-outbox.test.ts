/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {mkdtemp,readdir,readFile,rm,stat} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {NextRequest} from 'next/server';
import {dispatchNotification,enqueueNotification,listNotifications,setNotificationPreference} from './notification-outbox';
import {POST} from '../app/api/notifications/outbox/route';

const email='ada@example.com';
const phone='+224620111099';
const base={companyId:'co-1',userId:'user-1',channel:'email' as const,template:'deadline_reminder' as const,dedupeKey:'notice-1',consent:true,destination:email};

async function files(root:string):Promise<string[]>{
 const out:string[]=[];
 const walk=async(dir:string)=>{
  let entries;try{entries=await readdir(dir,{withFileTypes:true})}catch{return}
  for(const entry of entries){const path=join(dir,entry.name);if(entry.isDirectory())await walk(path);else out.push(path)}
 };
 await walk(root);return out;
}

test('enqueue refuses missing consent and a channel opt-out',async()=>{
 const root=await mkdtemp(join(tmpdir(),'t360-outbox-'));
 try{
  const denied=await enqueueNotification(root,{...base,consent:false});
  expect(denied.ok).toBe(false);if(!denied.ok)expect(denied.reason).toBe('consent_required');
  expect(await listNotifications(root,base.companyId)).toEqual([]);
  await setNotificationPreference(root,{companyId:base.companyId,userId:base.userId,channel:'whatsapp',optedOut:true});
  const opted=await enqueueNotification(root,{...base,channel:'whatsapp',template:'new_opportunity',dedupeKey:'wa-1',destination:phone});
  expect(opted.ok).toBe(false);if(!opted.ok)expect(opted.reason).toBe('opted_out');
  const stored=await files(root);
  expect(stored.length).toBeGreaterThan(0);
  for(const path of stored){const text=await readFile(path,'utf8');expect(text.includes(email)).toBe(false);expect(text.includes(phone)).toBe(false);expect((await stat(path)).mode&0o777).toBe(0o600)}
 }finally{await rm(root,{recursive:true,force:true})}
});

test('the same company channel template and dedupe key stay one pending row',async()=>{
 const root=await mkdtemp(join(tmpdir(),'t360-outbox-'));
 try{
  const first=await enqueueNotification(root,base);
  const second=await enqueueNotification(root,{...base,destination:'other-person@example.com',destinationId:'dest-2'});
  expect(first.ok&&second.ok).toBe(true);
  if(!first.ok||!second.ok)return;
  expect(first.created).toBe(true);expect(second.created).toBe(false);expect(second.record.id).toBe(first.record.id);
  expect(second.record.status).toBe('pending');expect(second.record.destinationHash).toBe(createHash('sha256').update(email).digest('hex'));
  expect(second.record.destinationHint).toBe('.com');expect(second.record.deliveryAuthorized).toBe(false);
  const rows=await listNotifications(root,base.companyId);expect(rows).toHaveLength(1);
  const stored=await files(root);expect(stored).toHaveLength(1);
  const text=await readFile(stored[0],'utf8');
  expect(text.includes(email)).toBe(false);expect(text.includes('@')).toBe(false);expect(text.includes('delivered_to_provider')).toBe(false);
  expect((await stat(stored[0])).mode&0o777).toBe(0o600);
 }finally{await rm(root,{recursive:true,force:true})}
});

test('injected transient failures retry then fail permanently and success stays local',async()=>{
 const root=await mkdtemp(join(tmpdir(),'t360-outbox-'));
 const calls:unknown[]=[];
 const original=globalThis.fetch;
 globalThis.fetch=((...args:unknown[])=>{calls.push(args);throw new Error('network disabled')}) as unknown as typeof fetch;
 try{
  const queued=await enqueueNotification(root,{...base,template:'document_expiring',dedupeKey:'retry-1'});
  expect(queued.ok).toBe(true);if(!queued.ok)return;
  let current=await dispatchNotification(root,{companyId:base.companyId,notificationId:queued.record.id,injectedFailure:{status:429,retryAfterSeconds:120}});
  expect(current.status).toBe('pending');expect(current.attempts).toBe(1);expect(current.retryDelaySeconds).toBe(120);expect(current.deliveryAuthorized).toBe(false);
  expect(current.audit[0]).toMatchObject({status:'retry_scheduled',attemptCount:1});expect(Object.keys(current.audit[0])).toEqual(['id','at','status','attemptCount']);
  for(const attempt of [2,3,4] as const){
   current=await dispatchNotification(root,{companyId:base.companyId,notificationId:current.id,injectedFailure:{status:503}});
   expect(current.status).toBe('pending');expect(current.attempts).toBe(attempt);expect(current.retryDelaySeconds).toBe(30*2**(attempt-1));
   expect(current.deliveryAuthorized).toBe(false);expect(current.audit.at(-1)?.status).toBe('retry_scheduled');
  }
  current=await dispatchNotification(root,{companyId:base.companyId,notificationId:current.id,injectedFailure:{status:503}});
  expect(current.status).toBe('failed_permanent');expect(current.attempts).toBe(5);expect(current.retryDelaySeconds).toBeNull();expect(current.deliveryAuthorized).toBe(false);
  expect(current.audit).toHaveLength(5);expect(JSON.stringify(current).includes('delivered_to_provider')).toBe(false);
  const again=await dispatchNotification(root,{companyId:base.companyId,notificationId:current.id,injectedFailure:{status:503}});
  expect(again).toEqual(current);
  const blocked=await enqueueNotification(root,{...base,channel:'whatsapp',dedupeKey:'stop-1',destination:phone});
  expect(blocked.ok).toBe(true);if(!blocked.ok)return;
  const stopped=await dispatchNotification(root,{companyId:base.companyId,notificationId:blocked.record.id,injectedFailure:{status:403}});
  expect(stopped.status).toBe('failed_permanent');expect(stopped.attempts).toBe(1);expect(stopped.deliveryAuthorized).toBe(false);
  const byId={companyId:base.companyId,userId:base.userId,channel:base.channel,template:base.template,dedupeKey:'sandbox-1',consent:true,destinationId:'contact-9'};
  const ready=await enqueueNotification(root,byId);
  expect(ready.ok).toBe(true);if(!ready.ok)return;
  const recorded=await dispatchNotification(root,{companyId:base.companyId,notificationId:ready.record.id});
  expect(recorded.status).toBe('sandbox_recorded');expect(recorded.attempts).toBe(1);expect(recorded.deliveryAuthorized).toBe(false);
  expect(recorded.audit[0]?.status).toBe('sandbox_recorded');expect(recorded.destinationId).toBe('contact-9');expect(recorded.destinationHash).toBeNull();
  const replay=await enqueueNotification(root,byId);
  expect(replay.ok).toBe(true);if(replay.ok){expect(replay.created).toBe(false);expect(replay.record.status).toBe('sandbox_recorded');expect(replay.record.id).toBe(recorded.id)}
  const repeated=await dispatchNotification(root,{companyId:base.companyId,notificationId:recorded.id});
  expect(repeated.attempts).toBe(1);expect(calls).toEqual([]);
  for(const path of await files(root)){const text=await readFile(path,'utf8');expect(text.includes(email)).toBe(false);expect(text.includes(phone)).toBe(false);expect(text.includes('delivered_to_provider')).toBe(false)}
 }finally{globalThis.fetch=original;await rm(root,{recursive:true,force:true})}
});

test('outbox source does not import a delivery client',()=>{
 const lib=readFileSync(new URL('./notification-outbox.ts',import.meta.url),'utf8');
 const route=readFileSync(new URL('../app/api/notifications/outbox/route.ts',import.meta.url),'utf8');
 for(const source of [lib,route]){
  expect(source.includes('undici')).toBe(false);expect(source.includes('node-fetch')).toBe(false);expect(source.includes('nodemailer')).toBe(false);
  expect(source.includes('node:http')).toBe(false);expect(source.includes('node:https')).toBe(false);expect(source.includes('fetch(')).toBe(false);
 }
 expect(lib.includes('assessNotificationRetry')).toBe(true);expect(lib.includes('delivered_to_provider')).toBe(false);
 expect(route.includes('authorizeCompany')).toBe(true);expect(route.includes("'bid:write'")).toBe(true);expect(route.includes('NOTIFICATION_OUTBOX_ROOT')).toBe(true);
});

test('outbox route enforces origin, fetch site, and a configured absolute root',async()=>{
 const previousOrigin=process.env.APP_ORIGIN,previousRoot=process.env.NOTIFICATION_OUTBOX_ROOT;
 const root=await mkdtemp(join(tmpdir(),'t360-outbox-api-'));
 const call=(headers:Record<string,string>)=>POST(new NextRequest('https://example.invalid/api/notifications/outbox',{method:'POST',headers,body:'{}'}));
 try{
  process.env.APP_ORIGIN='https://example.invalid';delete process.env.NOTIFICATION_OUTBOX_ROOT;
  const missingOrigin=await call({'content-type':'application/json'});
  expect(missingOrigin.status).toBe(403);expect(missingOrigin.headers.get('cache-control')).toBe('no-store');
  const crossSite=await call({origin:'https://example.invalid','sec-fetch-site':'cross-site','content-type':'application/json'});
  expect(crossSite.status).toBe(403);
  const unconfigured=await call({origin:'https://example.invalid','sec-fetch-site':'same-origin','content-type':'application/json'});
  expect(unconfigured.status).toBe(503);
  const typed=await call({origin:'https://example.invalid','sec-fetch-site':'none','content-type':'application/json'});
  expect(typed.status).toBe(503);
  process.env.NOTIFICATION_OUTBOX_ROOT='relative/outbox';
  expect((await call({origin:'https://example.invalid','content-type':'application/json'})).status).toBe(503);
  process.env.NOTIFICATION_OUTBOX_ROOT=root;
  const unsigned=await call({origin:'https://example.invalid','sec-fetch-site':'same-origin','content-type':'application/json'});
  expect(unsigned.status).toBe(401);expect(unsigned.headers.get('cache-control')).toBe('no-store');
 }finally{
  if(previousOrigin===undefined)delete process.env.APP_ORIGIN;else process.env.APP_ORIGIN=previousOrigin;
  if(previousRoot===undefined)delete process.env.NOTIFICATION_OUTBOX_ROOT;else process.env.NOTIFICATION_OUTBOX_ROOT=previousRoot;
  await rm(root,{recursive:true,force:true});
 }
});
