import {NextRequest,NextResponse} from 'next/server';
import {isAbsolute} from 'node:path';
import {z} from 'zod';
import {db} from '@/lib/db';
import {resolveRequestSession} from '@/lib/session-http';
import {authorizeCompany} from '@/lib/company-authorization';
import {readBoundedJson,RequestBodyError} from '@/lib/bounded-json';
import {dispatchNotification,enqueueNotification,NotificationOutboxError,setNotificationPreference} from '@/lib/notification-outbox';

const id=z.string().trim().min(1).max(200);
const channel=z.enum(['email','whatsapp']);
const template=z.enum(['deadline_reminder','new_opportunity','document_expiring']);
const enqueue=z.object({action:z.literal('enqueue'),companyId:id,userId:id,channel,template,dedupeKey:id,consent:z.boolean(),destination:z.string().trim().min(8).max(320).optional(),destinationId:id.optional()}).strict();
const dispatch=z.object({action:z.literal('dispatch'),companyId:id,notificationId:id}).strict();
const preference=z.object({action:z.literal('preference'),companyId:id,userId:id,channel,optedOut:z.boolean()}).strict();
const schema=z.discriminatedUnion('action',[enqueue,dispatch,preference]);
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
function outboxRoot(){const root=process.env.NOTIFICATION_OUTBOX_ROOT;return root&&isAbsolute(root)?root:null}
function crossSite(request:NextRequest){const site=request.headers.get('sec-fetch-site');return site!==null&&site!=='same-origin'&&site!=='none'}
export const dynamic='force-dynamic';
export async function POST(request:NextRequest){
 try{
  if(!process.env.APP_ORIGIN||request.headers.get('origin')!==process.env.APP_ORIGIN)return reply({error:'Forbidden'},403);
  if(crossSite(request))return reply({error:'Forbidden'},403);
  const root=outboxRoot();if(!root)return reply({error:'Notification outbox unavailable'},503);
  const session=await resolveRequestSession(db,request);if(!session)return reply({error:'Unauthorized'},401);
  const parsed=schema.safeParse(await readBoundedJson(request,16*1024));if(!parsed.success)return reply({error:'Invalid notification'},400);
  const body=parsed.data;if(!await authorizeCompany(db,session.userId,body.companyId,'bid:write'))return reply({error:'Forbidden'},403);
  if(body.action==='preference'){
   if(body.userId!==session.userId)return reply({error:'Forbidden'},403);
   await setNotificationPreference(root,body);
   return reply({ok:true,channel:body.channel,optedOut:body.optedOut,deliveryAuthorized:false as const});
  }
  if(body.action==='enqueue'){
   const result=await enqueueNotification(root,body);
   if(!result.ok)return reply({error:result.reason},result.reason==='consent_required'||result.reason==='opted_out'?403:400);
   return reply({created:result.created,notification:result.record},result.created?201:200);
  }
  return reply({notification:await dispatchNotification(root,{companyId:body.companyId,notificationId:body.notificationId})});
 }catch(error){
  if(error instanceof RequestBodyError)return reply({error:error.message},error.status);
  if(error instanceof NotificationOutboxError)return reply({error:error.message},error.status);
  return reply({error:'Notification outbox unavailable'},500);
 }
}
