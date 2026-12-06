export function validateCollectionResults(sources:readonly string[],results:readonly {sourceId:string;status:string;attempts:number;sha256?:string;fetchedAt?:string}[]){
 if(results.length!==sources.length||new Set(results.map(r=>r.sourceId)).size!==sources.length)throw Error('Incomplete collection result');
 for(const r of results){
 if(!sources.includes(r.sourceId)||!['collected','failed'].includes(r.status)||!Number.isInteger(r.attempts)||r.attempts<1||r.attempts>2)throw Error('Invalid collection result');
 if(r.status==='collected'&&(!/^[a-f0-9]{64}$/.test(r.sha256??'')||!Number.isFinite(Date.parse(r.fetchedAt??''))))throw Error('Missing collection evidence');
 }
}
