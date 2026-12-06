/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { PrismaClient } from '@prisma/client';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { storeTenderObservation } from './observation-repository';
import { getRankedOpportunities } from './ranked-opportunities';
test('uses company profile, latest notice and no demo data',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'tender360-ranking-')),url='file:'+join(dir,'test.db');
 const db=new PrismaClient({datasourceUrl:url});
 try{
 execFileSync('bun',['x','prisma','db','push','--skip-generate'],{env:{...process.env,DATABASE_URL:url},stdio:'pipe'});
 const profile={legalName:'Pilot',country:'GN',sectors:['data cloud'],skills:['architecture sécurité'],operatingCountries:['GN'],references:[]};
 const company=await db.company.create({data:{legalName:'Pilot',country:'GN',profileJson:JSON.stringify(profile)}});
 const base={sourceId:'pilot',externalReference:'R1',title:'Data cloud architecture sécurité',issuer:'Fixture',sourceUrl:'https://example.invalid/a',country:'GN',fetchedAt:'2026-12-06T00:00:00Z',publishedAt:null,deadlineAt:'2026-12-30T00:00:00Z',status:'open',provenance:'verified_source'};
 await storeTenderObservation(db,base);
 await storeTenderObservation(db,{...base,status:'cancelled',fetchedAt:'2026-12-06T01:00:00Z'});
 await storeTenderObservation(db,{...base,externalReference:'R2',provenance:'demo'});
 const result=await getRankedOpportunities(db,company.id,new Date('2026-12-07'));
 expect(result.opportunities.length).toBe(1);expect(result.opportunities[0].priority).toBe('REVIEW');expect(result.eligibilityVerified).toBe(false);
 }finally{await db.$disconnect();await rm(dir,{recursive:true,force:true})}
},30000);
