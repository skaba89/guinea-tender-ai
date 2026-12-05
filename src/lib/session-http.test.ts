/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { NextResponse } from 'next/server';
import { SESSION_COOKIE,setSessionCookie,clearSessionCookie } from './session-http';
test('session cookie has restrictive attributes and no domain',()=>{
 const response=NextResponse.json({ok:true});
 setSessionCookie(response,'synthetic-token',new Date('2030-01-01T00:00:00Z'));
 const header=response.headers.get('set-cookie')??'';
 expect(header).toContain(SESSION_COOKIE+'=');
 expect(header.toLowerCase()).toContain('httponly');
 expect(header.toLowerCase()).toContain('secure');
 expect(header.toLowerCase()).toContain('samesite=strict');
 expect(header.toLowerCase()).toContain('path=/');
 expect(header.toLowerCase()).not.toContain('domain=');
});
test('logout cookie expires immediately',()=>{const r=NextResponse.json({});clearSessionCookie(r);expect(r.headers.get('set-cookie')?.toLowerCase()).toContain('max-age=0')});
