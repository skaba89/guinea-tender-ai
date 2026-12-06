/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { PrismaClient } from '@prisma/client';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { compileCompanyProposal } from './knowledge-repository';
test('proposal uses only approved content from the selected company',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'tender360-knowledge-')),url='file:'+join(dir,'test.db');
 const db=new PrismaClient({datasourceUrl:url});
 try{
 execFileSync('bun',['x','prisma','db','push','--skip-generate'],{env:{...process.env,DATABASE_URL:url},stdio:'pipe'});
 const a=await db.company.create({data:{legalName:'A',country:'GN',profileJson:'{}'}});
 const b=await db.company.create({data:{legalName:'B',country:'GN',profileJson:'{}'}});
 const own=await db.knowledgeContent.create({data:{companyId:a.id,title:'Own',text:'Approved reference',approved:true}});
 const other=await db.knowledgeContent.create({data:{companyId:b.id,title:'Other',text:'Other confidential content',approved:true}});
 const pending=await db.knowledgeContent.create({data:{companyId:a.id,title:'Pending',text:'Unapproved',approved:false}});
 const draft=await compileCompanyProposal(db,a.id,[{id:'R1',title:'Experience',contentIds:[own.id,other.id,pending.id]}]);
 expect(draft.sections[0].citations.map(c=>c.id)).toEqual([own.id]);
 expect(draft.sections[0].missing).toEqual([other.id,pending.id]);
 expect(draft.submissionAuthorized).toBe(false);
 }finally{await db.$disconnect();await rm(dir,{recursive:true,force:true})}
},30000);
