import {z} from 'zod';
const schema=z.object({model:z.string().min(1).max(64),text:z.string().min(1).max(16000),request_id:z.string().max(64).nullable().optional()});
export async function probeDsigChat(env:Readonly<Record<string,string|undefined>>=process.env,fetcher:typeof fetch=fetch){
 if(env.ENABLE_DSIG_CHAT_SMOKE!=='true')throw Error('Chat smoke disabled');
 const url=new URL(env.DSIG_CHAT_URL||''),key=env.DSIG_CHAT_KEY||'';
 if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.pathname!=='/'||url.search||url.hash||key.length<32||/\s/.test(key))throw Error('Invalid gateway configuration');
 url.pathname='/v1/chat';
 const started=Date.now();
 const response=await fetcher(url,{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({prompt:'Réponds uniquement par le mot OK.',max_tokens:32}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(90000)});
 if(!response.ok||!response.body||response.headers.get('content-type')?.split(';')[0].trim()!=='application/json'){await response.body?.cancel();throw Error('Gateway chat unavailable')}
 const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let size=0,text='';
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>65536){await reader.cancel();throw Error('Gateway response too large')}text+=decoder.decode(value,{stream:true})}text+=decoder.decode()}finally{reader.releaseLock()}
 const result=schema.parse(JSON.parse(text));
 return {model:result.model,requestId:result.request_id??null,elapsedMs:Date.now()-started,responded:true,expectedAnswer:result.text.trim()==='OK',productionAuthorized:false};
}
if(import.meta.main){try{const result=await probeDsigChat();console.log(JSON.stringify(result));if(!result.expectedAnswer)process.exitCode=1}catch{console.error('DSIG chat smoke failed');process.exitCode=1}}
