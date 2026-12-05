import { NextResponse, type NextRequest } from 'next/server';
import type { PrismaClient } from '@prisma/client';
import { resolveSession } from './session-repository';
export const SESSION_COOKIE = '__Host-tender360-session';
export function setSessionCookie(response:NextResponse,token:string,expiresAt:Date) {
  response.cookies.set(SESSION_COOKIE,token,{httpOnly:true,secure:true,sameSite:'strict',path:'/',expires:expiresAt});
}
export function clearSessionCookie(response:NextResponse) {
  response.cookies.set(SESSION_COOKIE,'',{httpOnly:true,secure:true,sameSite:'strict',path:'/',maxAge:0});
}
export async function resolveRequestSession(db:PrismaClient,request:NextRequest) {
  const token=request.cookies.get(SESSION_COOKIE)?.value;
  return token?resolveSession(db,token):null;
}
