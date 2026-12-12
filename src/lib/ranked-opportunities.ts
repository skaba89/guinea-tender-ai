import type { PrismaClient } from '@prisma/client';
import {withCompanyScope} from './tenant-scope';
import { companyProfileSchema } from './company-profile';
import { tenderObservationSchema, type TenderObservation } from './tender-observation';
import { rankOpportunities } from './opportunity-ranking';
// Caller must authorize the company. Use latest version per identity, never promote demo data.
export async function getRankedOpportunities(db:PrismaClient,companyId:string,now=new Date()){
 const company=await withCompanyScope(db,companyId,tx=>tx.company.findUniqueOrThrow({where:{id:companyId},select:{profileJson:true}}));
 const profile=companyProfileSchema.parse(JSON.parse(company.profileJson));
 const rows=await db.tenderObservationVersion.findMany({where:{provenance:'verified_source'},orderBy:[{fetchedAt:'desc'},{id:'desc'}],take:5001,select:{id:true,identity:true,payloadJson:true,provenance:true}});
 if(rows.length>5000)throw new Error('Ranking capacity exceeded; pagination required');
 const seen=new Set<string>(),observations:TenderObservation[]=[],ids=new Map<string,string>();
 for(const row of rows){if(seen.has(row.identity))continue;const observation=tenderObservationSchema.parse(JSON.parse(row.payloadJson));if(row.provenance==='verified_source'&&observation.provenance==='verified_source'){seen.add(row.identity);observations.push(observation);ids.set(JSON.stringify([observation.sourceId,observation.externalReference]),row.id)}}
 return {generatedAt:now.toISOString(),policyVersion:'discovery-v1',opportunities:rankOpportunities(profile,observations,now).map(o=>({...o,observationId:ids.get(JSON.stringify([o.sourceId,o.externalReference]))!})),eligibilityVerified:false};
}
