export const acceptanceDomains=['collection','ai','vault','documents','finance','collaboration','notifications','offline','billing','operations'] as const;
type Domain=typeof acceptanceDomains[number];
type Evidence={domain:Domain;commit:string;result:'pass'|'fail';kind:'live'|'sandbox'|'integration'|'fixture';reference:string};
const allowed:Record<Domain,readonly Evidence['kind'][]>={
 collection:['live'],ai:['live','sandbox'],vault:['integration'],documents:['integration'],finance:['integration'],collaboration:['integration'],notifications:['sandbox'],offline:['integration'],billing:['sandbox'],operations:['integration']
};
// Evidence must be independently reviewed; this helper does not verify external references or authorize production.
export function assessCommercialAcceptance(commit:string,evidence:readonly Evidence[]){
 if(!/^[a-f0-9]{40}$/.test(commit)||evidence.length>100)throw Error('Invalid acceptance scope');
 const domains=acceptanceDomains.map(domain=>{
 const records=evidence.filter(e=>e.domain===domain&&e.commit===commit);
 return {domain,status:records.some(e=>e.result==='fail')?'failed':records.some(e=>e.result==='pass'&&allowed[domain].includes(e.kind)&&e.reference.trim().length>0)?'evidence_present':'missing'};
 });
 return {domains,evidenceComplete:domains.every(d=>d.status==='evidence_present'),requiresHumanReview:true as const,productionAuthorized:false as const};
}
