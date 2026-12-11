import {cookies} from 'next/headers';
import {redirect} from 'next/navigation';
import {db} from '@/lib/db';
import {SESSION_COOKIE} from '@/lib/session-http';
import {resolveSession} from '@/lib/session-repository';
import {ProposalBuilder} from '@/components/proposal-builder';
import {TechnicalMemoirPanel} from '@/components/technical-memoir-panel';
export const dynamic='force-dynamic';
export default async function Page(){
 const token=(await cookies()).get(SESSION_COOKIE)?.value;
 const session=token?await resolveSession(db,token):null;
 if(!session)redirect('/login');
 return <>
  <ProposalBuilder/>
  <TechnicalMemoirPanel reviewerId={session.userId}/>
 </>;
}
