import {cookies} from 'next/headers';
import {redirect} from 'next/navigation';
import {db} from '@/lib/db';
import {SESSION_COOKIE} from '@/lib/session-http';
import {resolveSession} from '@/lib/session-repository';
import {ComplianceReview} from '@/components/compliance-review';
export const dynamic='force-dynamic';
export default async function Page(){
 const token=(await cookies()).get(SESSION_COOKIE)?.value;
 if(!token||!await resolveSession(db,token))redirect('/login');
 return <ComplianceReview/>;
}
