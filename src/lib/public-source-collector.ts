import { createHash } from 'node:crypto';
export const procurementSources = {
 'world-bank': {url:'https://search.worldbank.org/api/v2/procnotices?format=json&rows=50',kind:'json'},
 'dgcmp-guinea': {url:'https://dgcmp.gov.gn/appels-doffres/',kind:'html'},
} as const;
export type ProcurementSourceId=keyof typeof procurementSources;
// Fixed publisher endpoints only. No user-controlled URL or redirects.
export async function collectPublicSource(id:ProcurementSourceId,fetcher:(url:string,init:RequestInit)=>Promise<Response>=fetch){
 if(!Object.hasOwn(procurementSources,id))throw new Error('Unapproved source');
 const source=procurementSources[id],controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),15000);
 try{
 const response=await fetcher(source.url,{redirect:'error',signal:controller.signal,headers:{Accept:source.kind==='json'?'application/json':'text/html','User-Agent':'Tender360Africa/0.1 procurement research'}});
 if(!response.ok||!response.body)throw new Error('Publisher unavailable');
 const mime=response.headers.get('content-type')?.toLowerCase()||'';
 if(!mime.includes(source.kind==='json'?'json':'text/html'))throw new Error('Unexpected publisher format');
 const reader=response.body.getReader(),chunks:Uint8Array[]=[];let total=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>2*1024*1024){await reader.cancel();throw new Error('Publisher response exceeds limit')}chunks.push(value)}}finally{reader.releaseLock()}
 const bytes=Buffer.concat(chunks);
 const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
 if(!text.trim())throw new Error('Empty publisher response');
 if(source.kind==='json'){
  let parsed:unknown;try{parsed=JSON.parse(text.replace(/^\uFEFF/,''))}catch{throw new Error('Malformed publisher JSON')}
  if(parsed===null||typeof parsed!=='object')throw new Error('Unexpected publisher JSON structure');
 }
 return {sourceId:id,sourceUrl:source.url,fetchedAt:new Date().toISOString(),sha256:createHash('sha256').update(bytes).digest('hex'),kind:source.kind,text};
 }finally{clearTimeout(timeout)}
}
