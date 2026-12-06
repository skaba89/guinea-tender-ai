/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
test('readiness returns 503 without schema and 200 after isolated initialization',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'t360-ready-'));
 const url='file:'+join(dir,'ready.db');
 const env={...process.env,DATABASE_URL:url};
 try{
 const probe=()=>execFileSync('bun',['-e',"import {GET} from './src/app/api/ready/route';import {db} from './src/lib/db';try{const r=await GET();console.log(JSON.stringify({status:r.status,body:await r.json(),cache:r.headers.get('cache-control')}))}finally{await db.$disconnect()}"],{env,encoding:'utf8',stdio:['ignore','pipe','pipe']});
 expect(JSON.parse(probe().trim())).toEqual({status:503,body:{status:'unavailable'},cache:'no-store'});
 execFileSync('bun',['x','prisma','db','push','--skip-generate'],{env,stdio:'pipe'});
 expect(JSON.parse(probe().trim())).toEqual({status:200,body:{status:'ready'},cache:'no-store'});
 }finally{await rm(dir,{recursive:true,force:true})}
},30000);
