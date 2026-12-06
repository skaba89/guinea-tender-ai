/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {PrismaClient} from '@prisma/client';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {storeTenderObservation} from './observation-repository';
import {getRankedOpportunities} from './ranked-opportunities';
test('newer demo cannot hide verified observation',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'t360-provenance-')),url='file:'+join(dir,'test.db'),db=new PrismaClient({datasourceUrl:url});
 try{
 execFileSync('bun',['x','prisma','db','push','--skip-generate'],{env:{...process.env,DATABASE_URL:url},stdio:'pipe'});
 const profile={legalName:'Pilot',country:'GN',sectors:['Technology'],skills:['services'],operatingCountries:['GN'],references:[]};
 const company=await db.company.create({data:{legalName:'Pilot',country:'GN',profileJson:JSON.stringify(profile)}});
 const base={sourceId:'fixture',externalReference:'R1',title:'Technology services',issuer:'Public body',sourceUrl:'https://example.invalid/a',country:'GN',fetchedAt:'2026-12-06T00:00:00Z',publishedAt:null,deadlineAt:'2027-01-01T00:00:00Z',status:'open',provenance:'verified_source'};
 const verified=await storeTenderObservation(db,base);
 await storeTenderObservation(db,{...base,provenance:'demo',status:'cancelled',fetchedAt:'2026-12-06T01:00:00Z'});
 const result=await getRankedOpportunities(db,company.id,new Date('2026-12-06T02:00:00Z'));
 expect(result.opportunities.length).toBe(1);expect(result.opportunities[0].observationId).toBe(verified.id);
 }finally{await db.$disconnect();await rm(dir,{recursive:true,force:true})}
},30000);
