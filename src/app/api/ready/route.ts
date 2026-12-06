import {NextResponse} from 'next/server';
import {db} from '@/lib/db';
export const dynamic='force-dynamic';
export async function GET(){
 try{
 await db.$queryRaw`SELECT 1`;
 await db.company.count({where:{id:'__readiness_probe__'}});
 return NextResponse.json({status:'ready'},{headers:{'Cache-Control':'no-store'}});
 }catch{return NextResponse.json({status:'unavailable'},{status:503,headers:{'Cache-Control':'no-store'}})}
}
