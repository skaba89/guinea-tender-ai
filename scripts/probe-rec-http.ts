export async function probeRecHttp(origin:string,fetcher:(url:string,init:RequestInit)=>Promise<Response>=fetch){
 const url=new URL(origin);
 if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||url.username||url.password||url.pathname!=='/'||url.search||url.hash||!['3301','3302'].includes(url.port))throw Error('Only isolated REC loopback ports allowed');
 const probes=[{path:'/api/health',expected:200},{path:'/api/ready',expected:200},{path:'/',expected:200},{path:'/login',expected:200},{path:'/api/companies',expected:401},{path:'/api/companies/usage?companyId=probe',expected:401},{path:'/api/companies/deadlines?companyId=probe',expected:401},{path:'/api/bids/drafts?companyId=probe',expected:401}];
 const results:{path:string;expected:number;actual:number|null;pass:boolean}[]=[];
 for(const p of probes){try{const r=await fetcher(url.origin+p.path,{redirect:'error',signal:AbortSignal.timeout(5000)});await r.body?.cancel();results.push({...p,actual:r.status,pass:r.status===p.expected})}catch{results.push({...p,actual:null,pass:false})}}
 return {results,passed:results.every(r=>r.pass),productionAuthorized:false as const};
}
if(import.meta.main){const result=await probeRecHttp(process.argv[2]||'http://127.0.0.1:3302');console.log(JSON.stringify(result));if(!result.passed)process.exitCode=1}
