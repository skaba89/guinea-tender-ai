import { NextRequest,NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { SESSION_COOKIE,clearSessionCookie } from '@/lib/session-http';
import { revokeSession } from '@/lib/session-repository';
export async function POST(request:NextRequest) {
  // Reject cross-origin browser requests; fail closed if Origin is absent.
  const origin=request.headers.get('origin');
  const expected=process.env.APP_ORIGIN;
  if(!expected||origin!==expected) return NextResponse.json({error:'Forbidden'},{status:403});
  const token=request.cookies.get(SESSION_COOKIE)?.value;
  if(token) await revokeSession(db,token);
  const response=NextResponse.json({ok:true},{headers:{'Cache-Control':'no-store'}});
  clearSessionCookie(response);
  // Offline copies belong to the person who leaves: IndexedDB, caches and the service worker go too.
  response.headers.set('Clear-Site-Data','"storage"');
  return response;
}
