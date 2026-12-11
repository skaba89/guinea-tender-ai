import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { db } from '@/lib/db';
import { SESSION_COOKIE } from '@/lib/session-http';
import { resolveSession } from '@/lib/session-repository';
import { EnterpriseWorkspace } from '@/components/enterprise-workspace';
import { OfflineSyncIndicator } from '@/components/offline-sync-indicator';
export const dynamic='force-dynamic';
export default async function WorkspacePage(){
 const token=(await cookies()).get(SESSION_COOKIE)?.value;
 const session=token?await resolveSession(db,token):null;
 if(!session)redirect('/login');
 return <><OfflineSyncIndicator/><EnterpriseWorkspace/></>;
}
